# LOVELIT

Some feelings deserve more than a message.

LOVELIT is a web app for making personal digital gifts: a letter that arrives in an envelope, a scrapbook of memories with turning pages, an animated card. You write and arrange it in a studio in the browser, then share it as a private link or a QR code, download it as pictures, or render it as a video.

This folder is the whole application: the server, the web app, the illustrations (drawn as code), the templates, the tests and the guides. It is a real, working program, not a mock-up. This page says plainly what has and has not been proven.

## Where it stands

- **Works and is tested here:** the home page and gallery, the creation studio (text, photos, drawings, colours and textures, drag, resize, rotate, undo, autosave), 13 templates, letters in envelopes, multi-page scrapbooks, entrance animations and effects, PNG, JPG and zip downloads, a published page for each wish with a private link, a QR code made from that link, unpublish, new link, revoke and expiry, accounts and guest sessions, the shop with six packs, an administrator area, a privacy page, backups.
- **Works if you install more:** MP4 video export needs ffmpeg (with libx264) and Chromium on the server. Without them the studio says so and everything else carries on.
- **Not proven:** payments with a real provider. The Razorpay connection has never run against Razorpay; it was tested only against a local test double. Until you have done the test-mode checklist in [docs/PAYMENTS.md](docs/PAYMENTS.md), treat checkout as unproven. In production it stays off until you configure it. During development a clearly labelled simulator stands in, and no money moves.
- **Not proven:** playing the MP4 files in a browser (they were checked with ffprobe and by extracting frames), a live deployment on a real host, and use with a screen reader or on real phones.

Test results on 2026-12-13: type check clean; 485 of 485 unit and integration tests pass; 85 of 85 browser journey steps pass. Details, and what they do not prove, are in [docs/TESTING.md](docs/TESTING.md).

## Run it

You need Node.js 22.18 or newer. Nothing else is required for everything except video.

```
cp .env.example .env
npm install
npm run build
npm start
```

Open http://localhost:3000. To use the administrator area, make yourself an administrator, sign in on the site, then open `/admin`:

```
npm run create-admin -- you@example.com
```

`npm install` could not be run in the environment where this was built (the npm registry was unreachable), so that step is untested here and there is no `package-lock.json`. Commit the one npm writes for you. More in [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md).

## What it does

- **Occasions.** Fifteen, from birthday and anniversary to apology, farewell and "just because".
- **Studio.** Text in six font families, photographs, 115 illustrations (flowers, butterflies, envelopes, ribbons, frames, leaves, stamps, characters), solid, gradient and textured paper, undo and redo, keyboard control, autosave, and a preview that plays the wish.
- **Templates.** Thirteen: nine free and four premium birthday designs, including letters and multi-page scrapbooks.
- **Animation.** Entrances such as fade, slide, zoom, typewriter, flower bloom, photo reveal, butterfly landing and ribbon reveal, and effects such as floating petals, confetti, butterflies, golden dust and light leaks. The home page, letters and scrapbooks respect the reduced-motion setting.
- **Letters.** A sealed envelope that opens on request, with a way to skip the opening.
- **Sharing.** Publishing takes a snapshot behind a long random link. Editing afterwards stays private until you publish again. You can unpublish, make a new link, revoke it for good, or let it expire. A revoked or unpublished link shows a plain notice and none of the wish. A QR code is generated from the real link, and the link carries a title, description and picture for messages.
- **Downloads.** PNG or JPG of a page, all pages as JPEGs in a zip, and MP4 video (with ffmpeg and Chromium). The published page is the interactive version.
- **Shop.** Six packs (botanical flowers, vintage envelopes, butterfly animations, premium birthday templates, cinematic animations, and a complete scrapbook bundle), priced by the server in whole paise. Nothing unlocks until a verified payment event or a server-to-server confirmation; refunds take access away; a person's purchases are theirs alone.
- **Accounts.** Anyone can start as a guest; registering keeps their work. Passwords are stored as scrypt hashes. There is no email: a lost password is reset by the operator.
- **Administration.** Five sections: Summary, People, Shared wishes, Shop (prices, orders, payment events) and Activity (a log of what was done and by whom). Administrators can take a page down with a reason, disable a person, grant or remove a pack and change a price.

## What works on its own, and what needs setting up

| Thing | On its own | To go further |
| --- | --- | --- |
| Studio, templates, sharing, QR codes, downloads, accounts, administration | Yes | |
| Public links that others can open | On your own network | A server with a domain, HTTPS and a reverse proxy ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)) |
| MP4 video | No | ffmpeg with libx264, ffprobe, Playwright and its Chromium on the server |
| Shop with practice payments | Yes, in development (labelled simulated) | |
| Real payments | No | A Razorpay merchant account, keys, a registered webhook, and a passed test-mode checklist ([docs/PAYMENTS.md](docs/PAYMENTS.md)) |
| Keeping data safe | A folder on disk | Scheduled backups, an encrypted disk ([docs/DATABASE.md](docs/DATABASE.md)) |
| Email | Not provided | Nothing sends email today |

Services that need an account or a paid plan: a server and a domain name for deployment; a Razorpay merchant account (business verification and per-payment fees; see the fee note in [docs/PAYMENTS.md](docs/PAYMENTS.md)) only if you sell the packs. No database service, object store, CDN, email service or analytics is used.

## How it is built

A small Node.js server (TypeScript run directly by Node) with SQLite through `node:sqlite`, and a React 19 single-page app bundled by esbuild, with hand-written CSS driven by design tokens. One drawing function (`shared/render.ts`) produces the SVG for the studio, the public page, picture export and video frames, so they all look the same. The illustrations are code. Money is integer paise and prices come from the database. The payment layer is a provider-independent port with a simulator and a Razorpay adapter.

Where this differs from the original brief:

| The brief preferred | Built | Why |
| --- | --- | --- |
| Next.js, Tailwind | Node server, React and esbuild, hand-written CSS | The npm registry was unreachable while building, so only installed tools were usable |
| Motion, Lottie, Remotion | An animation engine in `shared/anim.ts`, SVG drawing, a headless-browser frame renderer with ffmpeg | Same |
| Postgres | SQLite | Same, and it runs with nothing to install |
| Object storage | Local disk | Same |
| The brief's fonts | Open-licensed substitutes ([docs/ASSET_LICENSING.md](docs/ASSET_LICENSING.md)) | The font hosts were unreachable |
| `@types/react`, a lock file | A small type shim, no `package-lock.json` | `npm install` could not run |

## The payment gateway that was considered

The open-source YouPI-PG gateway was reviewed and rejected for LOVELIT. In short: it decides that money arrived by reading bank text messages and emails that nothing authenticates; one of its routes lets a device ID stand in for a credential; it stores raw bank messages indefinitely; and it carries no licence. The reasons, with file references, and what has improved since the first look are in [docs/SECURITY_AUDIT_YOUPI_PG.md](docs/SECURITY_AUDIT_YOUPI_PG.md). LOVELIT does not integrate it.

## Guides

| Guide | What is in it |
| --- | --- |
| [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md) | Installing, running, the project layout, regenerating content, troubleshooting |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Putting it on a server: settings, start-up checks, proxy, backups, updating |
| [docs/DATABASE.md](docs/DATABASE.md) | Tables, storage, retention, backup and restore, limits of SQLite |
| [docs/MIGRATIONS.md](docs/MIGRATIONS.md) | How schema changes are applied and how to add one |
| [docs/PAYMENTS.md](docs/PAYMENTS.md) | How a purchase works, what is proven, the Razorpay test-mode checklist |
| [docs/SECURITY.md](docs/SECURITY.md) | Controls in place, the tests that prove them, what has not been done |
| [docs/SECURITY_AUDIT_YOUPI_PG.md](docs/SECURITY_AUDIT_YOUPI_PG.md) | The review of the third-party gateway |
| [docs/ASSET_LICENSING.md](docs/ASSET_LICENSING.md) | Where every illustration, font and package came from and what it allows |
| [docs/TESTING.md](docs/TESTING.md) | How to run the tests, what each layer covers, what is not proven |
| [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) | Everything that is partial, missing or unproven |
| `.env.example` | Every setting, with comments and placeholders only |

## Licence

No licence has been chosen for LOVELIT's own code and artwork, so by default nobody else may copy or reuse them. Third-party software and fonts keep their own licences, listed in [docs/ASSET_LICENSING.md](docs/ASSET_LICENSING.md).
