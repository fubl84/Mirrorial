#!/usr/bin/env python3
"""Makes the two fonts for the messages on the mirror: Caveat for the handwriting, and five signs of Noto Emoji. Both are free (SIL
Open Font License 1.1). Only what is needed stays in them: one weight, and the letters of Latin.

The results are in the repository, so nobody has to run this. It is for another letter or a newer version of a font:
  python3 -m venv /tmp/fonts && /tmp/fonts/bin/pip install fonttools brotli && /tmp/fonts/bin/python scripts/make_note_fonts.py
"""

import io
import urllib.request
from pathlib import Path

from fontTools.subset import Options, Subsetter, parse_unicodes
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FROM = "https://raw.githubusercontent.com/google/fonts/main/ofl"
LETTERS = (
    "0020-007E,00A0-017F,0218-021B,0300-0304,0306-030C,0327-0328,1E9E,2010-2015,2018-201E,2020-2022,2026,2030,2039-203A,20AC,2122,2212"
)
STAR, CUP, SUN, SMILE, HEART = 0x2605, 0x2615, 0x2600, 0x263A, 0x2665


def draw_as(font, missing, instead):
    """The font has no `missing`, so the character `instead` is drawn for it."""
    for table in font["cmap"].tables:
        if table.isUnicode() and instead in getattr(table, "cmap", {}):
            table.cmap.setdefault(missing, table.cmap[instead])


def fill(font, character):
    """Leaves only the outer line of a sign, so that all of it has the colour."""
    glyph = font["glyf"][font.getBestCmap()[character]]
    end = glyph.endPtsOfContours[0] + 1
    glyph.endPtsOfContours = glyph.endPtsOfContours[:1]
    glyph.coordinates, glyph.flags, glyph.numberOfContours = GlyphCoordinates(glyph.coordinates[:end]), glyph.flags[:end], 1


def make(name, page, folder, file, weight, characters, change):
    def fetch(path):
        with urllib.request.urlopen(f"{FROM}/{folder}/{path}") as answer:
            return answer.read()

    font = instantiateVariableFont(TTFont(io.BytesIO(fetch(f"{file}%5Bwght%5D.ttf"))), {"wght": weight})
    change(font)
    options = Options(layout_features=["*"], hinting=False)
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=characters)
    subsetter.subset(font)
    font.save(ROOT / "display_app" / "fonts" / f"{name}.ttf")
    font.flavor = "woff2"
    font.save(ROOT / "remote_ui" / "src" / "ui" / "fonts" / f"{page}.woff2")
    licence = fetch("OFL.txt")
    (ROOT / "display_app" / "fonts" / f"OFL-{name}.txt").write_bytes(licence)
    (ROOT / "remote_ui" / "src" / "ui" / "fonts" / f"{page}-LICENSE.txt").write_bytes(licence)


def change_signs(font):
    draw_as(font, STAR, 0x2B50)
    fill(font, STAR)


make("Handwriting", "handwriting", "caveat", "Caveat", 620, parse_unicodes(LETTERS), lambda font: draw_as(font, 0x1E9E, 0xDF))
make("NoteSigns", "note-signs", "notoemoji", "NotoEmoji", 700, [STAR, CUP, SUN, SMILE, HEART], change_signs)
