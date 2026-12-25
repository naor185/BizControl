"""The marketing site's pictures: the screens tests/sandbox/site-shots.spec.ts took (test-results/site-shots/*.png, made-up
data only) → web/public/site/*.webp, plus the picture a shared link shows (og.png, 1200×630).

From web/:   python scripts/site-shots-webp.py
"""
from pathlib import Path

from PIL import Image

WEB = Path(__file__).resolve().parent.parent
SRC = WEB / "test-results" / "site-shots"
OUT = WEB / "public" / "site"
GROUND = (247, 249, 248)          # the site's ground (--background, today's choice)
FRAME = (15, 21, 19)              # the device frame (site.css --s-frame)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    shots = sorted(SRC.glob("*.png"))
    if not shots:
        raise SystemExit(f"no pictures in {SRC} — run the site-shots spec first")
    for png in shots:
        im = Image.open(png).convert("RGB")
        dest = OUT / f"{png.stem}.webp"
        im.save(dest, "WEBP", quality=82, method=6)
        print(f"{dest.name}: {im.size[0]}×{im.size[1]}, {dest.stat().st_size // 1024} KB")

    # og.png — the calendar in a dark frame on the site's ground, the logo in the corner
    cal = Image.open(SRC / "calendar-desktop.png").convert("RGB")
    og = Image.new("RGB", (1200, 630), GROUND)
    w = 1000
    shot = cal.resize((w, round(cal.size[1] * w / cal.size[0])), Image.LANCZOS)
    frame = Image.new("RGB", (w + 24, shot.size[1] + 24), FRAME)
    frame.paste(shot, (12, 12))
    og.paste(frame, ((1200 - frame.size[0]) // 2, 120))
    logo = Image.open(WEB / "public" / "logo.png").convert("RGBA")
    logo.thumbnail((110, 98), Image.LANCZOS)
    og.paste(logo, (1200 - logo.size[0] - 40, 12), logo)
    og.save(OUT / "og.png", "PNG", optimize=True)
    print(f"og.png: 1200×630, {(OUT / 'og.png').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
