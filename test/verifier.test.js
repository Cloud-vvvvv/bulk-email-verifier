import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    parseInputEmails,
    parseEmail,
    isDisposableDomain,
    isRoleBased,
    isFreeProviderDomain,
    suggestDomain,
    verifyEmail,
    verifyEmails,
} from '../src/verifier.js';
import { DISPOSABLE_DOMAINS } from '../src/lists.js';

// --- Injected resolver fixtures: no network in tests. ---
function dnsError(code) {
    const err = new Error(code);
    err.code = code;
    return err;
}

// Per-domain fixture table; anything unlisted behaves like a domain that
// exists but publishes nothing (ENODATA on every query).
function fakeResolver(fixtures) {
    const calls = { resolveMx: 0, resolve4: 0, resolve6: 0, resolveTxt: 0 };
    const answer = (kind) => async (name) => {
        calls[kind] += 1;
        const domain = name.replace(/^_dmarc\./, '');
        const fixture = fixtures[domain];
        const value = fixture?.[name.startsWith('_dmarc.') ? 'dmarcTxt' : kind];
        if (value === undefined) throw dnsError(fixture?.error || 'ENODATA');
        if (typeof value === 'string') throw dnsError(value); // error-code fixture
        return value;
    };
    return {
        calls,
        resolveMx: answer('resolveMx'),
        resolve4: answer('resolve4'),
        resolve6: answer('resolve6'),
        resolveTxt: answer('resolveTxt'),
    };
}

const MX = [{ exchange: 'mail.example.com', priority: 10 }];
const GOOD = {
    'gmail.com': { resolveMx: [{ exchange: 'gmail-smtp-in.l.google.com', priority: 5 }] },
    'company.com': {
        resolveMx: MX,
        resolveTxt: [['v=spf1 include:_spf.google.com -all']],
        dmarcTxt: [['v=DMARC1; p=reject; rua=mailto:dmarc@company.com']],
    },
    'mailinator.com': { resolveMx: MX },
    'gmial.com': { resolveMx: MX }, // parked typo domain that still has MX
    'fallback.example.com': { resolve4: ['192.0.2.10'] }, // no MX, A only
    'nomail.example.com': {}, // exists, publishes nothing
    'gone.example.com': { error: 'ENOTFOUND' }, // NXDOMAIN
    'slow.example.com': { error: 'ETIMEOUT' }, // DNS timeout
    'nullmx.example.com': { resolveMx: [{ exchange: '.', priority: 0 }] },
    'bare.example.com': { resolveMx: MX }, // MX but no SPF/DMARC
};

test('parseInputEmails merges array and comma/newline text', () => {
    const emails = parseInputEmails({
        emails: ['a@example.com', ' b@example.com '],
        emailsText: 'c@example.com,d@example.com\ne@example.com; f@example.com\n\n',
    });
    assert.deepEqual(emails, [
        'a@example.com', 'b@example.com', 'c@example.com',
        'd@example.com', 'e@example.com', 'f@example.com',
    ]);
    assert.deepEqual(parseInputEmails({ emails: 'x@example.com\ny@example.com' }),
        ['x@example.com', 'y@example.com']);
    assert.deepEqual(parseInputEmails({}), []);
});

test('syntax: valid forms pass, malformed forms fail with reasons', () => {
    for (const ok of ['user@gmail.com', 'first.last+tag@sub.company.co.uk', "o'brien@example.com", 'User@EXAMPLE.com']) {
        assert.equal(parseEmail(ok).syntaxValid, true, ok);
    }
    assert.equal(parseEmail('User@EXAMPLE.com').email, 'User@example.com');
    assert.equal(parseEmail('Jane Doe <jane@company.com>').email, 'jane@company.com');

    for (const bad of [
        'not-an-email', 'two@@example.com', '@example.com', 'user@',
        'user@example', 'user..name@example.com', '.user@example.com',
        'user.@example.com', 'user@-example.com', 'user@exam_ple.com',
        'user name@example.com', 'user@example.c', 'user@example.123',
        `${'a'.repeat(65)}@example.com`,
    ]) {
        const parsed = parseEmail(bad);
        assert.equal(parsed.syntaxValid, false, bad);
        assert.ok(parsed.syntaxErrors.length >= 1, bad);
    }
});

test('disposable list is embedded, deduplicated and covers subdomains', () => {
    assert.ok(DISPOSABLE_DOMAINS.length >= 80, `only ${DISPOSABLE_DOMAINS.length} disposable domains`);
    assert.equal(new Set(DISPOSABLE_DOMAINS).size, DISPOSABLE_DOMAINS.length);
    assert.equal(isDisposableDomain('mailinator.com'), true);
    assert.equal(isDisposableDomain('inbox.mailinator.com'), true);
    assert.equal(isDisposableDomain('gmail.com'), false);
    assert.equal(isDisposableDomain(null), false);
});

test('role-based and free-provider detection', () => {
    for (const role of ['info', 'sales', 'support', 'admin', 'noreply', 'no-reply', 'no.reply', 'sales+eu', 'customer-service']) {
        assert.equal(isRoleBased(role), true, role);
    }
    for (const person of ['jane', 'jane.doe', 'infofan', 'salesforce']) {
        assert.equal(isRoleBased(person), false, person);
    }
    assert.equal(isFreeProviderDomain('gmail.com'), true);
    assert.equal(isFreeProviderDomain('outlook.com'), true);
    assert.equal(isFreeProviderDomain('company.com'), false);
});

test('typo suggestions via edit distance, no false positives on known domains', () => {
    assert.equal(suggestDomain('gmial.com'), 'gmail.com');
    assert.equal(suggestDomain('gamil.com'), 'gmail.com');
    assert.equal(suggestDomain('gmail.con'), 'gmail.com');
    assert.equal(suggestDomain('hotmial.com'), 'hotmail.com');
    assert.equal(suggestDomain('yaho.com'), 'yahoo.com');
    assert.equal(suggestDomain('outlok.com'), 'outlook.com');
    assert.equal(suggestDomain('gmail.com'), null);
    assert.equal(suggestDomain('company.com'), null);
    assert.equal(suggestDomain('mailinator.com'), null);
});

test('valid company and gmail addresses score 100 / valid', async () => {
    const resolver = fakeResolver(GOOD);
    const company = await verifyEmail('jane.doe@company.com', { resolver });
    assert.equal(company.status, 'valid');
    assert.equal(company.score, 100);
    assert.equal(company.hasMx, true);
    assert.equal(company.domainExists, true);
    assert.equal(company.dnsChecked, true);
    assert.equal(company.spfPresent, null); // not requested -> not reported
    assert.equal(company.dmarcPresent, null);

    const gmail = await verifyEmail('someone@gmail.com', { resolver });
    assert.equal(gmail.status, 'valid');
    assert.equal(gmail.score, 100); // free provider is a flag, not a penalty
    assert.equal(gmail.freeProvider, true);
    assert.equal(gmail.typoSuggestion, null);
});

test('disposable, role-based and typo addresses are risky with lower scores', async () => {
    const resolver = fakeResolver(GOOD);

    const disposable = await verifyEmail('throwaway@mailinator.com', { resolver });
    assert.equal(disposable.status, 'risky');
    assert.equal(disposable.disposable, true);
    assert.equal(disposable.score, 55);

    const role = await verifyEmail('info@company.com', { resolver });
    assert.equal(role.status, 'risky');
    assert.equal(role.roleBased, true);
    assert.equal(role.score, 85);

    const typo = await verifyEmail('someone@gmial.com', { resolver });
    assert.equal(typo.status, 'risky');
    assert.equal(typo.typoSuggestion, 'someone@gmail.com');
    assert.equal(typo.suggestedDomain, 'gmail.com');
    assert.equal(typo.score, 70);
    assert.ok(typo.reasons.some((r) => r.includes('gmail.com')));
});

test('MX missing: A-record fallback is risky, no route at all is invalid', async () => {
    const resolver = fakeResolver(GOOD);

    const fallback = await verifyEmail('user@fallback.example.com', { resolver });
    assert.equal(fallback.hasMx, false);
    assert.equal(fallback.implicitMx, true);
    assert.equal(fallback.status, 'risky');
    assert.equal(fallback.score, 75);

    const noRoute = await verifyEmail('user@nomail.example.com', { resolver });
    assert.equal(noRoute.status, 'invalid');
    assert.equal(noRoute.domainExists, true);
    assert.equal(noRoute.score, 20);

    const nxdomain = await verifyEmail('user@gone.example.com', { resolver });
    assert.equal(nxdomain.status, 'invalid');
    assert.equal(nxdomain.domainExists, false);
    assert.equal(nxdomain.score, 0);

    const nullMx = await verifyEmail('user@nullmx.example.com', { resolver });
    assert.equal(nullMx.status, 'invalid');
    assert.equal(nullMx.hasMx, false);
    assert.equal(nullMx.score, 10);
    assert.ok(nullMx.reasons.some((r) => r.includes('null MX')));
});

test('DNS timeout is unknown (retry), never guessed as valid or invalid', async () => {
    const resolver = fakeResolver(GOOD);
    const slow = await verifyEmail('user@slow.example.com', { resolver });
    assert.equal(slow.status, 'unknown');
    assert.equal(slow.domainExists, null);
    assert.equal(slow.score, 50);
    assert.equal(slow.dnsChecked, true); // DNS was attempted -> chargeable row
});

test('invalid syntax never touches DNS and is not chargeable', async () => {
    const resolver = fakeResolver(GOOD);
    const bad = await verifyEmail('not-an-email', { resolver });
    assert.equal(bad.status, 'invalid');
    assert.equal(bad.score, 0);
    assert.equal(bad.syntaxValid, false);
    assert.equal(bad.dnsChecked, false);
    assert.equal(resolver.calls.resolveMx, 0);
});

test('SPF/DMARC presence is reported only when requested and never scored', async () => {
    const resolver = fakeResolver(GOOD);
    const withAuth = await verifyEmail('jane@company.com', { resolver, checkSpfDmarc: true });
    assert.equal(withAuth.spfPresent, true);
    assert.equal(withAuth.dmarcPresent, true);
    assert.equal(withAuth.score, 100);

    const bare = await verifyEmail('jane@bare.example.com', { resolver, checkSpfDmarc: true });
    assert.equal(bare.spfPresent, false);
    assert.equal(bare.dmarcPresent, false);
    assert.equal(bare.score, 100); // sending auth does not affect receiving
    assert.equal(bare.status, 'valid');
});

test('verifyEmails preserves order, caches DNS per domain, streams results', async () => {
    const resolver = fakeResolver(GOOD);
    const streamed = [];
    const results = await verifyEmails(
        ['a@company.com', 'b@company.com', 'c@gmail.com', 'bad-syntax'],
        { resolver, concurrency: 2, onResult: async (r) => streamed.push(r.email) },
    );
    assert.deepEqual(results.map((r) => r.email),
        ['a@company.com', 'b@company.com', 'c@gmail.com', 'bad-syntax']);
    assert.equal(streamed.length, 4);
    assert.equal(resolver.calls.resolveMx, 2); // company.com once + gmail.com once
    assert.deepEqual(results.map((r) => r.status), ['valid', 'valid', 'valid', 'invalid']);
});
