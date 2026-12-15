import { Actor, log } from 'apify';
import { Resolver } from 'node:dns/promises';
import { parseInputEmails, verifyEmails } from './verifier.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const rawEmails = parseInputEmails(input);

// Dedupe case-insensitively: a repeated address is one verification, and
// must not be charged twice.
const seen = new Set();
const emails = [];
for (const email of rawEmails) {
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    emails.push(email);
}
if (rawEmails.length !== emails.length) {
    log.warning(`Removed ${rawEmails.length - emails.length} duplicate address(es); duplicates are not charged.`);
}
if (!emails.length) {
    throw new Error('No emails in input. Provide "emails": ["user@example.com"] or paste a list into "emailsText".');
}

// Use the platform's system DNS resolver (external resolvers may be blocked).
const resolver = new Resolver();
const timeoutMs = input.timeoutMs ?? 5000;
const withTimeout = (p) => Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => {
        const err = new Error('DNS timeout');
        err.code = 'ETIMEOUT';
        rej(err);
    }, timeoutMs)),
]);
const timedResolver = {
    resolveMx: (d) => withTimeout(resolver.resolveMx(d)),
    resolve4: (d) => withTimeout(resolver.resolve4(d)),
    resolve6: (d) => withTimeout(resolver.resolve6(d)),
    resolveTxt: (d) => withTimeout(resolver.resolveTxt(d)),
};

const counts = { valid: 0, risky: 0, invalid: 0, unknown: 0 };
log.info(`Verifying ${emails.length} email(s) (syntax + DNS only, no SMTP mailbox check)...`);
await verifyEmails(emails, {
    resolver: timedResolver,
    concurrency: Math.min(Math.max(input.concurrency ?? 10, 1), 50),
    checkSpfDmarc: Boolean(input.checkSpfDmarc),
    onResult: async (result) => {
        await Actor.pushData(result);
        counts[result.status] = (counts[result.status] || 0) + 1;
        // Pay-per-event: one 'email-verified' charge per row whose DNS was
        // actually checked. Invalid-syntax rows are free (no DNS work was
        // done); duplicates were removed above and are never charged. The
        // event name must match the Monetization settings in Apify Console
        // (see PUBLISH.md).
        if (result.dnsChecked) {
            try { await Actor.charge({ eventName: 'email-verified' }); }
            catch (e) { log.warning(`Charge failed (event not configured?): ${e.message}`); }
        }
        log.info(`${result.email}: ${result.status}, score ${result.score}${result.dnsChecked ? '' : ' (syntax only, not charged)'}`);
    },
});
log.info(`Done: ${counts.valid} valid, ${counts.risky} risky, ${counts.invalid} invalid, ${counts.unknown} unknown.`);

await Actor.exit();
