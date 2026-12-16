# Local development

How to run LOVELIT on your own computer, change it, and check your changes.

## What you need

| Needed for | What | Notes |
| --- | --- | --- |
| Everything | Node.js 22.18 or newer | LOVELIT runs TypeScript directly (Node strips the types) and uses the built-in `node:sqlite` module. Built and tested on 22.23.4. Node prints "SQLite is an experimental feature" on start; that is expected. |
| Everything | npm | Installs the five runtime packages and the build tools. |
| MP4 video export, `npm run test:e2e`, template pictures, brand image | ffmpeg and ffprobe (with the libx264 encoder), plus Playwright and its Chromium | Optional. Without them the site still works and says plainly that video is not available on this machine. Install the browser with `npx playwright install chromium`. |
| Remaking paper textures (`npm run textures`) | Python 3 with numpy and Pillow | Optional. The textures are already in `public/textures`. |
| Remaking the bundled fonts (`scripts/make-fonts.py`) | Python 3 with fontTools, and the source fonts installed on the machine | Optional and rarely needed. |

A note on installing: the npm registry could not be reached in the environment where this version was built, so `npm install` itself was never run for this project there. The dependencies were supplied from a pre-installed toolchain at the same versions that `package.json` names. They are ordinary registry packages, so `npm install` is expected to work, but that exact step is untested. There is no `package-lock.json` for the same reason. After your first successful install, commit the lock file that npm writes.

## First run

```
cp .env.example .env
npm install
npm run build
npm start
```

Open the address the server prints (by default http://localhost:3000).

What happens on the first start:

- `./data/` is created with an empty database, `media/` and `share-previews/` folders, and a random development secret in `./data/.dev-secret`.
- The six products are put on the shop shelf. A restart never overwrites a price an administrator has changed.
- Payments use the **simulator** (a clearly labelled "simulated" button; no money moves) because `PAYMENTS_PROVIDER` is unset and `NODE_ENV` is `development`.
- Nobody is an administrator. There is no default account.

Make yourself an administrator, then sign in on the site and open `/admin`:

```
npm run create-admin -- you@example.com
```

It asks for a password of at least 12 characters, or reads `LOVELIT_ADMIN_PASSWORD` if you set it (useful in scripts). Running it again for an existing address makes that person an administrator and sets the new password.

Other commands for operators (run from the project folder):

| Command | What it does |
| --- | --- |
| `npm run reset-password -- you@example.com` | Sets a new password (from `LOVELIT_NEW_PASSWORD` or a hidden prompt), keeps the person's role, signs them out everywhere and writes the reset to the activity log. LOVELIT sends no email, so this is how a lost password is handled. |
| `node --env-file-if-exists=.env server/cli.ts grant you@example.com botanical-flowers` | Gives a person a pack without a purchase. The pack ids are in `shared/collections.ts`. The same can be done in Administration. |
| `npm run seed` | Adds any missing products. Normally unnecessary; the server does it at start. |
| `npm run backup -- /path/to/backups` | Copies the database, pictures and share previews. See [DATABASE.md](DATABASE.md). |

## Working on the code

```
npm run dev
```

This rebuilds the web app when a file it uses changes, and restarts the server when a file in `server/` or `shared/` changes. There is no hot reload: refresh the browser. Changes under `art/` or to the templates only show up after you remake the generated content (see "Remaking generated content" below).

Where things are:

| Folder | What lives there |
| --- | --- |
| `server/` | The Node server: `app.ts` (start-up, housekeeping), `http.ts` (router, headers, CSRF, limits), `auth.ts`, `routes/` (one file per area), `payments/` (provider port, simulator, Razorpay, the verified-event pipeline), `render/` (MP4 worker), `migrations/`, `cli.ts`. |
| `web/` | The React app: `site/` (home, gallery), `studio/` (the editor), `viewer/` (the public page and the opening letter), `shop/`, `account/`, `admin/`, `lib/` (router, stores, dialogs), `styles/` (design tokens and CSS). |
| `shared/` | Code used by both sides: the scene renderer (`render.ts`), animation maths (`anim.ts`), text layout, fonts, colour, occasions, collections, the QR encoder and money helpers. |
| `art/` | The illustrations, drawn as code (flowers, butterflies, envelopes, ribbons, frames, characters, paper). |
| `content/` | Generated: `catalog.json` (115 illustrations) and `templates/*.json` (13 templates). Written by `npm run assets`. |
| `scripts/` | Build, content and maintenance scripts. |
| `public/` | Fonts, paper textures, template and illustration previews, brand image, favicon. |
| `tests/` | `unit/`, `integration/` and `e2e/`. See [TESTING.md](TESTING.md). |

How the editor, the public page, picture export and the video renderer stay identical: they all draw a page with the same function in `shared/render.ts`, which produces SVG. Change how something looks there and every output follows.

Rules the code relies on:

- **Erasable TypeScript only.** Node removes types without compiling, so no `enum`, no constructor parameter properties, and imports end in `.ts`. The type checker enforces this (`erasableSyntaxOnly`).
- **Tests cannot import `.tsx`.** Helpers a test needs live in plain `.ts` files (for example `web/lib/export-options.ts`, `web/lib/safe-next.ts`, `web/lib/cart.ts`).
- **No emojis anywhere**, in code, copy, data or documents. `tests/unit/no-emoji.test.ts` scans the project and fails the build. The rupee sign and the degree sign are not emojis and are fine.
- **Money is integer paise.** Prices come from the database, never from the browser.
- **The React type shim.** `@types/react` could not be installed where this was built, so `types/react-shim.d.ts` declares the few React types the code uses. If you install `@types/react` and `@types/react-dom`, delete the shim and run `npm run typecheck`. That swap has not been tried.

Checks to run before you share a change:

```
npm run typecheck        TypeScript, including the tests. Silence means it passed.
npm test                 unit and integration tests (about half a minute)
npm run test:e2e         the browser journeys (about five minutes; needs Playwright and Chromium)
```

## Remaking generated content

| You changed | Run |
| --- | --- |
| An illustration in `art/`, or a template in `scripts/templates.ts` | `npm run assets`, then `npm run template-previews` (needs Chromium) and `npm run assets` once more so the catalogue notices the new pictures |
| The scene renderer or a bundled font | `npm run template-previews`, then `npm run assets` |
| The paper textures | `npm run textures` |
| The brand picture shown when the site is linked | `npm run brand-image` |
| A font file | See "Changing fonts" below |

Template previews are drawn by a real browser with the real renderer, so they must be regenerated after any change that alters how a template looks. A template without a picture is listed without one rather than with a broken image.

### Changing fonts

The fonts named in the original brief (Cormorant Garamond, DM Sans, Caveat and others) could not be downloaded where this was built, so LOVELIT ships open-licensed substitutes. To change them: put the WOFF files in `public/fonts`, add one entry to `shared/fonts.ts`, run `node scripts/measure-fonts.ts` (needs Chromium) and copy the width figure it suggests into that entry, then run `npm run template-previews` and `npm run assets`. The licences of the current fonts are listed in [ASSET_LICENSING.md](ASSET_LICENSING.md).

## When something goes wrong

| What you see | What it means |
| --- | --- |
| `Cannot start: SESSION_SECRET must be set...` | `NODE_ENV=production` needs a real secret and an https `PUBLIC_BASE_URL`. See [DEPLOYMENT.md](DEPLOYMENT.md). |
| `This database was created for development and cannot be opened by a production server` | Development and production data are kept apart on purpose. Give each its own `DATA_DIR`. |
| `This database contains simulated payments...` | Same protection: a database that ever held a simulated payment can never run in production. |
| The studio says video export is not available | The message names the missing part (ffmpeg, ffprobe, Playwright or Chromium). Install it or set `FFMPEG_PATH`, `FFPROBE_PATH`, `CHROMIUM_PATH`. Everything else keeps working. |
| `EADDRINUSE` | Another program has the port. Change `PORT`. |
| A picture is missing from the template gallery | Run the template previews step above. |
| Chromium refuses to start as root | LOVELIT passes `--no-sandbox` when it runs as root. In production run the server as an ordinary user instead (see [DEPLOYMENT.md](DEPLOYMENT.md)). |
