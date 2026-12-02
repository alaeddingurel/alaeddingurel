"""Render a 28x28 "Turkish alphabet MNIST" from the fonts installed on this machine.

The 29 uppercase letters of the Turkish alphabet are drawn in every usable font,
with random rotation / shift / stroke-width jitter, normalised the way MNIST is
(glyph fitted into a 20x20 box, centred on a 28x28 canvas).

Six classes differ from another class only by a diacritic, which makes this a
much harder test of what a weight-space model can "see" than MNIST digits:

    C/Ç   G/Ğ   I/İ   O/Ö   S/Ş   U/Ü

Usage:
    python make_dataset.py --per-class 150 --out data/turkish_letters.pt
    python make_dataset.py --font-dir /path/to/fonts   # e.g. on macOS / Windows
"""
from __future__ import annotations

import argparse
import glob
import os
import random

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TURKISH_ALPHABET = list("ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ")
DIACRITIC_PAIRS = [("C", "Ç"), ("G", "Ğ"), ("I", "İ"), ("O", "Ö"), ("S", "Ş"), ("U", "Ü")]

DEFAULT_FONT_DIRS = [
    "/usr/share/fonts",            # Linux
    "/usr/local/share/fonts",
    os.path.expanduser("~/.fonts"),
    os.path.expanduser("~/.local/share/fonts"),
    "/System/Library/Fonts",       # macOS
    "/Library/Fonts",
    os.path.expanduser("~/Library/Fonts"),
    "C:/Windows/Fonts",            # Windows
]
# Styles that make the task needlessly odd (hairline weights, symbol / bitmap fonts).
SKIP_WORDS = ("thin", "hairline", "extralight", "unifont", "symbol", "emoji", "dingbat", "wingding")


def _render_raw(font: ImageFont.FreeTypeFont, ch: str, size: int = 96) -> np.ndarray:
    img = Image.new("L", (size * 2, size * 2), 0)
    ImageDraw.Draw(img).text((size // 2, size // 4), ch, font=font, fill=255)
    return np.asarray(img)


def font_supports_turkish(path: str) -> bool:
    """A font is usable if every letter renders and each diacritic letter
    renders differently from its base letter (i.e. no missing-glyph boxes)."""
    try:
        font = ImageFont.truetype(path, 64)
    except Exception:
        return False
    try:
        notdef = _render_raw(font, "\uffff")
        for ch in TURKISH_ALPHABET:
            g = _render_raw(font, ch)
            if g.max() == 0 or np.array_equal(g, notdef):
                return False
        for base, dia in DIACRITIC_PAIRS:
            if np.array_equal(_render_raw(font, base), _render_raw(font, dia)):
                return False
    except Exception:
        return False
    return True


def discover_fonts(font_dirs: list[str]) -> list[str]:
    paths = []
    for d in font_dirs:
        for ext in ("ttf", "otf", "TTF", "OTF"):
            paths += glob.glob(os.path.join(d, "**", f"*.{ext}"), recursive=True)
    paths = sorted(set(paths))
    paths = [p for p in paths if not any(w in os.path.basename(p).lower() for w in SKIP_WORDS)]
    return [p for p in paths if font_supports_turkish(p)]


def render_letter(font_path: str, ch: str, rng: random.Random, augment: bool = True) -> np.ndarray:
    """Draw one letter and normalise it MNIST-style to a 28x28 float image in [0, 1]."""
    font = ImageFont.truetype(font_path, 72)
    img = Image.new("L", (160, 160), 0)
    stroke = rng.choice([0, 0, 0, 1, 2]) if augment else 0
    ImageDraw.Draw(img).text((40, 20), ch, font=font, fill=255, stroke_width=stroke, stroke_fill=255)
    if augment:
        img = img.rotate(rng.uniform(-10, 10), resample=Image.BILINEAR)
        # mild shear, like handwriting slant
        shear = rng.uniform(-0.15, 0.15)
        img = img.transform(img.size, Image.AFFINE, (1, shear, -shear * 80, 0, 1, 0), resample=Image.BILINEAR)

    bbox = img.getbbox()
    img = img.crop(bbox)
    w, h = img.size
    scale = 20.0 / max(w, h)
    img = img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)

    canvas = Image.new("L", (28, 28), 0)
    dx = (28 - img.size[0]) // 2 + (rng.randint(-1, 1) if augment else 0)
    dy = (28 - img.size[1]) // 2 + (rng.randint(-1, 1) if augment else 0)
    canvas.paste(img, (dx, dy))
    if augment and rng.random() < 0.3:
        canvas = canvas.filter(ImageFilter.GaussianBlur(0.5))
    return np.asarray(canvas, dtype=np.float32) / 255.0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--per-class", type=int, default=150, help="images per letter")
    ap.add_argument("--font-dir", action="append", help="font directory (repeatable); defaults to OS font dirs")
    ap.add_argument("--out", default="data/turkish_letters.pt")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--preview", default="data/preview.png", help="write a grid of samples here ('' to skip)")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    fonts = discover_fonts(args.font_dir or DEFAULT_FONT_DIRS)
    if not fonts:
        raise SystemExit("No font with full Turkish coverage found; pass --font-dir.")
    print(f"Found {len(fonts)} fonts with full Turkish coverage:")
    for f in fonts:
        print("   ", os.path.basename(f))

    images, labels, font_ids = [], [], []
    for label, ch in enumerate(TURKISH_ALPHABET):
        for i in range(args.per_class):
            fi = i % len(fonts)  # cycle fonts so each class sees every font equally
            images.append(render_letter(fonts[fi], ch, rng))
            labels.append(label)
            font_ids.append(fi)

    data = {
        "images": torch.from_numpy(np.stack(images)),          # [N, 28, 28] in [0, 1]
        "labels": torch.tensor(labels),
        "font_ids": torch.tensor(font_ids),
        "fonts": [os.path.basename(f) for f in fonts],
        "classes": TURKISH_ALPHABET,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    torch.save(data, args.out)
    print(f"Saved {len(labels)} images ({len(TURKISH_ALPHABET)} classes) to {args.out}")

    if args.preview:
        # one row per letter, 12 samples each
        rows = []
        imgs = data["images"].numpy()
        for c in range(len(TURKISH_ALPHABET)):
            idx = np.where(data["labels"].numpy() == c)[0][:12]
            rows.append(np.concatenate(list(imgs[idx]), axis=1))
        grid = (np.concatenate(rows, axis=0) * 255).astype(np.uint8)
        Image.fromarray(grid).resize((grid.shape[1] * 2, grid.shape[0] * 2), Image.NEAREST).save(args.preview)
        print(f"Preview grid written to {args.preview}")


if __name__ == "__main__":
    main()
