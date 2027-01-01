import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = Path(__file__).resolve().parent

def load_font(size: int, mono: bool = False):
    candidates = (
        [
            r"C:\Windows\Fonts\consola.ttf",
            r"C:\Windows\Fonts\cour.ttf",
        ]
        if mono
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\arial.ttf",
        ]
    )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

FIXTURES = [
    {
        "id": "clean-prose",
        "filename": "clean-prose.png",
        "title": "Clean prose note",
        "mode": "text",
        "mono": False,
        "input_kind": "synthetic-ground-truth",
        "description": "Short plain-English paragraph testing whether formatTextMode preserves clean prose verbatim.",
        "image_lines": [
            "Browser OCR keeps user image bytes local.",
            "Recognition runs inside a client worker.",
            "No document upload happens by default.",
        ],
        "target_text": "Browser OCR keeps user image bytes local.\nRecognition runs inside a client worker.\nNo document upload happens by default.",
        "cleanup_input_text": "Browser OCR keeps user image bytes local.\nRecognition runs inside a client worker.\nNo document upload happens by default.",
    },
    {
        "id": "mcq-options",
        "filename": "mcq-options.png",
        "title": "Multiple-choice prompt (O-prefix)",
        "mode": "text",
        "mono": False,
        "input_kind": "synthetic-ground-truth",
        "description": "Question with 'O ' radio-bullet prefixes matching formatTextMode's optionPattern heuristic.",
        "image_lines": [
            "Which stage runs remotely when no token is set?",
            "O None of the recognition stages",
            "O Hugging Face code cleanup",
            "O Server-side image upload",
        ],
        "target_text": "Which stage runs remotely when no token is set?\nA. None of the recognition stages\nB. Hugging Face code cleanup\nC. Server-side image upload",
        "cleanup_input_text": "Which stage runs remotely when no token is set?\nO None of the recognition stages\nO Hugging Face code cleanup\nO Server-side image upload",
    },
    {
        "id": "code-clean",
        "filename": "code-clean.png",
        "title": "Clean Python snippet (uppercase letters)",
        "mode": "code",
        "mono": True,
        "input_kind": "synthetic-ground-truth",
        "description": "Clean code containing uppercase C, D, L, J, S, B, Z, I to expose aggressive character replacements in cleanOCRText.",
        "image_lines": [
            "def CalcSum(DataList):",
            "    Base = 0",
            "    for Item in DataList:",
            "        Base += Item",
            "    return Base",
        ],
        "target_text": "def CalcSum(DataList):\n    Base = 0\n    for Item in DataList:\n        Base += Item\n    return Base",
        "cleanup_input_text": "def CalcSum(DataList):\n    Base = 0\n    for Item in DataList:\n        Base += Item\n    return Base",
    },
    {
        "id": "code-noisy",
        "filename": "code-noisy.png",
        "title": "Synthetic noisy OCR code transcript",
        "mode": "code",
        "mono": True,
        "input_kind": "synthetic-noisy-transcript",
        "description": "Authored noisy transcript (not real Tesseract output) with @, ©, tota1, and tight operators to test cleanup fixes.",
        "image_lines": [
            "tota1 = @",
            "if tota1==©:",
            "    return \"OK\"",
        ],
        "target_text": "total = 0\nif total == 0:\n    return \"OK\"",
        "cleanup_input_text": "tota1 = @\nif tota1==©:\n    return \"OK\"",
    },
]

def render_fixture(spec: dict) -> dict:
    width, height = 840, 260
    bg = (255, 255, 255)
    fg = (15, 23, 42)
    muted = (113, 113, 122)
    border = (228, 228, 231)

    img = Image.new("RGB", (width, height), bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle([1, 1, width - 2, height - 2], outline=border, width=2)

    badge_font = load_font(16, mono=True)
    text_font = load_font(28, mono=spec["mono"])

    draw.text((28, 20), f"SYNTHETIC FIXTURE · {spec['id']} · mode={spec['mode']}", fill=muted, font=badge_font)
    draw.line([(28, 50), (width - 28, 50)], fill=border, width=1)

    y = 74
    line_step = 36
    for line in spec["image_lines"]:
        draw.text((34, y), line, fill=fg, font=text_font)
        y += line_step

    out_path = OUT_DIR / spec["filename"]
    img.save(out_path, format="PNG", optimize=True)
    raw = out_path.read_bytes()

    return {
        "id": spec["id"],
        "filename": spec["filename"],
        "title": spec["title"],
        "mode": spec["mode"],
        "input_kind": spec["input_kind"],
        "description": spec["description"],
        "target_text": spec["target_text"],
        "cleanup_input_text": spec["cleanup_input_text"],
        "width": width,
        "height": height,
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }

def main():
    manifest = {
        "generator": "exhibit/fixtures/generate_fixtures.py",
        "authored_synthetic": True,
        "private_images": False,
        "note": "Small authored synthetic fixture set for demonstrating extraction vs cleanup separately; do not claim generalization.",
        "fixtures": [render_fixture(spec) for spec in FIXTURES],
    }
    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(manifest['fixtures'])} fixtures and {manifest_path}")

if __name__ == "__main__":
    main()
