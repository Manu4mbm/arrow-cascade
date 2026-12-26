"""Generate crisp supersampled Arrow Cascade icons & splash assets for Android & iOS."""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
NAVY = (31, 45, 61, 255)
TEAL = (60, 195, 190, 255)
CORAL = (242, 140, 87, 255)
PAPER = (244, 240, 232, 255)
WHITE = (255, 255, 255, 255)


def draw_mark(draw: ImageDraw.ImageDraw, size: int, scale: float = 1.0, offset=(0.0, 0.0)):
    ox, oy = offset
    cx, cy = size / 2 + ox, size / 2 + oy
    u = (size / 128.0) * scale

    def pt(x: float, y: float):
        return (cx + (x - 64.0) * u, cy + (y - 64.0) * u)

    def stroke_arc_path(pts, width, color):
        w = max(1, int(round(width * u)))
        r = w / 2.0
        for i in range(len(pts) - 1):
            x0, y0 = pt(*pts[i])
            x1, y1 = pt(*pts[i + 1])
            draw.line([(x0, y0), (x1, y1)], fill=color, width=w)
        for p in pts:
            px, py = pt(*p)
            draw.ellipse((px - r, py - r, px + r, py + r), fill=color)

    # Teal bent ribbon (left -> up -> right)
    teal_pts = [(28, 86), (28, 49), (30, 42), (35, 38), (42, 37), (78, 37)]
    stroke_arc_path(teal_pts, 14.5, TEAL)
    teal_head = [pt(106, 37), pt(74, 18), pt(82, 37), pt(74, 56)]
    draw.polygon(teal_head, fill=TEAL)

    # Coral bent ribbon (bottom-left -> right -> up)
    coral_pts = [(46, 92), (82, 92), (89, 90), (93, 85), (94, 78), (94, 71)]
    stroke_arc_path(coral_pts, 13.5, CORAL)
    coral_head = [pt(94, 48), pt(77, 75), pt(94, 68), pt(111, 75)]
    draw.polygon(coral_head, fill=CORAL)


def render_icon(size: int, round_mask: bool = False, foreground_only: bool = False) -> Image.Image:
    ss = 4
    big = size * ss
    if foreground_only:
        img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        draw_mark(draw, big, scale=0.64)
    else:
        img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        if round_mask:
            draw.ellipse((0, 0, big - 1, big - 1), fill=NAVY)
        else:
            radius = int(big * 0.22)
            draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=radius, fill=NAVY)
        draw_mark(draw, big, scale=0.92)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def render_splash(width: int, height: int) -> Image.Image:
    img = Image.new('RGBA', (width, height), PAPER)
    draw = ImageDraw.Draw(img)
    badge = int(min(width, height) * 0.28)
    bx0 = (width - badge) // 2
    by0 = (height - badge) // 2
    icon = render_icon(badge)
    img.alpha_composite(icon, (bx0, by0))
    return img.convert('RGB')


def main():
    store_dir = ROOT / 'store-assets'
    store_dir.mkdir(parents=True, exist_ok=True)
    # 1024x1024 Store icons (square opaque for App Store & rounded preview)
    app_store = Image.new('RGB', (1024, 1024), NAVY[:3])
    d = ImageDraw.Draw(app_store)
    draw_mark(d, 1024, scale=0.92)
    app_store.save(store_dir / 'app-store-icon-1024.png')

    play_icon = render_icon(512, round_mask=False)
    play_icon.save(store_dir / 'play-store-icon-512.png')

    # Android mipmaps if android/ exists
    res = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
    if res.exists():
        densities = {
            'mipmap-mdpi': 48,
            'mipmap-hdpi': 72,
            'mipmap-xhdpi': 96,
            'mipmap-xxhdpi': 144,
            'mipmap-xxxhdpi': 192,
        }
        fg_densities = {
            'mipmap-mdpi': 108,
            'mipmap-hdpi': 162,
            'mipmap-xhdpi': 216,
            'mipmap-xxhdpi': 324,
            'mipmap-xxxhdpi': 432,
        }
        for folder, px in densities.items():
            target = res / folder
            target.mkdir(parents=True, exist_ok=True)
            render_icon(px, round_mask=False).save(target / 'ic_launcher.png')
            render_icon(px, round_mask=True).save(target / 'ic_launcher_round.png')
            fg_px = fg_densities[folder]
            render_icon(fg_px, foreground_only=True).save(target / 'ic_launcher_foreground.png')

        # Splash screens (drawable + port/land variants)
        splashes = {
            'drawable': (1080, 1920),
            'drawable-port-mdpi': (320, 480),
            'drawable-port-hdpi': (480, 800),
            'drawable-port-xhdpi': (720, 1280),
            'drawable-port-xxhdpi': (960, 1600),
            'drawable-port-xxxhdpi': (1280, 1920),
            'drawable-land-mdpi': (480, 320),
            'drawable-land-hdpi': (800, 480),
            'drawable-land-xhdpi': (1280, 720),
            'drawable-land-xxhdpi': (1600, 960),
            'drawable-land-xxxhdpi': (1920, 1280),
        }
        for folder, (w, h) in splashes.items():
            target = res / folder
            target.mkdir(parents=True, exist_ok=True)
            render_splash(w, h).save(target / 'splash.png')

    print('Generated store assets and Android icons/splashes successfully.')


if __name__ == '__main__':
    main()
