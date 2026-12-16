# Builds the web fonts in public/fonts from open-licensed fonts that are installed on the build machine.
# Run once, by hand, with:  python3 -I scripts/make-fonts.py
#
# Why this exists: the fonts named in the original brief (Cormorant Garamond, DM Sans, Caveat, Dancing
# Script and so on) could not be downloaded where this project was built, so it ships with the
# open-licensed families that were installed there instead. To use other fonts, add the WOFF files to
# public/fonts and one entry to shared/fonts.ts. Nothing else needs to change.
#
# Licence handling:
#   * TeX Gyre (GUST Font License) and Lora (SIL OFL, reserved name "Lora") are only repackaged from
#     OTF/TTF to WOFF. No table is edited, so they are not modified versions.
#   * Carlito (SIL OFL, reserved name "Carlito") is cut down to Latin letters and renamed "Lovelit Sans",
#     which is what the OFL asks for when a reserved name is involved.
#
# WOFF2 is not produced because the Python brotli module is not installed here. WOFF is supported by
# every current browser.

import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'fonts'
LIC = OUT / 'licenses'
GYRE = Path('/usr/share/texmf/fonts/opentype/public/tex-gyre')
GOOGLE = Path('/usr/share/fonts/truetype/google-fonts')
CROSS = Path('/usr/share/fonts/truetype/crosextra')

# (output name, source file): packaged as they are
REPACK = [
    ('pagella.woff', GYRE / 'texgyrepagella-regular.otf'),
    ('pagella-italic.woff', GYRE / 'texgyrepagella-italic.otf'),
    ('lora.woff', GOOGLE / 'Lora-Variable.ttf'),
    ('lora-italic.woff', GOOGLE / 'Lora-Italic-Variable.ttf'),
    ('chorus.woff', GYRE / 'texgyrechorus-mediumitalic.otf'),
    ('adventor.woff', GYRE / 'texgyreadventor-regular.otf'),
    ('cursor.woff', GYRE / 'texgyrecursor-regular.otf'),
]

# Carlito, subset and renamed
SANS = [
    ('lovelit-sans.woff', CROSS / 'Carlito-Regular.ttf', 'Regular'),
    ('lovelit-sans-italic.woff', CROSS / 'Carlito-Italic.ttf', 'Italic'),
    ('lovelit-sans-bold.woff', CROSS / 'Carlito-Bold.ttf', 'Bold'),
]

# basic Latin, Latin-1, Latin Extended-A, general punctuation, the rupee sign and a few typographic marks
UNICODES = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x180))
    + list(range(0x2010, 0x2028))
    + [0x2030, 0x2032, 0x2033, 0x2039, 0x203A, 0x2044, 0x20AC, 0x20B9, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2215, 0x2248, 0x2260, 0x2264, 0x2265, 0x25CF]
)


def repack(dest: str, src: Path) -> None:
    font = TTFont(str(src), recalcTimestamp=False)
    font.flavor = 'woff'
    font.save(str(OUT / dest))


def cut_and_rename(dest: str, src: Path, style: str) -> None:
    opts = subset.Options()
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.glyph_names = False
    opts.hinting = False
    opts.flavor = 'woff'
    font = TTFont(str(src), recalcTimestamp=False)
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=UNICODES)
    sub.subset(font)
    family = 'Lovelit Sans'
    full = f'{family} {style}' if style != 'Regular' else family
    ps = f"LovelitSans-{style}"
    name = font['name']
    for rec in list(name.names):
        if rec.nameID in (1, 16):
            rec.string = family
        elif rec.nameID in (4,):
            rec.string = full
        elif rec.nameID == 6:
            rec.string = ps
        elif rec.nameID == 3:
            rec.string = f'Lovelit Sans {style} derived from Carlito'
        elif rec.nameID == 7:
            rec.string = ''
        elif rec.nameID == 1 or rec.nameID == 2:
            pass
    # keep the copyright and licence notices; add a note that this is a modified version
    for rec in name.names:
        if rec.nameID == 0 and 'Carlito' in str(rec):
            rec.string = str(rec) + ' Lovelit Sans is a modified version (Latin subset) of Carlito.'
    font.flavor = 'woff'
    font.save(str(OUT / dest))


def licences() -> None:
    text = Path('/usr/share/doc/fonts-crosextra-carlito/copyright').read_text(encoding='utf8')
    block = text.split('License: OFL-1.1', 1)[1]
    lines = []
    for raw in block.splitlines():
        if raw.startswith(' .'):
            lines.append('')
        elif raw.startswith(' '):
            lines.append(raw[1:])
    ofl = '\n'.join(lines).strip() + '\n'
    (LIC / 'OFL-1.1.txt').write_text(ofl, encoding='utf8')
    gust = Path('/usr/share/texmf/doc/fonts/tex-gyre/GUST-FONT-LICENSE.txt').read_text(encoding='utf8')
    (LIC / 'GUST-FONT-LICENSE.txt').write_text(gust, encoding='utf8')
    (LIC / 'README.txt').write_text(
        'Fonts bundled with LOVELIT and the licences they are under\n'
        '==========================================================\n\n'
        'pagella.woff, pagella-italic.woff\n'
        '  TeX Gyre Pagella. Copyright 2006-2018 for TeX Gyre extensions by B. Jackowski, J.M. Nowacki et al.\n'
        '  GUST Font License (GUST-FONT-LICENSE.txt). Repackaged from OTF to WOFF without changes.\n\n'
        'chorus.woff\n'
        '  TeX Gyre Chorus. Copyright 2006, 2009 for TeX Gyre extensions by B. Jackowski and J.M. Nowacki.\n'
        '  GUST Font License. Repackaged without changes.\n\n'
        'adventor.woff\n'
        '  TeX Gyre Adventor. Copyright 2007-2018 for TeX Gyre extensions by B. Jackowski, J.M. Nowacki et al.\n'
        '  GUST Font License. Repackaged without changes.\n\n'
        'cursor.woff\n'
        '  TeX Gyre Cursor. Copyright 2006, 2009 for TeX Gyre extensions by B. Jackowski and J.M. Nowacki.\n'
        '  GUST Font License. Repackaged without changes.\n\n'
        'lora.woff, lora-italic.woff\n'
        '  Lora. Copyright 2011 The Lora Project Authors (https://github.com/cyrealtype/Lora-Cyrillic),\n'
        '  with Reserved Font Name "Lora". SIL Open Font License 1.1 (OFL-1.1.txt).\n'
        '  Repackaged from TTF to WOFF without changes.\n\n'
        'lovelit-sans.woff, lovelit-sans-italic.woff, lovelit-sans-bold.woff\n'
        '  Derived from Carlito. Copyright 2013 The Carlito Project Authors (https://github.com/googlefonts/carlito).\n'
        '  Carlito is based on Lato, Copyright (c) 2010-2013 by tyPoland Lukasz Dziedzic.\n'
        '  SIL Open Font License 1.1 (OFL-1.1.txt). Cut down to Latin letters, punctuation and the rupee sign\n'
        '  and renamed "Lovelit Sans", because the OFL does not let a modified version keep the reserved name.\n\n'
        'The Reserved Font Names "Lora" and "Carlito" are not used for any modified file in this project.\n',
        encoding='utf8',
    )


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    LIC.mkdir(parents=True, exist_ok=True)
    for dest, src in REPACK:
        repack(dest, src)
    for dest, src, style in SANS:
        cut_and_rename(dest, src, style)
    licences()
    total = 0
    for p in sorted(OUT.glob('*.woff')):
        size = p.stat().st_size
        total += size
        print(f'{p.name:28} {size // 1024:4} KB')
    print(f'{"total":28} {total // 1024:4} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
