#!/usr/bin/env python3
"""Chroma-key magenta #FF00FF (and near-magenta) to transparency."""
import sys
from pathlib import Path
from PIL import Image


def key_magenta(src, dst=None, thresh=48):
    im = Image.open(src).convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r > 200 and b > 200 and g < 80:
                px[x, y] = (r, g, b, 0)
            elif r > 180 and b > 180 and g < 110 and abs(r - b) < 40:
                dist = min(r, b) - g
                fade = max(0, min(255, int(255 * (1 - dist / 140))))
                px[x, y] = (r, g, b, min(a, fade) if dist > 40 else 0)
    if dst is None:
        dst = src
    im.save(dst)
    print(f"keyed {src} -> {dst} {im.size}")


if __name__ == "__main__":
    key_magenta(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
