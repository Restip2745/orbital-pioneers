"""Subset the UI fonts into src/ui/fonts/*.woff2 (all SIL OFL 1.1).

Usage: pip install fonttools brotli; python3 scripts/fonts.py <dir with the source .ttf files>
Sources (github.com/google/fonts, ofl/): notoseriftc, barlowsemicondensed, marcellus.

The Chinese title face keeps the 5,401 common characters of Big5 level 1 plus every other
character used in src/, so new copy rarely needs a rebuild; a missing one falls back to the
system's serif.
"""
import pathlib, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

src = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'src/ui/fonts'

big5 = set()
for hi in range(0xA4, 0xC7):
    for lo in [*range(0x40, 0x7F), *range(0xA1, 0xFF)]:
        if (hi, lo) > (0xC6, 0x7E):
            break
        try:
            big5.add(bytes([hi, lo]).decode('big5'))
        except UnicodeDecodeError:
            pass
used = {c for f in (root / 'src').rglob('*.ts') for c in f.read_text('utf8')}
cjk = {c for c in big5 | used if '\u3000' <= c <= '\u9fff' or '\uff00' <= c <= '\uffef'}
latin = {chr(c) for c in [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x2010, 0x2027), 0x2032, 0x2033, 0x20AC, 0x2212, 0x2248, 0x2264, 0x2265, 0x394, *range(0x2080, 0x208A)]}


def rename(font, family):
    """Marcellus reserves its name (OFL), so a modified copy has to carry another one."""
    for r in font['name'].names:
        if r.nameID in (1, 3, 4, 6, 16):
            r.string = family.replace(' ', '') if r.nameID == 6 else family
    return font


def make(font, name, chars):
    o = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'tnum', 'lnum', 'mark', 'locl'], hinting=False)
    s = subset.Subsetter(o)
    s.populate(text=''.join(chars))
    s.subset(font)
    font.flavor = 'woff2'
    font.save(out / name)
    print(name, (out / name).stat().st_size // 1024, 'KB', len(font.getBestCmap()), 'chars')


out.mkdir(exist_ok=True)
make(instantiateVariableFont(TTFont(src / 'serif.ttf'), {'wght': 700}), 'noto-serif-tc-700.woff2', cjk)
for n, w in [('Light', 300), ('Regular', 400), ('Medium', 500), ('SemiBold', 600)]:
    make(TTFont(src / f'BarlowSemiCondensed-{n}.ttf'), f'barlow-semi-condensed-{w}.woff2', latin)
make(rename(TTFont(src / 'Marcellus-Regular.ttf'), 'Dawn Display'), 'dawn-display-400.woff2', latin)
