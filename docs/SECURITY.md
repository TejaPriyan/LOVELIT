# Security

What LOVELIT does to protect people's work, their purchases and the administrator tools, what has been tested, and what has not. This is the project's own summary. The review of the third-party payment gateway that was considered and rejected is separate: [SECURITY_AUDIT_YOUPI_PG.md](SECURITY_AUDIT_YOUPI_PG.md).

**Status in one paragraph.** The controls below are implemented and covered by automated tests that run against the real server. No outside security review, penetration test or fuzzing has been done. The Razorpay connection has never run against Razorpay. The application stores people's wishes and their pictures unencrypted in its own database (use disk encryption where you host it), and it has no email verification, no two-factor sign-in and no password-reset email. Treat it as a carefully built first version, not a hardened product.

## What is being protected

| Asset | Main risks | Where it is handled |
| --- | --- | --- |
| A person's drafts and pictures | Another person reading or changing them; a shared link leaking more than was published | Ownership checks on every route; snapshots for sharing; pictures private until a live page uses them |
| Shared pages | Guessable links; a revoked page still showing content; the page revealing its owner | Random link ids; a non-live link answers 410 with a plain notice and no wish content; no owner identity in public answers |
| Purchases and premium content | Paying less than the price; unlocking without paying; downloading premium files for free; forged or repeated payment messages | Server-side prices; verified payment events only; entitlement checks on every premium route and file |
| Accounts | Guessing passwords; stolen sessions; forged requests from other sites | scrypt hashes; hashed session tokens; rate limits; CSRF token plus origin check |
| Administrator tools | A member or visitor using them | Every `/api/admin` address needs an administrator; there is no way to become one through the website |
| Secrets | Payment keys or the server secret reaching a browser or a log | Read from the environment on the server only; tested never to appear in any answer |

## Controls in place

**Sessions and cookies.** A visitor gets a random session token. Only its SHA-256 hash is stored, so a copy of the database cannot be replayed as cookies. The cookie is `HttpOnly`, `SameSite=Lax` and scoped to the site; over https it becomes a `__Host-` cookie that is `Secure` and has no `Domain`. Signing in gives a new session and ends the old one. Signing out ends the session on the server. Sessions last 180 days for guests and 30 days for accounts, extended at most once a day while in use. A forged, garbage or expired cookie is simply no session.

**Cross-site request forgery.** Every state-changing request needs a page token that belongs to its own session. The token lives in the session payload the page receives, never in a cookie, so another site cannot make the browser send it. A request that says it came from another site is refused even with a valid token. The one exception is the payment webhook, which has no session and proves itself with a signature over the raw bytes.

**Passwords.** Passwords are stored as salted scrypt hashes (N=32768, r=8, p=1), after Unicode normalisation. Accounts need 8 to 200 characters and a short list of very common passwords is refused with advice. Administrator passwords set on the command line need 12. A wrong password and an unknown email give exactly the same answer, and an unknown email still pays the cost of a hash, so neither the words nor the timing reveal which accounts exist. Changing the password asks for the current one and ends other sessions.

**Rate limits.** Counted per address (or per person once signed in), in the server's memory:

| Action | Limit |
| --- | --- |
| Visitor sessions created | 60 per hour per address |
| Accounts created | 15 per hour per address |
| Sign-in attempts | 30 per 10 minutes per address, and 8 per 10 minutes per email |
| Password change, account deletion | 10 per 10 minutes, 5 per hour |
| Cart changes | 60 per minute |
| Orders created, payments started, confirmations | 30 per hour, 20 per 10 minutes, 30 per minute |
| Publishing | 30 per 10 minutes |
| Saving a wish, creating a wish | 120 per minute, 40 per 10 minutes |
| Picture uploads | 60 per 10 minutes |
| Video renders | 10 per 10 minutes |
| Payment webhook | 600 per minute per address |

Behind a proxy the address is the last entry of `X-Forwarded-For`, and only when `TRUST_PROXY=true`. With it off, the header is ignored, so it cannot be used to dodge a limit. A refusal says how long to wait.

**Who may do what.** Each route declares who may call it. The tests read the real route table, so a route added later without its protection fails them: routes that need a session answer 401 to a visitor with none; state-changing routes refuse a signed-in person who sends no page token; guests are refused by account-only routes and ordinary accounts by administrator routes. Projects, pictures, orders, receipts, shared links and library items are scoped to their owner, and another person's request for them is refused.

**Pictures.** Every upload is decoded and re-encoded as WebP with orientation applied and metadata (location, camera, copyright) dropped. SVG is refused whatever it is labelled, because it can carry scripts. Files that only claim to be pictures, empty files, files over the size limit and pictures that claim absurd dimensions (over 60 million pixels) are refused before they are unpacked. Stored names never come from the client.

**Sharing.** A publication is a snapshot taken when the person pressed Publish; editing afterwards changes nothing public. Links use long random ids. Unpublished, revoked or expired links answer 410 and reveal none of the wish. Public answers carry `X-Robots-Tag: noindex`. Social preview tags are escaped and belong to that wish only. A picture cannot be removed while a live page uses it, and someone else's picture cannot be put in your wish.

**Premium content.** The premium drawings are held in `content/catalog.json`, which the server reads and never serves as a file. Using one in the studio, previewing it, publishing it or downloading it needs the pack: otherwise the answer is 402 and names the pack. A downloaded copy of a wish leaves out premium drawings the person does not own and says so.

**Payments.** The server prices every cart from its own database, in whole paise; an amount sent by the browser is ignored. The browser saying "paid" proves nothing. An order is paid only by a verified provider event or by asking the provider, server to server, what happened to that order. Events are verified over the exact bytes received, are deduplicated by event id (or body hash), must be recent, and must match the stored order's amount, currency, reference and account; a mismatch is recorded and refused. The grant of access and the receipt number happen in one database transaction, so a duplicate or concurrent delivery grants once. A refund takes access away. Provider keys and secrets stay on the server. Card, UPI and bank details never reach LOVELIT. The simulator is development-only, is refused in production, and cannot be switched on from the browser. Details are in [PAYMENTS.md](PAYMENTS.md).

**Headers and errors.** Every answer, including errors and files, carries a strict content security policy (same-origin scripts only, no plugins, no framing, no `eval`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a referrer policy, a permissions policy, and cross-origin isolation headers. `Strict-Transport-Security` is sent only when the site is served over https. The policy allows Razorpay's checkout script and frame only when Razorpay is the configured provider. Answers do not name the software. A failure inside the server never shows its internals. Paths are resolved against fixed folders, and no spelling of a path reaches outside them. Links the server writes use `PUBLIC_BASE_URL`, never a header the visitor controls.

**Logs and privacy.** Visitor addresses are never stored. The activity log keeps a 16-character keyed tag that lets an administrator see whether two events came from one address but cannot be turned back into it. Passwords are stored only as hashes, session tokens only as hashes, and payment webhook bodies only as a SHA-256 with the ids needed to match them. The activity log keeps no address and no password; the administrator browser journey checks this. Deleting an account erases the person's wishes, pictures, links and videos and anonymises the account row; financial records stay. Details are in [DATABASE.md](DATABASE.md).

**Operator accounts.** There is no default administrator and no password in the repository. Administrators are made only with the command line tool on the server. An administrator cannot disable their own account. Every administrator change is written to the activity log with who made it.

## Where the master brief's security tests live

| Requirement | Test |
| --- | --- |
| Price tampering | `shop.test.ts`: "an amount sent by the browser is ignored", "amounts in the request are ignored, and a price changed later does not touch an order already made"; browser journey "shop": "a different signed-in person sending prices of their own still pays the server's price" |
| Another person's project | `projects.test.ts`: "nobody can open, save, copy, delete or share a project that is not theirs"; `publishing.test.ts`: "other people cannot see or change a link that is not theirs"; browser journey "accounts": "signing out leaves the work private; the next visitor of this browser cannot open it" |
| Premium files without the pack | `security.test.ts`: "the premium drawings in content/catalog.json are not served as a file"; `publishing.test.ts`: "a premium drawing needs its pack"; browser journey "shop": "premium drawings are locked in the studio and refused as files before anything is bought" |
| Invalid webhook signatures | `shop.test.ts`: "a wrong, missing or malformed signature is rejected and grants nothing", "a body changed after signing is rejected"; `razorpay.test.ts`: "the signature must match the exact bytes" |
| Replayed webhooks | `shop.test.ts`: "delivering the same event again changes nothing", "an old or future-dated event is rejected as a replay"; `razorpay.test.ts`: "an event id makes delivery idempotent" |
| Mismatched transaction reference or amount | `shop.test.ts`: "a correctly signed event with the wrong amount is recorded and refused", "an event for an order this server never created grants nothing"; `razorpay.test.ts`: "someone else's payment for a different order cannot pay this one" |
| Administrator endpoints without authorisation | `security.test.ts`: "every address under /api/admin needs an administrator"; `admin.test.ts`; browser journey "admin": "no administrator address answers a visitor, a guest or a member" |

The full list is in [TESTING.md](TESTING.md). Some of the checks were also shown to fail when the protection is removed. For example, opening the price edit to ordinary members made the administrator browser journey fail.

## What has not been done

- No independent security review, penetration test, fuzzing or load test.
- The Razorpay adapter and the browser launcher for its checkout have never run against Razorpay. Test mode is the first thing to do (see [PAYMENTS.md](PAYMENTS.md)).
- Dependencies were not scanned. `npm audit` could not run where this was built because the npm registry was unreachable. Run it after your first install. There are five runtime packages (`react`, `react-dom`, `sharp`, `zod`, `jszip`) plus optional Playwright and build tools.
- No email verification, no password-reset email, no two-factor sign-in, no sign-in alerts. A person who loses their password needs the operator to run `npm run reset-password`.
- Wishes and pictures are not encrypted by the application.
- Rate limits live in memory, so a restart resets them. They are right for one server and meaningless across several.
- The content policy allows inline styles (`style-src 'unsafe-inline'`) because the drawings use them; scripts are same-origin only.
- No security contact or `security.txt` is published. Add one before launch.
- Backups hold personal data and hashes; protecting them is the operator's job.

## Operator checklist

1. Set `NODE_ENV=production`, a real `SESSION_SECRET` and an https `PUBLIC_BASE_URL`; the server refuses to start otherwise.
2. Put HTTPS in front of it; set `TRUST_PROXY=true` only behind a proxy you control.
3. Run the service as an ordinary user. Keep the settings file readable only by that user.
4. Create administrators with `npm run create-admin`, with strong unique passwords.
5. Encrypt the disk that holds `DATA_DIR` and the backups.
6. Leave payments off until the Razorpay test-mode checklist is complete, and keep its results.
7. Run `npm audit`, then `npm test` and `npm run test:e2e` after any dependency change.
8. Publish a way to report a problem, and write terms and a refund policy before taking money.
