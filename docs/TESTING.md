# Testing

How LOVELIT is tested, how to run the tests, what they cover, and what they do not prove.

## Running the tests

```
npm run typecheck     TypeScript over the whole project, tests included. No output means it passed.
npm test              unit and integration tests, about 35 seconds
npm run test:unit     only the unit tests
npm run test:integration   only the integration tests
npm run test:e2e      browser journeys, about five minutes
```

Single files and journeys:

```
node --test --test-reporter=spec tests/integration/shop.test.ts
node tests/e2e/run.ts --only shop,admin          run chosen journeys (studio, sharing, shop, accounts, admin, responsive)
node tests/e2e/run.ts --no-build                 skip the check that rebuilds the web app when it is out of date
```

What the tests need beyond Node:

| Tests | Need | If it is missing |
| --- | --- | --- |
| Everything | Node 22.18 or newer | They do not start. |
| Browser journeys, template previews | Playwright and its Chromium | The run stops and says so. |
| The QR code tests (unit and browser) | Python 3 with OpenCV (`import cv2`) as an independent decoder | Those tests are reported as skipped, with the reason, not as passed. |
| The real video tests (`render-real.test.ts`) | ffmpeg with libx264, ffprobe, Chromium | Skipped with the reason. |

A skipped test never counts as a pass. In the build environment nothing was skipped.

Tests never use the network. The payment provider is either the simulator or a Razorpay test double that runs inside the test process, and every test server gets its own empty data folder.

## Latest results

Recorded on 2026-12-13 in the build environment (Node 22.23.4, Chromium from Playwright 1.63.0, ffmpeg 6.1.1):

| Check | Result |
| --- | --- |
| `npm run typecheck` | Clean |
| `npm test` | 485 tests in 87 suites: 485 passed, 0 failed, 0 skipped |
| `npm run test:e2e` | 6 journeys, 85 steps: 85 passed, 0 failed, 0 skipped (about 4 minutes 40 seconds) |

These numbers describe the code in this folder on that day. Run the commands yourself; do not rely on this table. Earlier figures quoted anywhere in the project's history belong to an earlier build that was lost and rebuilt, and are not current.

## The layers

**Unit tests (`tests/unit`, 9 files, 167 tests)** exercise pure code: the scene renderer, text layout and animation maths, fonts, geometry, the QR encoder (decoded back by OpenCV), the studio editor's operations, the content catalogue, helpers the browser app relies on (`client-helpers.test.ts`), and the rule that nothing in the project contains an emoji.

| File | Tests |
| --- | --- |
| `client-helpers.test.ts` | 51 |
| `content.test.ts` | 22 |
| `fonts-markup.test.ts` | 5 |
| `geometry-scene.test.ts` | 13 |
| `no-emoji.test.ts` | 2 |
| `qr.test.ts` | 10 |
| `render.test.ts` | 29 |
| `studio-editor.test.ts` | 22 |
| `text-anim.test.ts` | 13 |

**Integration tests (`tests/integration`, 14 files, 318 tests)** start the real server on a real database in a temporary folder and talk to it over HTTP. They are the main evidence for the server's rules.

| File | Tests | Covers |
| --- | --- | --- |
| `accounts.test.ts` | 28 | Guests, registration, sign-in, sign-out, password change, account deletion, sessions |
| `admin.test.ts` | 39 | Every administrator route, who can and cannot use it, the summary, the activity log |
| `backup.test.ts` | 7 | Backup and restore, including starting a server from a backup |
| `catalog.test.ts` | 17 | The illustration catalogue, previews, premium files and who may fetch them |
| `cli.test.ts` | 6 | `create-admin`, `reset-password`, `grant` |
| `config.test.ts` | 21 | Settings, the production start-up checks, keeping development and production data apart |
| `media.test.ts` | 18 | Uploads: formats, limits, re-encoding, ownership, deletion, the size setting |
| `projects.test.ts` | 24 | Saving, copying, deleting, ownership, conflicts |
| `publishing.test.ts` | 35 | Publishing, snapshots, unpublish, new link, revoke, expiry, preview tags, premium rules |
| `razorpay.test.ts` | 25 | The Razorpay adapter against a local test double: signatures, replays, amounts, orders |
| `render-real.test.ts` | 2 | A real MP4 made with real ffmpeg and Chromium, checked with ffprobe |
| `render.test.ts` | 18 | The video job queue: limits, ownership, retries, retention, availability messages |
| `security.test.ts` | 37 | Headers, cookies, CSRF, rate limits, route protection, secrets, proxy handling |
| `shop.test.ts` | 41 | Cart, orders, server pricing, payment events, failures, duplicates, refunds, receipts, entitlements |

**Browser journeys (`tests/e2e`, 6 journeys, 85 steps)** drive real Chromium against a real server, as a person would. Each journey also fails if anything unexpected happens in the browser while it runs (a script error, a failed request, a console error).

| Journey | Steps | What a person does |
| --- | --- | --- |
| studio | 16 | Starts from the home page, a blank card or a template; edits text, colours, art and photos; drags, resizes, rotates, nudges; undoes; reloads and finds the work saved; downloads a PNG and a zip of JPEGs; previews |
| sharing | 13 | Publishes, copies the link, scans the QR code with a separate decoder, opens it as a stranger in another browser, sees edits stay private until published, unpublishes, republishes, turns the link off for good, opens a sealed letter, turns scrapbook pages on a phone |
| shop | 19 | Browses the shelf, adds to cart, sees server totals, checks out with the simulator, abandons, fails, retries, pays twice, cancels, sees the packs appear, and finds that another person cannot see any of it |
| accounts | 12 | Reads the forms, fails to sign in, registers after making a wish as a guest, signs out and in, is sent back to where they were (never to another site), changes the password, deletes the account |
| admin | 12 | Is refused as a visitor, guest and member; signs in as an administrator; disables a member, takes a wish down, changes a price, grants and removes a pack; reads the activity log |
| responsive | 13 | Opens 23 pages at 5 window sizes and checks layout, target sizes, names, headings, contrast, keyboard focus, dialogs, the letter and scrapbook with only a keyboard, and reduced motion |

## The master brief's required journeys

| The brief asks for | Where it is tested |
| --- | --- |
| Creative editor | `studio` journey (steps 1 to 16 of the run); `studio-editor.test.ts`, `render.test.ts`, `text-anim.test.ts`, `geometry-scene.test.ts` |
| Sharing: publish, a separate session, QR from the real URL, revoke, a revoked page reveals nothing | `sharing` journey: publish, a stranger in a separate browser, the QR code read back by OpenCV, unpublish and "turning the link off for good", the plain notice that shows none of the wish; `publishing.test.ts` |
| Shop: browse, details, add to cart, server-side totals, order | `shop` journey; `shop.test.ts` |
| Abandoned checkout, failed payment | `shop` journey ("leaving without paying...", "a failed payment is explained...", "after a failure the same order can be paid"); `shop.test.ts` |
| Delayed confirmation, duplicate webhooks | `shop.test.ts`: "a verified payment that arrives after the person cancelled is honoured: the money was taken, so the pack is granted, once", "delivering the same event again changes nothing", "the same event delivered twice at the same moment is still applied once"; `razorpay.test.ts`: "confirming after the browser says it paid", "simultaneous deliveries of one event grant once"; `shop` journey: "paying for the same order a second time grants nothing twice" |
| Mismatched amounts and references | `shop.test.ts`, `razorpay.test.ts` |
| Nothing unlocks before verified payment | `shop` journey ("a payment claimed by the browser is not believed: forged paid messages unlock nothing"); `shop.test.ts` |
| A purchase persists; other people cannot reach it | `shop` journey ("the packs are in My collections, still there after a reload", "another person cannot see the order, its receipt, the collections, or the premium files") |
| Security: price tampering, another person's project, premium files, invalid signatures, replay, mismatched references, administrator routes | See the table in [SECURITY.md](SECURITY.md) |
| Responsive, accessible, reduced motion | `responsive` journey |
| Backups and restore | `backup.test.ts` |

## Checks that were shown to catch what they claim to

A test that has never failed has not been shown to work. These were checked by breaking the thing on purpose and watching the right test fail, then restoring it:

- Opening the administrator price edit to ordinary members: the `admin` journey failed.
- Hiding the keyboard focus ring on the navigation links: the `responsive` journey failed.
- Putting the old fixed 12 MB cap back on picture uploads: the new size-setting test failed.
- Earlier in the build: the cart race (two quick changes) fails without its guard, and the contrast check failed on the old grey text colours before they were darkened.

## What the tests do not prove

- **Razorpay itself.** The adapter is tested against a local double built from Razorpay's documentation. It has never talked to Razorpay.
- **MP4 playback in a browser.** Files are checked with ffprobe and by extracting frames; the test Chromium cannot decode H.264.
- **Other browsers and real devices.** Everything ran in Chromium, with emulated phone sizes. There was no Firefox, Safari, real phone or tablet.
- **Screen readers.** The accessibility checks are automated: names, structure, contrast, target size, keyboard focus. Nobody has used the site with a screen reader.
- **Contrast over gradients and pictures** is not judged (the colour behind is not one value). The number judged and skipped is written to `tests/e2e/output/responsive/contrast.txt`.
- **Keyboard order everywhere.** The focus check follows the first 22 stops on six pages.
- **Load and scale.** No load test was run.
- **A live deployment.** Nothing has been tested on a real host, behind a real proxy, with real TLS.
- **Migrations on existing data.** Only one migration exists.
- **Dependencies' own vulnerabilities.** `npm audit` could not run.

## Adding tests

- Put pure logic in a `.ts` file under `shared/` or `web/lib/` so a unit test can import it. Tests cannot import `.tsx`.
- For a server rule, add an integration test: `startTestApp()` in `tests/integration/helpers.ts` gives a fresh server, `makeAdmin()` an administrator, and each client keeps its own cookies and page token.
- For a person-level flow, add a step to a journey in `tests/e2e/journeys`. Use `Watched` pages so unexpected errors fail the step, and `j.open({ phone: true })` for a phone.
- A new test should be shown to fail first when the behaviour it protects is removed.
- Keep wording plain and free of emojis; the emoji test scans tests too.
