#!/usr/bin/env python3
"""Draw the Garage Three stencil icon as PNGs. No third-party imaging libs."""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public"


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path: Path, size: int, inset: float = 1) -> None:
    scale = size / 64 * inset
    offset = (1 - inset) / 2 * size
    bg = (20, 19, 17, 255)
    amber = (255, 193, 7, 255)
    pixels = [bg] * (size * size)

    def fill(x: float, y: float, w: float, h: float) -> None:
        x0 = int(round(offset + x * scale))
        y0 = int(round(offset + y * scale))
        x1 = int(round(offset + (x + w) * scale))
        y1 = int(round(offset + (y + h) * scale))
        for yy in range(max(0, y0), min(size, y1)):
            row = yy * size
            for xx in range(max(0, x0), min(size, x1)):
                pixels[row + xx] = amber

    # Stencil "3" — three bars tied by a right spine.
    fill(14, 12, 36, 8)
    fill(26, 28, 24, 8)
    fill(14, 44, 36, 8)
    fill(40, 12, 10, 40)

    raw = bytearray()
    for y in range(size):
        raw.append(0)
        row = y * size
        for x in range(size):
            raw.extend(pixels[row + x])

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    write_png(ROOT / "icon-512.png", 512)
    write_png(ROOT / "icon-maskable-512.png", 512, inset=0.82)
    write_png(ROOT / "icon-192.png", 192)
    write_png(ROOT / "apple-touch-icon.png", 180)


if __name__ == "__main__":
    main()
