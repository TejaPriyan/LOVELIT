# Assets and licences

A record of everything in LOVELIT that is not ordinary program text: where it came from and what it may be used for. It is a statement of what is in the project, not legal advice.

## At a glance

| What | How many | Where it came from | Licence or status |
| --- | --- | --- | --- |
| Illustrations (flowers, butterflies, envelopes, ribbons, frames, leaves, stamps, characters, celebration and paper pieces) | 115 (91 free, 24 in the premium packs) | Drawn for LOVELIT as code in `art/`. No stock images, clip art or traced artwork. | Original to this project. Shop customers get the use rights in the text below. No licence for the code and artwork themselves has been chosen (see "Still to decide"). |
| Templates | 13 (9 free, 4 premium birthday) | Composed for LOVELIT in `scripts/templates.ts`, with original wording | Same as above |
| Paper textures | 8 | Generated from fixed random seeds by `scripts/build-textures.py` | Original to this project |
| Brand mark, favicon, social picture | 3 | Drawn for LOVELIT; the social picture is made by `npm run brand-image` from the mark and the bundled fonts | Original to this project |
| Template and illustration previews | 128 | Produced by drawing the real templates and illustrations with the real renderer | Same as what they show |
| QR code encoder | 1 | Written for LOVELIT in `shared/qr.ts` from the published structure of ISO/IEC 18004; tested by decoding its output with an independent decoder | Original code. See the trademark note below. |
| Fonts | 10 files, 6 families | Open-licensed substitutes, listed below | GUST Font License and SIL Open Font License 1.1 |
| Photographs | 0 | None are bundled. Every photo a person sees was put there by that person. | Belongs to the person who uploaded it |

Nothing the interface shows is a placeholder for something missing. If a picture, template or font is not present, it is left out rather than faked.

## Illustrations, templates and textures

All of it was made for this project and nothing was copied or traced from another work. The drawings are program code, so they can be changed and regenerated: `npm run assets` rebuilds the catalogue (`content/catalog.json`) and previews, and `npm run textures` redraws the textures.

Previews of the premium drawings are small public pictures shown on the shelf and in the shop, so people can see what they would buy. The drawings themselves (the vector data) are not served as files; see [SECURITY.md](SECURITY.md).

### What customers may do

The text shown under "Licence" on every product page, and stored with the product, is:

> LOVELIT original artwork. Use it in your own wishes, picture exports, videos and published pages. You may not resell, redistribute or upload the artwork files themselves.

Your site's terms should say the same, and should say what happens to a person's published page if a refund removes their access. Today a published page keeps working: its snapshot carries copies of the drawings it uses and the public page does not check the purchase again. New publishing and downloads do need the pack (see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)).

## Fonts

The fonts named in the original design brief (Cormorant Garamond, DM Sans, Caveat and similar) could not be downloaded where this was built. LOVELIT ships open-licensed substitutes instead, so the type is not identical to the brief. The files are in `public/fonts`, and their licences travel with them in `public/fonts/licenses`.

| Files | Family | Used for | Licence |
| --- | --- | --- | --- |
| `pagella.woff`, `pagella-italic.woff` | TeX Gyre Pagella (Palatino-style serif) | Titles and letters; the site's display face | GUST Font License |
| `lora.woff`, `lora-italic.woff` | Lora | Long letters in a wish | SIL OFL 1.1 |
| `chorus.woff` | TeX Gyre Chorus (calligraphic) | Names, greetings and signatures | GUST Font License |
| `adventor.woff` | TeX Gyre Adventor (geometric sans) | Round, friendly text at large sizes | GUST Font License |
| `lovelit-sans.woff`, `-italic`, `-bold` | Lovelit Sans, cut down from Carlito (which is based on Lato) | The interface and captions | SIL OFL 1.1 |
| `cursor.woff` | TeX Gyre Cursor (typewriter) | Typewriter lettering and the typing animation | GUST Font License |

What to keep to:

- Keep `public/fonts/licenses` with the fonts whenever you copy or deploy them.
- The GUST files were repackaged from OTF to WOFF with no change to the design. The licence asks that a modified version be renamed; if you edit the glyphs, rename the family.
- Lovelit Sans is a modified version of Carlito (reduced to Latin letters, punctuation and the rupee sign). The OFL does not allow a modified version to keep the reserved name, so it is called Lovelit Sans. Keep that rule if you change it.
- The OFL does not allow selling the fonts by themselves.
- Pictures are drawn in the browser with these font files, taken from your own server and put inside the drawing while it is turned into a PNG or JPG; the finished picture holds pixels, not fonts. Nothing is downloaded from another site.

To change fonts, see "Changing fonts" in [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md).

## The QR code

The encoder is original code. The structure it follows is the published ISO/IEC 18004 standard. "QR Code" is a registered trademark of Denso Wave Incorporated, which has stated that it does not exercise its patent rights over the standardised code. Confirm that for your own situation if QR codes are central to what you sell.

## Software that is included

These are the packages the running site needs. The licences were read from the installed packages (versions as built):

| Package | Version | Licence | Used for |
| --- | --- | --- | --- |
| react, react-dom (with scheduler) | 19.2.8 | MIT | The web app |
| jszip | 3.10.1 | MIT or GPL-3.0-or-later (LOVELIT uses it under the MIT option) | Making the zip download |
| zod | 3.25.76 | MIT | Checking what the server receives |
| sharp | 0.35.4 | Apache-2.0 | Re-encoding pictures |
| libvips, supplied as `@img/sharp-libvips-*` with sharp | 1.3.3 | LGPL-3.0-or-later | The image library inside sharp (prebuilt, used unmodified) |

Notices: the web build keeps the copyright notices of React and JSZip. Each bundle that contains them ends with a link to a `.LEGAL.txt` file next to it in `dist/assets`, and the server serves those files.

Only for building and testing: esbuild (MIT), TypeScript (Apache-2.0), `@types/node` (MIT), and Playwright (Apache-2.0, also used at run time for video export).

Tools you install on your own machine, none of which LOVELIT bundles:

- **ffmpeg** with the libx264 encoder, for MP4 export. Its licence depends on how it was built (libx264 is GPL). You run it as a separate program on your server.
- **Chromium**, installed by Playwright, for drawing video frames and previews. It is under BSD-style and other open licences.
- **Python** with numpy, Pillow and fontTools, only when you regenerate textures or fonts. The files they make are already in the project.
- **H.264 video** is covered by patent licensing pools. LOVELIT does not ship an encoder. If you offer video export commercially, get advice on whether your use needs a licence.

Loaded from outside only when you turn it on: Razorpay's checkout script (`checkout.razorpay.com`), allowed by the content policy only when Razorpay is the configured provider, and subject to Razorpay's terms. Nothing else is fetched from another site; fonts, pictures and scripts all come from your own server.

## People's own content

People upload photos and write messages. That content belongs to them and is kept for them, shown only on pages they publish, and erased when they delete their account (see [DATABASE.md](DATABASE.md)). Your terms should say that people must have the right to use what they upload, and say how someone can report a page. Administrators can take a link down with a reason (see [SECURITY.md](SECURITY.md)); there is no tool for handling formal copyright notices beyond that.

## Still to decide

1. **A licence for LOVELIT's own code and artwork.** No `LICENSE` file has been added, because the choice belongs to the owner. Until one exists, the default is that nobody else may use or copy it.
2. **Names.** No trademark search has been done for "LOVELIT" or the product names.
3. **Terms, refund and cancellation policy and the privacy text.** The privacy page describes what the software does. Have the legal pages reviewed for your country and your business before you take payments.
