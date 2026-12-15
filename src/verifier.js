// Pure bulk email verification logic: syntax + DNS (MX / A / AAAA) +
// disposable / role-based / free-provider / typo checks.
//
// HONEST SCOPE: this never performs an SMTP mailbox check (Apify blocks
// outbound SMTP, and mailbox probing is unreliable behind catch-all and
// anti-enumeration defences anyway). A "valid" result means the address is
// syntactically sound and its domain publishes a mail route — it does NOT
// prove the mailbox exists.
//
// No Apify dependency, so it can be unit-tested with an injected fake DNS
// resolver ({ resolveMx, resolve4, resolve6, resolveTxt }).
import { Resolver } from 'node:dns/promises';
import {
    DISPOSABLE_DOMAINS,
    FREE_PROVIDER_DOMAINS,
    ROLE_LOCAL_PARTS,
    KNOWN_DOMAINS,
} from './lists.js';

const DISPOSABLE_SET = new Set(DISPOSABLE_DOMAINS);
const FREE_SET = new Set(FREE_PROVIDER_DOMAINS);
const ROLE_SET = new Set(ROLE_LOCAL_PARTS);
const KNOWN_SET = new Set(KNOWN_DOMAINS);

// DNS error codes that mean "try again later" rather than "no such record".
const TRANSIENT_CODES = new Set([
    'ETIMEOUT', 'ESERVFAIL', 'EAI_AGAIN', 'ECONNREFUSED', 'EREFUSED', 'ECANCELLED',
]);

/**
 * Merge the `emails` array and the optional comma/newline `emailsText`
 * field into one list of raw strings. A plain string in `emails` is also
 * accepted, since API callers occasionally send one.
 */
export function parseInputEmails(input = {}) {
    const out = [];
    const pushText = (text) => {
        for (const part of String(text).split(/[,;\n\r]+/)) {
            const trimmed = part.trim();
            if (trimmed) out.push(trimmed);
        }
    };
    if (Array.isArray(input.emails)) {
        for (const entry of input.emails) {
            if (typeof entry === 'string' && entry.trim()) out.push(entry.trim());
        }
    } else if (typeof input.emails === 'string') {
        pushText(input.emails);
    }
    if (typeof input.emailsText === 'string') pushText(input.emailsText);
    return out;
}

/**
 * RFC-ish syntax validation. Deliberately stricter than the full RFC 5322
 * grammar (no quoted strings, no address literals, no internationalised
 * domains): those forms are vanishingly rare in mailing lists and almost
 * always indicate bad data there.
 */
export function parseEmail(raw) {
    const errors = [];
    let email = typeof raw === 'string' ? raw.trim() : '';
    // Accept "Display Name <user@example.com>" and "mailto:user@example.com".
    const angle = email.match(/<([^<>]+)>/);
    if (angle) email = angle[1].trim();
    email = email.replace(/^mailto:/i, '').trim();

    if (!email) errors.push('Empty address.');
    if (email.length > 254) errors.push('Address is longer than 254 characters.');
    if (/\s/.test(email)) errors.push('Address contains whitespace.');

    const parts = email.split('@');
    if (parts.length !== 2) {
        errors.push(parts.length < 2 ? 'Missing "@".' : 'More than one "@".');
        return { email, localPart: null, domain: null, syntaxValid: false, syntaxErrors: errors };
    }
    const [localPart, rawDomain] = parts;
    const domain = rawDomain.toLowerCase().replace(/\.$/, '');

    if (!localPart) errors.push('Empty local part (before "@").');
    if (localPart.length > 64) errors.push('Local part is longer than 64 characters.');
    if (localPart.startsWith('.') || localPart.endsWith('.')) {
        errors.push('Local part starts or ends with a dot.');
    }
    if (localPart.includes('..')) errors.push('Local part contains consecutive dots.');
    if (localPart && !/^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~.]+$/.test(localPart)) {
        errors.push('Local part contains invalid characters.');
    }

    if (!domain) errors.push('Empty domain (after "@").');
    if (domain.length > 253) errors.push('Domain is longer than 253 characters.');
    if (domain && !domain.includes('.')) errors.push('Domain has no dot / TLD.');
    if (domain.includes('..')) errors.push('Domain contains consecutive dots.');
    const labels = domain.split('.');
    for (const label of labels) {
        if (!label) continue; // already reported as consecutive/leading dot
        if (label.length > 63) errors.push(`Domain label "${label}" is longer than 63 characters.`);
        if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label)) {
            errors.push(`Domain label "${label}" is invalid (letters, digits and inner hyphens only).`);
        }
    }
    const tld = labels[labels.length - 1] || '';
    if (domain && !/^[a-z]{2,}$/.test(tld)) {
        errors.push(`Top-level domain "${tld}" is invalid (at least two letters expected).`);
    }

    return {
        email: domain ? `${localPart}@${domain}` : email,
        localPart: localPart || null,
        domain: domain || null,
        syntaxValid: errors.length === 0,
        syntaxErrors: errors,
    };
}

export function isDisposableDomain(domain) {
    if (!domain) return false;
    if (DISPOSABLE_SET.has(domain)) return true;
    // Subdomains of a disposable provider are disposable too.
    return DISPOSABLE_DOMAINS.some((d) => domain.endsWith(`.${d}`));
}

export function isFreeProviderDomain(domain) {
    return Boolean(domain) && FREE_SET.has(domain);
}

export function isRoleBased(localPart) {
    if (!localPart) return false;
    const canonical = localPart.toLowerCase().split('+')[0].replace(/[._-]/g, '');
    return ROLE_SET.has(canonical);
}

// Damerau–Levenshtein (optimal string alignment): a transposition such as
// "gmial" -> "gmail" costs 1, which is how people actually mistype.
export function editDistance(a, b) {
    const rows = a.length + 1;
    const cols = b.length + 1;
    const d = Array.from({ length: rows }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 0; j < cols; j++) d[0][j] = j;
    for (let i = 1; i < rows; i++) {
        for (let j = 1; j < cols; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
    }
    return d[a.length][b.length];
}

/**
 * Suggest a well-known domain when `domain` looks like a typo of one
 * (gmial.com -> gmail.com, gmail.con -> gmail.com). Returns null for exact
 * known domains, disposable domains, and anything not close enough —
 * a wrong suggestion is worse than none.
 */
export function suggestDomain(domain) {
    if (!domain || KNOWN_SET.has(domain) || isDisposableDomain(domain)) return null;
    let best = null;
    let bestDistance = Infinity;
    for (const known of KNOWN_DOMAINS) {
        if (known[0] !== domain[0]) continue; // typos rarely change the first letter
        const threshold = known.length <= 7 ? 1 : 2;
        const distance = editDistance(domain, known);
        if (distance <= threshold && distance < bestDistance) {
            best = known;
            bestDistance = distance;
        }
    }
    return best;
}

async function settle(fn) {
    try {
        return { records: await fn(), errorCode: null };
    } catch (err) {
        return { records: [], errorCode: err?.code || 'EUNKNOWN' };
    }
}

async function txtJoined(resolver, name) {
    if (typeof resolver.resolveTxt !== 'function') return { records: [], errorCode: 'ENODATA' };
    const { records, errorCode } = await settle(() => resolver.resolveTxt(name));
    return { records: records.map((chunks) => (Array.isArray(chunks) ? chunks.join('') : String(chunks))), errorCode };
}

/**
 * All DNS facts about one domain. Cached per run by checkEmails, since bulk
 * lists repeat domains heavily. `domainExists` is true/false when DNS gave
 * a definitive answer and null when the answer is unknown (timeout etc.).
 */
export async function checkDomainDns(domain, { resolver, checkSpfDmarc = false } = {}) {
    const r = resolver || new Resolver();
    const [mxRes, aRes, aaaaRes, spfRes, dmarcRes] = await Promise.all([
        settle(() => r.resolveMx(domain)),
        typeof r.resolve4 === 'function'
            ? settle(() => r.resolve4(domain))
            : Promise.resolve({ records: [], errorCode: 'ENODATA' }),
        typeof r.resolve6 === 'function'
            ? settle(() => r.resolve6(domain))
            : Promise.resolve({ records: [], errorCode: 'ENODATA' }),
        checkSpfDmarc ? txtJoined(r, domain) : Promise.resolve(null),
        checkSpfDmarc ? txtJoined(r, `_dmarc.${domain}`) : Promise.resolve(null),
    ]);

    const mxRecords = mxRes.records
        .map((m) => ({ exchange: String(m.exchange || '').toLowerCase().replace(/\.$/, ''), priority: m.priority }))
        .sort((x, y) => x.priority - y.priority);
    // RFC 7505 null MX ("MX 0 ."): the domain explicitly accepts no mail.
    const nullMx = mxRecords.length > 0 && mxRecords.every((m) => m.exchange === '' || m.exchange === '.');
    const hasMx = mxRecords.length > 0 && !nullMx;
    const aRecords = aRes.records;
    const aaaaRecords = aaaaRes.records;
    const hasAddress = aRecords.length > 0 || aaaaRecords.length > 0;
    // RFC 5321 implicit MX: no MX but an A/AAAA record still routes mail.
    const implicitMx = !hasMx && !nullMx && hasAddress;

    const codes = [mxRes.errorCode, aRes.errorCode, aaaaRes.errorCode].filter(Boolean);
    const hasRecords = hasMx || nullMx || hasAddress
        || Boolean(spfRes?.records.length) || Boolean(dmarcRes?.records.length);
    let domainExists;
    if (hasRecords) domainExists = true;
    else if (codes.includes('ENOTFOUND')) domainExists = false;
    else if (codes.length && codes.every((c) => c === 'ENODATA')) domainExists = true;
    else domainExists = null;

    // The mail route is undetermined when a lookup we depend on failed
    // transiently: MX itself, or (with no MX) the A/AAAA fallback.
    const mxTransient = TRANSIENT_CODES.has(mxRes.errorCode);
    const addressTransient = TRANSIENT_CODES.has(aRes.errorCode) || TRANSIENT_CODES.has(aaaaRes.errorCode);
    const dnsUnknown = !nullMx && (mxTransient || (!hasMx && !hasAddress && addressTransient));

    return {
        domain,
        domainExists,
        hasMx,
        nullMx,
        mxRecords: nullMx ? [] : mxRecords,
        aRecords,
        aaaaRecords,
        implicitMx,
        dnsUnknown,
        spfPresent: spfRes ? spfRes.records.some((t) => t.toLowerCase().startsWith('v=spf1')) : null,
        dmarcPresent: dmarcRes ? dmarcRes.records.some((t) => t.toLowerCase().startsWith('v=dmarc1')) : null,
    };
}

/**
 * Verify one email. `domainCache` (Map domain -> Promise<dnsInfo>) may be
 * shared across a bulk run. Rows with invalid syntax never touch DNS and
 * carry `dnsChecked: false` — main.js does not charge for them.
 */
export async function verifyEmail(raw, { resolver, checkSpfDmarc = false, domainCache } = {}) {
    const parsed = parseEmail(raw);
    const { localPart, domain } = parsed;
    const disposable = isDisposableDomain(domain);
    const roleBased = isRoleBased(localPart);
    const freeProvider = isFreeProviderDomain(domain);
    const suggestedDomain = parsed.syntaxValid ? suggestDomain(domain) : null;

    const base = {
        email: parsed.email,
        localPart,
        domain,
        syntaxValid: parsed.syntaxValid,
        disposable,
        roleBased,
        freeProvider,
        typoSuggestion: suggestedDomain && localPart ? `${localPart}@${suggestedDomain}` : null,
        suggestedDomain,
        checkedAt: new Date().toISOString(),
    };

    if (!parsed.syntaxValid) {
        return {
            ...base,
            domainExists: null,
            hasMx: false,
            mxRecords: [],
            implicitMx: false,
            spfPresent: null,
            dmarcPresent: null,
            dnsChecked: false,
            score: 0,
            status: 'invalid',
            reasons: parsed.syntaxErrors.map((e) => `Invalid syntax: ${e}`),
        };
    }

    let dnsPromise = domainCache?.get(domain);
    if (!dnsPromise) {
        dnsPromise = checkDomainDns(domain, { resolver, checkSpfDmarc });
        domainCache?.set(domain, dnsPromise);
    }
    const dns = await dnsPromise;

    const reasons = [];
    let score;
    let status;

    if (dns.dnsUnknown) {
        // DNS could not answer: say so instead of guessing. Score is capped
        // at 50 and the row should be retried, not mailed or discarded.
        score = 50;
        if (disposable) score -= 20;
        if (roleBased) score -= 10;
        if (suggestedDomain) score -= 15;
        score = Math.max(5, score);
        status = 'unknown';
        reasons.push('DNS lookup timed out or failed temporarily; mail route could not be determined. Retry later.');
    } else if (dns.nullMx) {
        score = 10;
        status = 'invalid';
        reasons.push('Domain publishes a null MX record (RFC 7505): it explicitly accepts no email.');
    } else if (!dns.hasMx && !dns.implicitMx) {
        status = 'invalid';
        if (dns.domainExists === false) {
            score = 0;
            reasons.push(`Domain ${domain} does not exist (NXDOMAIN).`);
        } else {
            score = 20;
            reasons.push('Domain has no MX record and no A/AAAA fallback: there is no route for email to this domain.');
        }
    } else {
        score = 100;
        if (dns.implicitMx) {
            score -= 25;
            reasons.push('No MX record; mail would fall back to the domain A/AAAA record (implicit MX), which many senders handle poorly.');
        } else {
            reasons.push(`Syntax valid and domain has ${dns.mxRecords.length} MX record(s). Mailbox existence was not checked (no SMTP).`);
        }
        if (disposable) {
            score -= 45;
            reasons.push('Disposable / throwaway email domain: address is likely short-lived and low-intent.');
        }
        if (roleBased) {
            score -= 15;
            reasons.push('Role-based address (info@, sales@, support@, …): usually a shared inbox, not a person.');
        }
        if (suggestedDomain) {
            score -= 30;
            reasons.push(`Domain looks like a typo of ${suggestedDomain}; suggested address: ${localPart}@${suggestedDomain}.`);
        }
        score = Math.max(0, score);
        status = (disposable || roleBased || suggestedDomain || dns.implicitMx) ? 'risky' : 'valid';
    }

    // Flags that are reported but do not lower the score: a free provider
    // says nothing about deliverability, and SPF/DMARC govern sending,
    // not whether this address can receive mail.
    if (freeProvider) reasons.push('Free email provider domain.');
    if (dns.spfPresent === false) reasons.push('No SPF record found (sending authentication; does not affect receiving).');
    if (dns.dmarcPresent === false) reasons.push('No DMARC record found (sending authentication; does not affect receiving).');
    if (status === 'unknown' || status === 'invalid') {
        if (disposable) reasons.push('Disposable / throwaway email domain.');
        if (roleBased) reasons.push('Role-based address (info@, sales@, support@, …).');
        if (suggestedDomain) reasons.push(`Domain looks like a typo of ${suggestedDomain}; suggested address: ${localPart}@${suggestedDomain}.`);
    }

    return {
        ...base,
        domainExists: dns.domainExists,
        hasMx: dns.hasMx,
        mxRecords: dns.mxRecords,
        implicitMx: dns.implicitMx,
        spfPresent: dns.spfPresent,
        dmarcPresent: dns.dmarcPresent,
        dnsChecked: true,
        score,
        status,
        reasons,
    };
}

export async function verifyEmails(emails, { concurrency = 10, onResult, ...opts } = {}) {
    const results = new Array(emails.length);
    const domainCache = new Map();
    let idx = 0;
    async function worker() {
        while (idx < emails.length) {
            const i = idx++;
            results[i] = await verifyEmail(emails[i], { ...opts, domainCache });
            if (onResult) await onResult(results[i]);
        }
    }
    const workers = Math.max(1, Math.min(concurrency, 50, emails.length || 1));
    await Promise.all(Array.from({ length: workers }, worker));
    return results;
}
