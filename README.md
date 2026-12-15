# Bulk Email Verifier — Syntax, MX & Disposable Check (No SMTP)

**Email verifier / email validator / bounce check for whole lists.** Paste hundreds or thousands of addresses and get, per address: syntax validation, domain existence, **MX records** (with A/AAAA implicit-MX fallback), **disposable-domain** and **role-based** detection, a **free-provider** flag, **typo suggestions** (`gmial.com` → `gmail.com`), optional SPF/DMARC presence, a **0–100 score**, and a plain `valid` / `risky` / `invalid` / `unknown` status with human-readable reasons.

> **Honest scope — read this first.** This is **syntax + DNS verification only. There is no SMTP mailbox check** (Apify blocks outbound SMTP, and mailbox probing is unreliable behind catch-all domains and anti-enumeration defences anyway). `valid` means *"well-formed address whose domain publishes a mail route"* — it does **not** prove the mailbox exists, and this Actor will never claim it does. What it reliably removes is the bulk of list rot: malformed addresses, dead domains, domains that cannot receive mail, throwaway inboxes, shared role inboxes, and domain typos — before you pay for sending or burn sender reputation on bounces.

Built for **lead-list cleaning, CRM hygiene, signup-form backfills, and pre-send bounce checks** in Clay, Make, n8n, Zapier, or plain API pipelines.

## Quickstart

1. Add addresses to **Emails to verify**, or paste a comma/newline-separated list into **Or paste emails as text** (straight from a spreadsheet column works).
2. Optionally tick **Also check SPF / DMARC presence**.
3. Run. Export the dataset as CSV / Excel / JSON, or pull it via the Apify API.
4. Suggested triage: mail `valid`, review `risky` (or apply the `typoSuggestion`), drop `invalid`, re-run `unknown` later.

## Input

```json
{
  "emails": ["jane.doe@company.com", "info@company.com", "someone@gmial.com", "test@mailinator.com"],
  "emailsText": "extra1@example.com, extra2@example.com\nextra3@example.com",
  "checkSpfDmarc": false,
  "concurrency": 10,
  "timeoutMs": 5000
}
```

| Field | Meaning |
|---|---|
| `emails` | List of addresses, one per row. |
| `emailsText` | Optional extra list as text, separated by commas, semicolons or new lines. Merged with `emails`. |
| `checkSpfDmarc` | Also report `spfPresent` / `dmarcPresent` (2 extra DNS lookups per domain). Never affects the score — SPF/DMARC govern *sending*, not receiving. Default `false`. |
| `concurrency` | Parallel checks, 1–50 (default 10). DNS answers are cached per domain within a run, so lists with many addresses per domain stay fast. |
| `timeoutMs` | Per-query DNS timeout (default 5000). |

Duplicates are removed before checking and are **never charged twice**.

## Output (one dataset item per unique address)

```json
{
  "email": "someone@gmial.com",
  "localPart": "someone",
  "domain": "gmial.com",
  "syntaxValid": true,
  "domainExists": true,
  "hasMx": true,
  "mxRecords": [{ "exchange": "mail.gmial.com", "priority": 10 }],
  "implicitMx": false,
  "disposable": false,
  "roleBased": false,
  "freeProvider": false,
  "typoSuggestion": "someone@gmail.com",
  "suggestedDomain": "gmail.com",
  "spfPresent": null,
  "dmarcPresent": null,
  "dnsChecked": true,
  "score": 70,
  "status": "risky",
  "reasons": ["Domain looks like a typo of gmail.com; suggested address: someone@gmail.com."]
}
```

## How scoring works

Start at 100 for a syntactically valid address whose domain has MX records, then subtract:

| Finding | Points | Status effect |
|---|---|---|
| Disposable / throwaway domain | −45 | `risky` |
| Domain looks like a typo of a well-known provider | −30 | `risky` |
| No MX, only A/AAAA fallback (implicit MX) | −25 | `risky` |
| Role-based local part (`info@`, `sales@`, `support@`, `noreply@`, …) | −15 | `risky` |
| No MX and no A/AAAA route | score 20 | `invalid` |
| Null MX record — domain explicitly accepts no mail (RFC 7505) | score 10 | `invalid` |
| Domain does not exist (NXDOMAIN) | score 0 | `invalid` |
| Invalid syntax | score 0 | `invalid`, **free — not charged** |
| DNS timeout / temporary failure | capped at 50 | `unknown` — retry, don't guess |

Free-provider (`gmail.com`, `outlook.com`, …) and SPF/DMARC presence are reported as flags only; neither lowers the score, because neither says anything about whether the address can receive mail.

## Pricing

Pay per email verified — no subscription, no per-seat fees, no minimum list size.

| Plan | Price per 1,000 emails |
|---|---|
| Free | **$0.30** |
| Bronze | $0.27 |
| Silver | $0.24 |
| Gold | $0.20 |

Charging is deliberately narrow:

- **Invalid-syntax rows are free.** No DNS work is done for them, so you are not charged (event `email-verified` is only fired for rows whose DNS was actually checked).
- **Duplicates are free.** They are removed before checking.
- `unknown` rows (DNS timeout) are charged, because the DNS check was performed; re-running just those rows is cheap at these prices.

## FAQ

**Does this check that the mailbox actually exists?**
No — and be sceptical of any tool on this platform that claims to. SMTP mailbox probing is blocked on Apify and unreliable elsewhere (catch-all domains accept everything; Gmail/Outlook actively mislead probers). This Actor verifies everything that can be verified honestly from syntax and public DNS.

**What is the difference between `risky` and `invalid`?**
`invalid` cannot receive mail as written (bad syntax, dead domain, no mail route) — drop it. `risky` has a mail route but a quality problem (disposable, role-based, probable typo, implicit MX) — your call depending on the campaign.

**What should I do with `unknown`?**
DNS timed out or failed temporarily. The address was neither confirmed nor refuted; collect those rows and re-run them. They are never silently labelled valid or invalid.

**How are typo suggestions generated?**
Edit distance (including transpositions, so `gmial` → `gmail`) against well-known mailbox domains, only when the domain is not itself a known or disposable domain. Suggestions are advice, not rewrites — the original address is always returned unchanged.

**How complete is the disposable list?**
It embeds 80+ of the most common throwaway providers (Mailinator, Guerrilla Mail, YOPmail, 10 Minute Mail, temp-mail, …), including their subdomains. New disposable domains appear constantly, so `disposable: false` means "not a known disposable domain", not a guarantee of permanence.

**Can it verify catch-all domains?**
Catch-all behaviour can only be observed via SMTP, which this Actor does not do. A catch-all domain with MX records will score like any other MX domain.

**Is my list stored or shared?**
Addresses are processed in your own Actor run and written to your dataset. Nothing is sent to third-party verification APIs — checks use public DNS only.

## Limits

- Syntax checking is RFC-ish and intentionally strict: quoted-string local parts, address literals (`user@[192.0.2.1]`) and internationalised (non-ASCII) domains are reported invalid. In mailing lists those forms are almost always bad data.
- Very large lists: split into batches of roughly 10,000 addresses per run for comfortable run times; raise `concurrency` (max 50) before raising batch size.
- DNS answers reflect public DNS at check time; a domain mid-migration can flip between runs.
- Scores measure address/domain quality signals, not engagement, consent, or inbox placement. A `valid` score is not permission to mail someone.
