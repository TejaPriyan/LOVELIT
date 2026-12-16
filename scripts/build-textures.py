#!/usr/bin/env python3
"""Draws the paper textures the studio offers as page backgrounds (public/textures/<id>.png).

Each texture is a 512 x 512 tile that repeats without a visible seam. It is mostly transparent: darker
fibres and flecks, lighter fibres and highlights, laid over whatever colour the person chose, so one tile
suits any tint. Everything is generated from fixed seeds, so running this again gives the same files.

    python3 scripts/build-textures.py

Needs numpy and Pillow. The texture ids and the tint each suits best are listed in shared/backgrounds.ts.
"""

from __future__ import annotations

import os
import sys

import numpy as np
from PIL import Image, ImageDraw

SIZE = 512
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "textures")


def noise(rng: np.random.Generator, sigma: float) -> np.ndarray:
    """Smooth noise that tiles, scaled to roughly -1..1. A larger sigma gives larger, softer blotches."""
    spectrum = np.fft.fft2(rng.standard_normal((SIZE, SIZE)))
    ky = np.fft.fftfreq(SIZE)[:, None]
    kx = np.fft.fftfreq(SIZE)[None, :]
    blur = np.exp(-2.0 * (np.pi * sigma) ** 2 * (kx * kx + ky * ky))
    out = np.real(np.fft.ifft2(spectrum * blur))
    out -= out.mean()
    out /= out.std() + 1e-9
    return np.clip(out / 2.6, -1.0, 1.0)


def wrapped_lines(draw: ImageDraw.ImageDraw, points: list[tuple[float, float]], fill: int, width: int) -> None:
    """Draws a polyline and its copies one tile away, so a fibre that leaves one edge comes back on the other."""
    for dx in (-SIZE, 0, SIZE):
        for dy in (-SIZE, 0, SIZE):
            draw.line([(x + dx, y + dy) for x, y in points], fill=fill, width=width, joint="curve")


def fibres(rng: np.random.Generator, count: int, length: tuple[float, float], bend: float = 0.5, width: int = 1) -> np.ndarray:
    """Short curved strokes at every angle, as intensities 0..1."""
    img = Image.new("L", (SIZE, SIZE), 0)
    draw = ImageDraw.Draw(img)
    for _ in range(count):
        x, y = rng.uniform(0, SIZE, 2)
        angle = rng.uniform(0, np.pi * 2)
        total = rng.uniform(*length)
        steps = 4
        pts = [(x, y)]
        for _s in range(steps):
            angle += rng.normal(0, bend / steps)
            x += np.cos(angle) * total / steps
            y += np.sin(angle) * total / steps
            pts.append((x, y))
        wrapped_lines(draw, pts, int(rng.uniform(90, 255)), width)
    return np.asarray(img, dtype=np.float64) / 255.0


def specks(rng: np.random.Generator, count: int, radius: tuple[float, float]) -> np.ndarray:
    """Small round flecks, as intensities 0..1."""
    img = Image.new("L", (SIZE, SIZE), 0)
    draw = ImageDraw.Draw(img)
    for _ in range(count):
        x, y = rng.uniform(0, SIZE, 2)
        r = rng.uniform(*radius)
        shade = int(rng.uniform(110, 255))
        for dx in (-SIZE, 0, SIZE):
            for dy in (-SIZE, 0, SIZE):
                draw.ellipse([x - r + dx, y - r + dy, x + r + dx, y + r + dy], fill=shade)
    return np.asarray(img, dtype=np.float64) / 255.0


def soften(field: np.ndarray, sigma: float) -> np.ndarray:
    spectrum = np.fft.fft2(field)
    ky = np.fft.fftfreq(SIZE)[:, None]
    kx = np.fft.fftfreq(SIZE)[None, :]
    return np.real(np.fft.ifft2(spectrum * np.exp(-2.0 * (np.pi * sigma) ** 2 * (kx * kx + ky * ky))))


def weave(rng: np.random.Generator) -> np.ndarray:
    """A plain weave: threads that cross over and under, each a little uneven."""
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float64)
    along_x = noise(rng, 5.0)[0:1, :] * np.ones((SIZE, 1))
    along_y = noise(rng, 5.0)[:, 0:1] * np.ones((1, SIZE))
    horizontal = np.sin(2 * np.pi * y / 4.0) * (0.6 + 0.4 * along_x)
    vertical = np.sin(2 * np.pi * x / 4.0) * (0.6 + 0.4 * along_y)
    over = ((np.floor(x / 4.0) + np.floor(y / 4.0)) % 2).astype(np.float64)
    return horizontal * over + vertical * (1.0 - over)


def compose(field: np.ndarray, dark: tuple[int, int, int], dark_alpha: int, light_alpha: int) -> Image.Image:
    """Turns a signed field into a tile: negative values become dark marks, positive ones light marks."""
    field = np.clip(field, -1.0, 1.0)
    negative = np.clip(-field, 0.0, 1.0)
    positive = np.clip(field, 0.0, 1.0)
    alpha = np.where(field < 0, negative * dark_alpha, positive * light_alpha)
    # few distinct levels compress far better than the full range, and the eye cannot tell
    alpha = (np.round(alpha / 5.0) * 5.0).clip(0, 255).astype(np.uint8)
    rgb = np.empty((SIZE, SIZE, 3), dtype=np.uint8)
    rgb[...] = np.where((field < 0)[..., None], np.array(dark, dtype=np.uint8), np.array([255, 255, 255], dtype=np.uint8))
    return Image.fromarray(np.dstack([rgb, alpha]), "RGBA")


def paper_grain(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    f = 0.5 * noise(r, 0.7) + 0.3 * noise(r, 2.4) + 0.16 * noise(r, 22.0) + 0.3 * (fibres(r, 240, (8, 22)) - 0.35)
    return compose(f, (84, 60, 48), 78, 90)


def linen(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    f = 0.55 * weave(r) + 0.28 * noise(r, 1.0) + 0.3 * noise(r, 14.0)
    return compose(f, (80, 58, 44), 120, 110)


def watercolor(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    wash = np.tanh(1.3 * noise(r, 18.0) * 2.0)
    f = 0.55 * wash + 0.3 * noise(r, 60.0) + 0.22 * noise(r, 0.8)
    return compose(f, (130, 78, 98), 62, 110)


def kraft(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    long_fibres = fibres(r, 1500, (10, 40), bend=0.9)
    f = 0.55 * (long_fibres - 0.3) + 0.3 * noise(r, 0.8) + 0.2 * noise(r, 12.0)
    return compose(f, (84, 56, 34), 135, 105)


def cotton(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    f = 0.9 * fibres(r, 1100, (8, 30), bend=1.1) * 0.8 + 0.22 * noise(r, 0.8) + 0.2 * noise(r, 18.0)
    return compose(f, (110, 90, 80), 60, 150)


def handmade(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    flecks = specks(r, 70, (0.5, 1.6))
    f = 0.5 * (fibres(r, 900, (8, 30), bend=1.0) - 0.3) + 0.14 * noise(r, 28.0) + 0.26 * noise(r, 0.9) - 0.9 * flecks
    return compose(f, (84, 62, 46), 105, 95)


def old_letter(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    foxing = soften(specks(r, 26, (1.2, 4.2)), 1.2) * 2.2
    stain = noise(r, 34.0)
    f = -0.22 * np.abs(stain) - 0.06 + 0.22 * stain + 0.22 * noise(r, 1.0) - 0.8 * foxing + 0.18 * (fibres(r, 240, (10, 28)) - 0.3)
    return compose(f, (110, 70, 36), 100, 70)


def night_grain(seed: int) -> Image.Image:
    r = np.random.default_rng(seed)
    dust = specks(r, 320, (0.4, 1.3))
    f = 0.16 * (noise(r, 0.8) + 1.0) + 0.14 * np.clip(noise(r, 24.0), 0, 1) + 0.9 * dust
    return compose(f, (0, 0, 0), 0, 170)


MAKERS = {
    "paper-grain": (paper_grain, 11),
    "linen": (linen, 23),
    "watercolor": (watercolor, 37),
    "kraft": (kraft, 41),
    "cotton": (cotton, 53),
    "handmade": (handmade, 67),
    "old-letter": (old_letter, 71),
    "night-grain": (night_grain, 89),
}


def main() -> int:
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for texture_id, (make, seed) in MAKERS.items():
        path = os.path.join(OUT, f"{texture_id}.png")
        make(seed).save(path, optimize=True)
        size = os.path.getsize(path)
        total += size
        print(f"  {texture_id:<12} {size / 1024:6.0f} kB")
    print(f"{len(MAKERS)} textures, {total / 1024:.0f} kB in all")
    return 0


if __name__ == "__main__":
    sys.exit(main())
