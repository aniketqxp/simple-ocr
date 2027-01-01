from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import hashlib, json

OUT = Path(__file__).resolve().parent
FONT = Path('C:/Windows/Fonts')
def font(name, size): return ImageFont.truetype(str(FONT / name), size)
def draw_lines(draw, xy, lines, f, fill, step):
    x, y = xy
    for line in lines:
        draw.text((x, y), line, font=f, fill=fill)
        y += step

def make(name, size, bg, description, blocks, decorate=None):
    im = Image.new('RGB', size, bg)
    d = ImageDraw.Draw(im)
    if decorate: decorate(d)
    texts = []
    for x, y, lines, face, size_px, color, step in blocks:
        draw_lines(d, (x, y), lines, font(face, size_px), color, step)
        texts.append('\n'.join(lines))
    path = OUT / name
    im.save(path, format='PNG', optimize=False)
    return {'file': name, 'description': description, 'mode': im.mode,
            'width': im.width, 'height': im.height,
            'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'ground_truth_text': '\n\n'.join(texts),
            'text_blocks': texts}

items = []
items.append(make('01_prose.png', (1120, 650), '#f5f3ee',
    'Authored article excerpt with a serif headline, date, punctuation, and wrapped prose.', [
    (92, 72, ['The quiet work of mapping a city'], 'georgiab.ttf', 39, '#20282b', 48),
    (94, 133, ['FIELD NOTES  /  18 APRIL 2026'], 'arialbd.ttf', 17, '#677576', 24),
    (94, 206, [
        'At dawn, the survey team followed the river east, recording',
        'the paths people actually used rather than the roads on the map.',
        'A baker pointed out a shortcut behind the old library; a cyclist',
        'marked a crossing that disappears whenever the water rises.',
        '',
        'By noon, their notebooks held 27 observations and one question:',
        'Who gets left out when a map shows only the official route?',
        'The answer, they agreed, starts with listening carefully.'
    ], 'georgia.ttf', 24, '#303b3d', 39)
], lambda d: d.line((94, 178, 1024, 178), fill='#b9c3bd', width=2)))
items.append(make('02_code.png', (1120, 620), '#202630',
    'Authored Python code in a dark editor, preserving indentation and punctuation.', [
    (70, 42, ['route_summary.py'], 'consola.ttf', 19, '#b7c5d3', 25),
    (76, 108, [
        'def summarize_routes(routes):',
        '    totals = {}',
        '    for name, minutes in routes:',
        '        if minutes <= 0:',
        '            raise ValueError("minutes must be positive")',
        '        totals[name] = totals.get(name, 0) + minutes',
        '    return sorted(totals.items(), key=lambda item: item[1])',
        '',
        'sample = [("north", 12), ("east", 8), ("north", 5)]',
        'print(summarize_routes(sample))  # [("east", 8), ("north", 17)]'
    ], 'consola.ttf', 23, '#d9e4ef', 39)
], lambda d: d.line((0, 88, 1120, 88), fill='#465260', width=2)))
items.append(make('03_mcq.png', (1080, 640), '#ffffff',
    'Authored multiple-choice question with numbered prompt and lettered options.', [
    (76, 60, ['PRACTICE QUESTION  04'], 'arialbd.ttf', 19, '#526a8d', 26),
    (76, 116, ['A tank contains 36 liters of water. A pump removes',
               '4 liters each minute. How much water remains after',
               '5 minutes?'], 'arial.ttf', 27, '#222a35', 37),
    (96, 285, ['A.  11 liters', 'B.  16 liters', 'C.  20 liters', 'D.  31 liters'],
     'arial.ttf', 27, '#293440', 59),
    (76, 562, ['Choose one answer.'], 'ariali.ttf', 18, '#687481', 24)
], lambda d: d.rounded_rectangle((48, 35, 1032, 608), radius=14, outline='#d7dee7', width=2)))
items.append(make('04_mixed_small.png', (1150, 620), '#f4f5f4',
    'Authored dashboard fragment with small low-contrast labels, aligned numeric columns, and a footnote.', [
    (65, 52, ['Neighborhood garden / weekly log'], 'arialbd.ttf', 30, '#303d3b', 38),
    (67, 104, ['WEEK ENDING  24 MAY 2026'], 'arial.ttf', 15, '#87928e', 20),
    (72, 182, ['PLOT', 'Herb beds', 'North terrace', 'Seedling bench', 'Rain barrel'], 'arial.ttf', 19, '#6b7773', 49),
    (445, 182, ['TASK', 'Watered', 'Weeded', 'Repotted', 'Inspected'], 'arial.ttf', 19, '#77817d', 49),
    (745, 182, ['HOURS', '1.25', '0.75', '2.00', '0.50'], 'consola.ttf', 19, '#78827f', 49),
    (920, 182, ['STATUS', 'Done', 'Done', 'Pending', 'Done'], 'arial.ttf', 19, '#78827f', 49),
    (70, 500, ['Note: Pending work moves to next week; totals exclude travel time.',
               'Contact: garden.team@example.org  |  Ref: G-026'], 'arial.ttf', 15, '#929c98', 26)
], lambda d: (d.line((65, 160, 1085, 160), fill='#d7ddda', width=1),
              d.line((65, 460, 1085, 460), fill='#d7ddda', width=1))))
manifest = {'schema_version': 1, 'authorship': 'All visible text was authored for this synthetic fixture set; images are generated, not screenshots.',
            'ground_truth_convention': 'Text blocks in drawing order; line breaks preserve rendered lines and indentation. Blank lines separate blocks.',
            'fixtures': items}
(OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(json.dumps(items, indent=2))
