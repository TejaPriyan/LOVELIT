# YouPI-PG audit for LOVELIT

**Repository:** `gxurav1710/YouPI-PG`
**Commit audited:** `405327c`, 2026-11-01 ("Merge PR #137: chore(ci) bump docker/login-action")
**Audit date:** 2026-12-12
**Method:** static reading of the cloned source. Nothing from the repository was installed or run, and no request was sent to any instance of it. The only thing executed was Node's built-in URL parser, on a few sample host names, to see how they are normalised (finding G8). `npm audit` could not be run because the sandbox cannot reach the npm registry.

> History. LOVELIT's first audit of this gateway was written on 2026-10-18 against commit `6c82cfb`. That file was lost in a sandbox reset. This document is a fresh review of the newer code, not an edit of the lost text. It re-checks every concern the first review raised and says which are fixed. Where I could not verify a fix, I say so.

---

## 1. Verdict

| Use | Verdict |
|---|---|
| Local evaluation on an isolated machine, test money only | Reasonable |
| Staging with real bank notifications | Not yet. Meet the conditions in section 8 first |
| Production for LOVELIT (real customers, real money) | **Not appropriate** |

Why, in short:

1. **There is no licence.** `package.json:35` says `"license": "Commercial"`, and the README points to a `LICENSE` file, but no licence file is tracked in the repository. Without written permission from the owner, LOVELIT has no right to run, host or ship the code.
2. **Payment is inferred from unauthenticated text.** The gateway decides that a payment succeeded by reading SMS or email text. Nothing in the repository authenticates the source of an email (no DKIM, SPF or DMARC handling anywhere in the code or docs), and the SMS sender check looks only at the shape of the sender name. The repository's own `SECURITY_AUDIT.md` says "EXPERIMENTAL; NOT APPROVED FOR REAL-MONEY PRODUCTION", and its `SECURITY_REMEDIATION_REPORT.md` says "Do not use the current gateway as a source of payment settlement truth". I agree with both statements.
3. **A device ID is enough to submit bank observations on one route.** See G3.
4. **It is a young, fast-moving project.** Most of the problems found on 2026-10-18 were fixed within weeks, which is encouraging, but no independent reviewer has looked at the fixes and the same kinds of gap are still present.

LOVELIT does not integrate YouPI-PG. Its payment layer is provider-independent (see [PAYMENTS.md](PAYMENTS.md)).

---

## 2. What changed since the first review

Verified by reading the code at `405327c`:

| Earlier concern | Now |
|---|---|
| Anyone could create a payment and ask for it to be activated | Fixed. `POST /api/v1/payments` needs a merchant key or the admin token, and `autoActivate` is honoured only for test environments or the admin (`apps/payment-api/src/routes/payments.routes.js:43-110`). |
| `GET /payments/:id` returned customer details to anyone | Fixed. Non-owners get a reduced public view (`auth-guard.js`, `isPaymentOwner`). |
| Unauthenticated hook injection into the audit log | Fixed. `trigger-hook` needs a customer token, a bound device or owner credentials (`checkout.routes.js:1650-1700`). |
| Developer simulators usable in production | Blocked when `NODE_ENV=production` unless `YOUPI_ALLOW_DEV_TOOLS=true` (`auth-guard.js:45`). See G11 for the catch. |
| Admin token accepted from the query string | Fixed. Header only (`auth-guard.js:53-61`). |
| Webhooks: no retries, timestamp outside the signature, redirects followed | Mostly fixed. A durable outbox and retry worker exist, the timestamp and delivery id are inside the signed body, a second signature covers `timestamp.body`, and redirects are never followed (`webhook-engine.js:215-224`, `246`). |
| Merchant API key check accepted the webhook secret | Fixed in `verifyApiKey` (`packages/db/src/repositories/merchant.repository.js:173-181`): only the dedicated key's hash is accepted, compared in constant time. |
| Secrets had public placeholder defaults | Largely fixed. The encryption master key and tokens come from the environment or a secrets file, and values encrypted at rest include OTP codes and the stored merchant key. A migration replaces the legacy default webhook secret (`packages/db/src/migrate.js:208`). I did not test a fresh install. |
| Parsers accepted debits and balance lines as credits | Improved. A debit before a credit is rejected and balance clauses are stripped. Still heuristics (G2). |
| No OTP rate limit | Present. Five attempts, one code per mobile number per 30 seconds, and `check-user` is throttled per address (`customer.routes.js:6`, `60-110`). All three limits live in process memory (G11). |

---

## 3. Confirmed findings

Severity is for a deployment that takes real money.

### G1. No licence (Blocker)

`package.json:35` declares `"license": "Commercial"`. The README refers to a `LICENSE` file that is not in `git ls-files`. There is no grant of any right to use the code.

**Fix:** obtain a written licence or permission from the owner before any use beyond reading. LOVELIT ships none of the gateway's code.

### G2. "Verified" means "looked right" (High)

- Email: the sender is accepted when its domain matches a list of bank domains by string comparison (`packages/core/src/verification-pipeline.js:394-415`). Nothing checks DKIM, SPF, DMARC or `Authentication-Results` (a search for those terms in the code and docs finds nothing), so a forged `From:` line is as good as a real one.
- The accepted-sender test also allows `TEST`, `gmail-browser-automator` and any `*.youpi.local` domain regardless of environment (`verification-pipeline.js:417`, and `TEST` again at `:910`).
- SMS: the sender is checked for shape (alphanumeric, not purely numeric), not identity.
- Amount and reference matching are heuristics over free text.

**Fix:** do not treat message text as proof of settlement. Use a bank or aggregator API, or a settlement report, and reconcile. If messages stay as a hint, authenticate their origin and make a human or a second source confirm before releasing goods.

### G3. A device ID acts as a password on `POST /api/v1/pollers/events` (High)

`auth-guard.js:64-68` lets any request through at "observer" level if it carries an `X-Device-Id` header with any value. The handler (`apps/payment-api/src/routes/pollers.routes.js:129-142`) then only checks that a device with that ID exists and is active. The Android routes on the same file do the right thing (timestamp plus HMAC, `pollers.routes.js:426-460`); this one does not. Anyone who learns a device ID can submit observations for that merchant's receiving account.

**Fix:** require the timestamped HMAC on every observer route and delete the header-only pass-through.

### G4. Device signing key stored in plaintext (Medium)

At pairing, a random 32-byte key is generated and written to a column named `signing_key_hash` (`pollers.routes.js:375-382`), then used directly as the HMAC secret (`:458`). The name says hash; the value is the key. A database read yields every device's signing key. The repository already has `encryptAtRest`, which is applied to OTP codes and the merchant key but not here.

**Fix:** encrypt at rest, or store a derived verifier and keep the key only on the phone.

### G5. Pairing is not scoped to a merchant (Medium)

All devices pair with one system-wide `ANDROID_ENROLLMENT_SECRET` (`pollers.routes.js:31`, `:359`), and the merchant is taken from the request body, defaulting to the seed merchant (`:354`). A holder of the enrollment secret can enrol a device for any merchant ID they can guess.

**Fix:** issue a per-merchant, single-use, expiring enrolment token and derive the merchant from it.

### G6. Device records readable without logging in (Medium)

`GET /api/v1/devices/:id` and `GET /api/v1/devices/customer/:customerId` (`apps/payment-api/src/routes/device.routes.js:260-297`) have no credential check, and `requiredLevel` in `auth-guard.js:24-38` does not cover them. They return the device fingerprint hash, platform, timezone, language, customer ID and last-seen time.

**Fix:** require the customer's own session or the admin token.

### G7. One shared admin token and one shared observer token (Medium)

Every `/api/v1/admin/*` route accepts the same bearer token (`auth-guard.js:57-62`), and all observers share a second one. There are no per-user credentials, scopes, rotation history or audit identity.

**Fix:** per-operator credentials with scopes and an audit trail, or put the admin surface behind an identity-aware proxy.

### G8. Webhook address check looks at the text only (Low to Medium)

`validateOutboundWebhookUrl` (`packages/common/src/secrets.js`) rejects private addresses by examining the host string. It never resolves the name, and I found no DNS lookup in the production code. Two ways past it:

- IPv4-mapped IPv6 literals. Node normalises `http://[::ffff:127.0.0.1]/` to the host `::ffff:7f00:1`, and `http://[::ffff:a9fe:a9fe]/` (the cloud metadata address 169.254.169.254) to `::ffff:a9fe:a9fe`. Neither matches any pattern in `isPrivateAddress`.
- A public name that resolves to a private address.

Mitigations in place: redirects are never followed (`webhook-engine.js:246`) and the address is re-checked before every attempt (`:135`, `:439`). The address is set by an administrator, so this is an operator-level weakness, not a customer-level one.

**Fix:** resolve the name, check every resulting address, connect to the checked address, and treat IPv4-mapped addresses as the IPv4 address inside them.

### G9. Raw bank messages are kept indefinitely (High for privacy)

The text of every message the pipeline accepts as a payment observation is stored as received in `payment_observations.raw_payload` (`packages/db/src/repositories/observation.repository.js:13-36`, fed with `{ text: rawText }` at `apps/payment-api/src/routes/pollers.routes.js:310` and `:651`). Security events keep the raw and normalised message too (`customer.repository.js:357-416`, table `security_events`). I found no retention, purge or redaction job (searching for them finds only nonce and cooldown maps), and neither place passes the text through `encryptAtRest`. Bank messages routinely carry names, partial account numbers, balances and phone numbers. The first review found that the phone app forwards every message it sees, not only payment ones; I did not re-check the app at this commit.

**Fix:** keep only what is needed to match a payment, redact the rest at the phone and on the server, encrypt what remains, set a retention period, and document the processing for the people affected.

### G10. Committed Android binaries (Medium)

Three copies of `youpi-sms-gateway.apk` are committed (`apps/android-observer-app`, `apps/merchant-admin/public`, `apps/payment-api/public`) and one is served from a public route (`PUBLIC_ADMIN_PATHS`, `auth-guard.js:5`). I could not tie them to the source in the repository, and an app that reads every SMS is an attractive thing to tamper with.

**Fix:** build in CI from tagged source, publish a checksum and signing certificate fingerprint, and do not commit binaries.

### G11. Operations and edges (Operational)

- Persistence is not production-ready as shipped: the `render.yaml` free plan and a SQLite fallback are the documented defaults, and the repository's remediation report says persistence is not configured.
- Rate limits and the one-time OAuth state are per process. Several replicas, or a restart, reset them.
- The developer-tool lock depends on `NODE_ENV=production` being set; the default is open (still behind the admin token).
- No refunds, reversals or disputes are modelled.
- In the observation ingest handler, the cross-account check compares against `deviceMerchantId`, which is declared but never assigned (`pollers.routes.js:133-151`). It fails closed by accident (every cross-account request is refused), but it is not doing what its comment says.
- The earlier review noted an unofficial WhatsApp dependency. I did not re-check it.

---

## 4. Potential issues that still need verification

These are suspicions, not findings. I did not run anything, so none is confirmed.

- The state-machine and cross-merchant fixes are claimed in the repository's reports. I did not trace them.
- XSS and open-redirect fixes in the control centre and merchant admin were not reviewed.
- Git history may still hold the secrets and personal data that were removed from the working tree. It needs a scan with a secrets tool.
- Dependencies: `package-lock.json` exists now, but I could not run `npm audit`.
- `reports/` and the phase documents claim production-pilot readiness. I treat these as claims, not evidence.
- The Android app source was not reviewed (cleartext traffic, backup flag, signing).
- Webhook receivers are left to deduplicate by delivery ID, and the SDK's default freshness window is two hours (`packages/merchant-sdk/src/client.js:170`). A receiver that does not deduplicate can be replayed inside that window.

---

## 5. What it does well

- Admin routes and the dev simulators are now behind a token, with an explicit production switch.
- Constant-time comparisons for tokens and signatures; HMAC-signed webhooks with a timestamp inside the signed body.
- Write-ahead webhook delivery with retries, so a crash does not lose a notification.
- Secrets resolved from the environment or a secrets file, with at-rest encryption for the sensitive ones it covers.
- Candid self-assessment: the repository's own reports say what is not safe.

---

## 6. Remaining risks even if every finding were fixed

- The fundamental design is inference. A bank notification is a message about money, not the money. Without a settlement source, there is a window in which an order can be marked paid that was never credited, and a window in which a real payment goes unmatched.
- It needs a phone that reads every SMS, running all the time, on a SIM the merchant controls. Phone loss, app update, battery policies and carrier filtering all become payment outages.
- The merchant carries the whole compliance load that a payment aggregator would normally carry (refunds, chargebacks, reconciliation, personal-data handling).

---

## 7. Fit for LOVELIT and the decision

LOVELIT sells small digital packs. The requirement is that a purchase is granted only after something the customer cannot forge has said the money arrived, and that the grant is atomic and replay-safe. The gateway's proof (G2) cannot meet the first part today, and its operating model (G9, G10) adds privacy and supply-chain risk that a small shop should not take on.

Decision: LOVELIT does not integrate it. The payment layer is a port with a simulator for development and a Razorpay adapter that has been tested only against a local test double (see [PAYMENTS.md](PAYMENTS.md) for what is and is not proven). Production checkout is off by default.

---

## 8. Conditions to reconsider

Reconsider for staging only when all of these are true:

1. A written licence from the owner exists.
2. G2 is replaced by a source of settlement truth, or messages are authenticated at origin and a second source confirms.
3. G3, G4, G5 and G6 are fixed and covered by tests.
4. G9 has a retention rule, redaction and encryption.
5. The Android app is built in CI from tagged source with a published checksum.
6. A third party has reviewed the fixes and a run against a real bank account in test conditions has been recorded.

---

## 9. Not verified

Runtime behaviour of any part, the Android app, the control centre and merchant admin front ends, dependency vulnerabilities, git history, fresh-install behaviour, and the production-pilot claims in `reports/`. This audit is a reading of the code at one commit and goes stale as the project changes.
