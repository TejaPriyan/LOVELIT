# Known limitations

What LOVELIT does not do, does only partly, or has not been proven to do. Nothing here is hidden elsewhere in the product: where a feature is unavailable, the interface says so instead of showing something that does not work.

The most important points first.

1. **The Razorpay connection has never run against Razorpay.** It was written from Razorpay's documentation and tested only against a local test double that signs events the way the documentation describes. Treat checkout as unproven until you have finished the test-mode checklist in [PAYMENTS.md](PAYMENTS.md). In production, checkout stays off until a provider is configured.
2. **MP4 files were verified with ffprobe and by extracting frames, not by playing them in a browser.** The Chromium available where this was built cannot decode H.264, so playback in real browsers and on phones is untested.
3. **LOVELIT runs as one server with one SQLite database and files on local disk.** It does not scale across several servers, and it needs a disk that survives restarts.
4. **There is no email.** No verification, no password-reset email, no receipts or notices by email. A lost password is handled by the operator on the command line.
5. **The accessibility checks are automated.** Nobody has tested the site with a screen reader or on real phones, and only Chromium was used.

## Payments and the shop

- Provider support is Razorpay (unproven, see above) and a development simulator. There is no other provider. The simulator is labelled as simulated everywhere, is refused in production, and a database that ever held a simulated payment can never be opened by a production server.
- **Disputes and chargebacks are not processed.** A partial refund is ignored by the payment pipeline, so an administrator has to decide what to do by hand. A full refund takes the pack away.
- **A payment confirmed after the order was cancelled still counts.** The money was taken, so the order becomes paid.
- Receipts are simple and carry no tax invoice, GST breakdown or invoice numbering scheme beyond the receipt number. Whether you must issue invoices depends on your business.
- Terms, a refund and cancellation policy and contact details are not provided. Payment providers and the law expect them before live payments. Only a privacy page ships.
- Guests are asked to create an account before checkout. That is enforced in the interface, not by the server. What a guest has bought moves to the account when they register.
- Seller details on receipts come from `MERCHANT_NAME`, `MERCHANT_ADDRESS` and `MERCHANT_TAX_ID`. Until you set them, receipts say "Your business name"; Administration shows a notice and, with Razorpay on, the start-up log warns.
- Prices are in rupees only (integer paise). There is no tax calculation, discount code, gift card or multi-currency support.
- A published page keeps its premium drawings after a refund, because the snapshot carries them and the public page does not check the purchase again. Taking the page down is an administrator action.

## Making and sharing wishes

- **Premium drawings and templates cannot be edited without the pack.** Not owning one shows a locked preview; trying to use it gets a refusal that names the pack.
- A download of a wish leaves out premium drawings the person does not own and says so.
- **Template and illustration previews are generated pictures.** They must be remade (`npm run template-previews`, `npm run assets`) after any change to a template, an illustration or the renderer.
- A template page opens with about a second of blank paper while its empty photo slots animate in.
- A picture export keeps the page's shape. When the chosen size has a different shape, the page is centred on its own page colour.
- Photos are shrunk in the browser only when they are over the size limit (10 MB by default, `UPLOAD_MAX_BYTES`). Smaller photos are uploaded as they are and re-encoded on the server.
- Deleting a picture clears the frames that use it in the wish that is open; it does not search every other wish. A picture used by a live shared page cannot be deleted until that page is unpublished.
- The share preview picture (what a link looks like in a message) is made in the owner's browser when they publish. A page published some other way has no preview picture.
- The pictures of a shared page are cached by browsers and proxies for up to five minutes, so a picture may stay visible for that long after the page is unpublished. The page itself stops answering at once.
- Page visits are counted once per visitor per hour, from an in-memory record that a restart clears.
- Shared pages are marked "do not index", so search engines are asked to stay away. There is no option to make one findable.
- Administrator takedown removes a link, not the person. Nothing stops them making a new one.

## Video export

- It needs ffmpeg with libx264, ffprobe, the Playwright package and its Chromium on the server. Without them the studio says which part is missing and everything else works.
- Each person may start 10 renders per 10 minutes. Finished files are deleted after 24 hours by default.
- Rendering was exercised for real (frames and file structure checked) in the build environment only. Behaviour under load, on other machines, and with long or heavy wishes is untested.
- H.264 is covered by patent licensing pools. See [ASSET_LICENSING.md](ASSET_LICENSING.md).

## Accounts and data

- There is no email verification, no two-factor sign-in, no sign-in alerts and no "sign in with" service.
- Administrators can only be made with `npm run create-admin` on the server.
- The sign-in limit for one email address (8 attempts in 10 minutes) counts every attempt. Someone who knows an address can use that to keep its owner from signing in for up to ten minutes.
- A guest's work is kept only while their browser session can reach it. A guest who has not been seen for 30 days and has no live session has their drafts, pictures, links and videos erased. Orders and access records are kept. A person who registers can bring the guest work with them.
- When a guest registers and brings their work along, the per-person limits (100 projects, 200 pictures by default) are not re-applied at that moment, so an account can hold more than the usual limit afterwards.
- There is no "download my data" feature. Deleting an account erases the content and anonymises the account row, and keeps financial records.
- Wishes and pictures are stored unencrypted by the application. Encrypt the disk.

## Running it

- One process, SQLite (through Node's `node:sqlite`, which Node still labels experimental), pictures and videos on local disk. See [DATABASE.md](DATABASE.md) and [DEPLOYMENT.md](DEPLOYMENT.md).
- Rate limits and visit counters live in memory. A restart clears them, and they mean nothing across several servers.
- Behind a reverse proxy the server trusts exactly one hop (`TRUST_PROXY=true`, last entry of `X-Forwarded-For`). A different arrangement needs a code change.
- When it runs as root (as in many containers), Chromium is started with `--no-sandbox`. Run the service as an ordinary user instead.
- Backups are a command you schedule. A restore was tested by the automated tests, not on a real server. There is no point-in-time recovery.
- The health check answers as long as the process does; it does not test the database or the disk.
- There is no error tracking, metrics or alerting.
- A migration that changes existing rows has not been exercised, because there is only one migration so far ([MIGRATIONS.md](MIGRATIONS.md)).
- The Razorpay checkout script is allowed by the content policy only when Razorpay is the configured provider.

## Design and accessibility

- Native dialogs let Tab move on to the browser's own controls after the last control inside the dialog. This is how the browser's `<dialog>` works. The tests check that the keyboard never lands on the page behind a dialog, that Escape closes it, and that focus returns to what opened it.
- The contrast check skips text that sits over a gradient or picture, because the colour behind it is not one value. The count of what it judged and what it skipped is written to `tests/e2e/output/responsive/contrast.txt` on each run.
- The keyboard-focus test follows the first 22 tab stops of six pages, not every stop on every page.
- The fonts are open-licensed substitutes for the ones named in the original brief, so the type is close in spirit but not identical.

## Where the build differs from the original brief

| The brief preferred | What was built | Why |
| --- | --- | --- |
| Next.js | A small Node server and a React single-page app built with esbuild | The npm registry was not reachable while building, so only what was already installed could be used |
| Tailwind | Hand-written CSS driven by design tokens | Same |
| Motion, Lottie, Remotion | An animation engine of our own (`shared/anim.ts`), SVG drawing, and a headless-browser frame renderer with ffmpeg | Same |
| Postgres | SQLite through `node:sqlite` | Same, and it keeps the project runnable with nothing to install. See [DATABASE.md](DATABASE.md) for what moving would involve |
| Object storage | Pictures and videos on local disk | Same |
| `@types/react` | A small type shim, `types/react-shim.d.ts` | Same |
| A lock file | None | `npm install` could not run, so there is no `package-lock.json` to commit |
| The brief's named fonts | Open-licensed substitutes | The font hosts were not reachable |

Some of these are reasonable to revisit once you have normal network access, and none of them changes what the product does for a person using it.
