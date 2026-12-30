#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
prepare_cute_assets.py — chuẩn bị bộ ảnh minh hoạ Chibi cho game.

Chạy:  python tools/prepare_cute_assets.py [--boys-only | --menu-only | --lumi-only]
Vào :  assets/cute/hero-{idle,cast,hit}.png và hero-boy-{idle,cast,hit}.png,
       pet-lumi.png, pet-lumi-down.png, boss-1..5.png, bg-1..5.png và bg-menu-cute.png (hoặc .webp)
Ra  :  assets/cute/clean/*.png        13 ảnh nhân vật nền trong suốt, cao tối đa 768 px
       assets/cute/clean/bg-N.jpg     5 ảnh nền 1600x900
       assets/cute/clean/bg-menu-cute.png  tranh bìa 1600x900
       assets/cute/clean/masks/*.png  mặt nạ mũ/khăn/áo của Học Trò (để Tủ Đồ đổi màu)
       js/cute-meta.js                kích thước + điểm neo (chân, đầu trượng...) cho game

Tách nền:
  * Ảnh đã có kênh alpha trong suốt sẵn  -> GIỮ NGUYÊN alpha (không đụng mảng trắng nào).
  * Ảnh nền trắng đặc                    -> BFS flood-fill CHỈ từ 4 cạnh ngoài, nên mảng trắng
                                            bên trong (mắt, áo, lông, giáp) không bị xoá; mềm biên 1 px.
Cần: Pillow, numpy (scipy không bắt buộc).
"""
import json
import os
import sys
import re
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'cute')
OUT = os.path.join(SRC, 'clean')
MASKS = os.path.join(OUT, 'masks')
META_JS = os.path.join(ROOT, 'js', 'cute-meta.js')
MAX_H = 768
BG_SIZE = (1600, 900)

# Toạ độ đo trên ảnh gốc 2048x2048 (tự co theo kích thước thật nếu ảnh khác cỡ).
#   foot = hoành độ giữa hai bàn chân (Lumi: tâm thân) · tip = tâm pha lê đầu trượng
HERO = {
    'hero-idle': {'foot': 1013, 'tip': (1646, 711)},
    'hero-cast': {'foot': 1000, 'tip': (1743, 513)},
    'hero-hit':  {'foot': 1013, 'tip': (1567, 704)},
}
BOSSES = {
    'boss-1': {'foot': 1064, 'core': (939, 1093)},
    'boss-2': {'foot': 1035, 'core': (1030, 1080)},
    'boss-3': {'foot': 1017, 'core': (1040, 1050)},
    'boss-4': {'foot': 1055, 'core': (1010, 1100)},
    'boss-5': {'foot': 1025, 'core': (1010, 1150)},
}
FACE = (1050, 760, 900)          # tâm x, tâm y, cạnh vùng chân dung (trên hero-idle gốc)

# Điểm neo đo trên bản xem trước 300×300.
BOY = {
    'cast': (141, (249, 108)),
    'hit': (156, (242, 114)),
    'idle': (147, (250, 115)),
}

# Vùng khăn quàng (đa giác) trên từng tư thế; chỉ lấy pixel màu kem bên trong.
SCARF = {
    'hero-idle': [(420, 1040), (520, 985), (700, 1005), (865, 990), (880, 925), (975, 915), (1100, 955), (1225, 925),
                  (1270, 1000), (1185, 1075), (1060, 1110), (940, 1095), (840, 1090), (640, 1135), (500, 1175), (430, 1140)],
    'hero-cast': [(285, 960), (380, 860), (530, 885), (700, 945), (835, 985), (875, 920), (1000, 915), (1150, 950),
                  (1235, 930), (1255, 1010), (1150, 1085), (1000, 1115), (880, 1085), (750, 1095), (560, 1035), (370, 1055), (285, 1000)],
    'hero-hit':  [(370, 1070), (480, 985), (640, 1025), (815, 1000), (865, 930), (980, 925), (1120, 955), (1230, 925),
                  (1280, 1000), (1190, 1080), (1045, 1115), (900, 1095), (780, 1100), (600, 1155), (440, 1180), (370, 1130)],
}
HAT_BOTTOM = 915                 # hàng phân chia: pixel xanh phía trên là mũ, phía dưới là áo choàng
SCARF_CUT = {'hero-hit': [(672, 1045, 92)]}                                  # tay áo trắng giơ lên: không phải khăn
ROBE_PATCH = {'hero-hit': [(815, 865, 105)], 'hero-cast': [(1440, 965, 90)]}   # cổ tay áo giơ cao: tính là áo
BOY_SCARF = {
    'cast': [(47, 144), (64, 131), (119, 136), (139, 149), (176, 142), (181, 155), (160, 171), (125, 165), (92, 155), (58, 157)],
    'hit': [(53, 169), (69, 153), (111, 150), (142, 143), (175, 140), (183, 157), (159, 176), (124, 174), (91, 171), (65, 181)],
    'idle': [(58, 157), (75, 145), (116, 143), (141, 149), (176, 140), (183, 155), (169, 168), (134, 172), (93, 158), (66, 169)],
}


def has_real_alpha(a):
    """True nếu ảnh vốn đã trong suốt quanh viền."""
    al = a[..., 3]
    border = np.concatenate([al[0], al[-1], al[:, 0], al[:, -1]])
    return (border < 16).mean() > 0.9


def bfs_remove_white(a, thr=238, spread=20, preserve_alpha=False):
    """BFS flood-fill nền trắng từ 4 cạnh ngoài; trả về alpha mới (mềm biên 1 px)."""
    h, w = a.shape[:2]
    rgb = a[..., :3].astype(np.int16)
    white = (rgb.min(axis=2) >= thr) & (rgb.max(axis=2) - rgb.min(axis=2) <= spread)
    if preserve_alpha:
        alpha = a[..., 3]
        white = (alpha < 7) | (white & (alpha < 48))
    passable = bytearray(white.reshape(-1).astype(np.uint8).tobytes())
    bg = bytearray(h * w)
    q = deque()

    def push(i):
        if passable[i] and not bg[i]:
            bg[i] = 1
            q.append(i)

    for x in range(w):
        push(x)
        push((h - 1) * w + x)
    for y in range(h):
        push(y * w)
        push(y * w + w - 1)
    while q:
        i = q.popleft()
        x = i % w
        if x > 0:
            push(i - 1)
        if x < w - 1:
            push(i + 1)
        if i >= w:
            push(i - w)
        if i < (h - 1) * w:
            push(i + w)
    fg = (np.frombuffer(bytes(bg), dtype=np.uint8).reshape(h, w) == 0).astype(np.uint8) * 255
    soft = np.array(Image.fromarray(fg, 'L').filter(ImageFilter.GaussianBlur(0.8)))
    return np.minimum(fg, soft)      # chỉ làm mềm phía trong biên, không loang viền trắng ra ngoài


def remove_watermark(al):
    """Xoá dấu sao nhỏ của công cụ tạo ảnh ở góc dưới-phải."""
    h, w = al.shape
    x0, y0 = int(w * .885), int(h * .885)
    corner = al[y0:, x0:]
    ys, xs = np.nonzero(corner > 6)
    if len(xs) == 0:
        return False
    # chỉ xoá khi vật thể nằm trọn trong góc (không dính vào nhân vật ở mép góc)
    if corner[0, :].max() > 40 or corner[:, 0].max() > 40:
        return False
    al[y0:, x0:] = 0
    return True


def load_clean(name):
    im = Image.open(os.path.join(SRC, name + '.png')).convert('RGBA')
    a = np.array(im)
    transparent = has_real_alpha(a)
    if name.startswith('hero-boy-'):
        a[..., 3] = np.minimum(a[..., 3], bfs_remove_white(a, preserve_alpha=transparent))
        how = 'BFS flood-fill, giữ alpha gốc' if transparent else 'BFS flood-fill nền trắng'
    elif transparent:
        how = 'giữ alpha sẵn có'
    else:
        a[..., 3] = bfs_remove_white(a)
        how = 'BFS flood-fill nền trắng'
    al = a[..., 3].copy()
    al[al < 7] = 0                    # nhiễu alpha cực mờ làm khung cắt phình ra
    wm = remove_watermark(al)
    a[..., 3] = al
    return a, how + (' + xoá dấu ✦' if wm else '')


def crop_box(al):
    ys, xs = np.nonzero(al > 10)
    x0, x1, y0 = xs.min(), xs.max() + 1, ys.min()
    solid_rows = np.nonzero((al > 180).sum(axis=1) >= 4)[0]    # đáy = điểm ĐẶC thấp nhất (bàn chân), bỏ hào quang
    y1 = min(al.shape[0], solid_rows.max() + 3)
    return int(x0), int(y0), int(x1), int(y1)


def export_char(name, a, box, scale):
    x0, y0, x1, y1 = box
    crop = a[y0:y1, x0:x1].copy()
    w, h = max(1, round((x1 - x0) * scale)), max(1, round((y1 - y0) * scale))
    im = Image.fromarray(crop, 'RGBA').resize((w, h), Image.LANCZOS)
    arr = np.array(im)
    arr[arr[..., 3] == 0] = 0         # pixel trong suốt hoàn toàn -> nén tốt hơn
    Image.fromarray(arr, 'RGBA').save(os.path.join(OUT, name + '.png'), optimize=True)
    return w, h


def prepare_lumi(meta):
    frames = {name: load_clean(name) for name in ('pet-lumi', 'pet-lumi-down')}
    up, _ = frames['pet-lumi']
    down, _ = frames['pet-lumi-down']
    if up.shape != down.shape:
        raise ValueError('Hai khung Lumi phải có cùng kích thước ảnh nguồn')

    # Giữ cả phần sáng ở đầu cánh và dùng chung tọa độ gốc cho hai tư thế.
    union_alpha = np.maximum(up[..., 3], down[..., 3])
    box = Image.fromarray((union_alpha > 10).astype(np.uint8)).getbbox()
    scale = MAX_H / (box[3] - box[1])
    k = up.shape[1] / 2048

    def pt(x, y):
        return [round((x * k - box[0]) * scale, 1), round((y * k - box[1]) * scale, 1)]

    for name, (a, how) in frames.items():
        w, h = export_char(name, a, box, scale)
        meta[name] = {'w': w, 'h': h, 'ax': pt(1200, 1090)[0], 'center': pt(1200, 1090),
                      'eyeL': pt(1240, 898), 'eyeR': pt(1556, 885), 'head': pt(1262, 420)}
        print('%-13s %4dx%-4d  %s' % (name, w, h, how))


def hero_masks(name, a, box, size, k):
    """k = tỉ lệ ảnh gốc so với 2048. Xuất mặt nạ mũ / khăn / áo cùng cỡ ảnh sạch."""
    hsv = np.array(Image.fromarray(a[..., :3], 'RGB').convert('HSV')).astype(np.float32)
    hue, sat, val = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
    al = a[..., 3].astype(np.float32) / 255
    h, w = al.shape
    yy, xx = np.mgrid[0:h, 0:w]

    blue = np.clip((hue - 198) / 8, 0, 1) * np.clip((282 - hue) / 8, 0, 1) * np.clip((sat - .18) / .12, 0, 1) * np.clip((val - .12) / .08, 0, 1)
    patch = np.zeros((h, w), bool)
    for cx, cy, r in ROBE_PATCH.get(name, []):
        patch |= (xx - cx * k) ** 2 + (yy - cy * k) ** 2 <= (r * k) ** 2
    boy = name.startswith('hero-boy-')
    upper = (yy < (128 * 2048 / 300 if boy else HAT_BOTTOM) * k) & ~patch
    if boy:
        blue *= xx < 199 * w / 300     # không đổi màu ánh sáng quanh đầu trượng
    hat = blue * upper
    robe = blue * ~upper

    poly = Image.new('L', (w, h), 0)
    coords = [(x * w / 300, y * h / 300) for x, y in BOY_SCARF[name.rsplit('-', 1)[1]]] if boy else [
        (x * k, y * k) for x, y in SCARF[name]
    ]
    ImageDraw.Draw(poly).polygon(coords, fill=255)
    poly = np.array(poly.filter(ImageFilter.GaussianBlur(2))) / 255
    for cx, cy, r in SCARF_CUT.get(name, []):
        poly[(xx - cx * k) ** 2 + (yy - cy * k) ** 2 <= (r * k) ** 2] = 0
    cream = np.clip((hue - 27) / 5, 0, 1) * np.clip((58 - hue) / 6, 0, 1) * np.clip((.46 - sat) / .08, 0, 1) * np.clip((val - .55) / .1, 0, 1)
    scarf = cream * poly

    x0, y0, x1, y1 = box
    for part, m in (('hat', hat), ('scarf', scarf), ('robe', robe)):
        alpha = Image.fromarray((np.clip(m * al, 0, 1) * 255).astype(np.uint8)[y0:y1, x0:x1], 'L').resize(size, Image.LANCZOS)
        out = Image.new('RGBA', size, (255, 255, 255, 0))
        out.putalpha(alpha)
        out.save(os.path.join(MASKS, '%s-%s.png' % (name, part)), optimize=True)


def prepare_menu():
    source = os.path.join(SRC, 'bg-menu-cute.png')
    if not os.path.isfile(source):
        source = os.path.join(SRC, 'bg-menu-cute.webp')
    os.makedirs(OUT, exist_ok=True)
    with Image.open(source) as im:
        cover = ImageOps.fit(im.convert('RGB'), BG_SIZE, Image.LANCZOS)
    cover = cover.filter(ImageFilter.UnsharpMask(radius=1, percent=35, threshold=2))
    cover.save(os.path.join(OUT, 'bg-menu-cute.png'), optimize=True)


def main():
    if '--menu-only' in sys.argv:
        prepare_menu()
        return
    meta = {}

    if '--boys-only' in sys.argv or '--lumi-only' in sys.argv:
        with open(META_JS, encoding='utf-8') as f:
            meta = json.loads(re.search(r'window.CUTE_META = (.*);', f.read(), re.S)[1])
    if '--lumi-only' in sys.argv:
        prepare_lumi(meta)
        save_meta(meta)
        return

    os.makedirs(MASKS, exist_ok=True)
    if '--boys-only' not in sys.argv:
        prepare_menu()
        prepare_existing(meta)

    for pose, (foot, tip) in BOY.items():
        name = 'hero-boy-' + pose
        a, how = load_clean(name)
        box = crop_box(a[..., 3])
        scale = MAX_H / (box[3] - box[1])
        w, h = export_char(name, a, box, scale)
        k = a.shape[1] / 300
        pt = lambda x, y: [round((x * k - box[0]) * scale, 1), round((y * k - box[1]) * scale, 1)]
        meta[name] = {'w': w, 'h': h, 'ax': pt(foot, 0)[0], 'tip': pt(*tip)}
        if pose == 'idle':
            meta[name]['face'] = pt(150, 106) + [round(128 * k * scale, 1)]
        hero_masks(name, a, box, (w, h), a.shape[1] / 2048)
        print('%s %dx%d  %s' % (name, w, h, how))

    save_meta(meta)


def save_meta(meta):
    with open(META_JS, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* SINH TỰ ĐỘNG bởi tools/prepare_cute_assets.py — đừng sửa tay.\n')
        f.write('   Kích thước (px) của ảnh trong assets/cute/clean/ và các điểm neo: ax = giữa hai chân, tip = đầu trượng. */\n')
        f.write('window.CUTE_META = ' + json.dumps(meta, ensure_ascii=False, indent=1) + ';\n')


def prepare_existing(meta):

    # --- Học Trò: 3 tư thế CÙNG một tỉ lệ để đổi tư thế không bị to/nhỏ ---
    hero = {}
    for name in HERO:
        a, how = load_clean(name)
        hero[name] = (a, crop_box(a[..., 3]), how)
    hero_scale = MAX_H / max(b[3] - b[1] for _, b, _ in hero.values())
    for name, (a, box, how) in hero.items():
        k = a.shape[1] / 2048.0
        x0, y0 = box[0], box[1]
        size = export_char(name, a, box, hero_scale)
        pt = lambda x, y: [round((x * k - x0) * hero_scale, 1), round((y * k - y0) * hero_scale, 1)]
        m = {'w': size[0], 'h': size[1], 'ax': pt(HERO[name]['foot'], 0)[0], 'tip': pt(*HERO[name]['tip'])}
        if name == 'hero-idle':
            fx, fy, fs = FACE
            m['face'] = pt(fx, fy) + [round(fs * k * hero_scale, 1)]
        meta[name] = m
        hero_masks(name, a, box, size, k)
        print('%-10s %4dx%-4d  %s' % (name, size[0], size[1], how))

    prepare_lumi(meta)

    # --- 5 Boss ---
    for name, pts in BOSSES.items():
        a, how = load_clean(name)
        box = crop_box(a[..., 3])
        k = a.shape[1] / 2048.0
        scale = MAX_H / (box[3] - box[1])
        size = export_char(name, a, box, scale)
        pt = lambda x, y: [round((x * k - box[0]) * scale, 1), round((y * k - box[1]) * scale, 1)]
        m = {'w': size[0], 'h': size[1], 'ax': pt(pts['foot'], 0)[0]}
        for key, v in pts.items():
            if key != 'foot':
                m[key] = pt(*v)
        meta[name] = m
        print('%-10s %4dx%-4d  %s' % (name, size[0], size[1], how))

    # --- 5 bối cảnh 16:9 ---
    for i in range(1, 6):
        im = Image.open(os.path.join(SRC, 'bg-%d.png' % i)).convert('RGB')
        w, h = im.size
        want = BG_SIZE[0] / BG_SIZE[1]
        if w / h > want + .001:                      # rộng hơn 16:9: cắt đều hai bên
            nw = round(h * want)
            im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        elif w / h < want - .001:                    # cao hơn: cắt phía trên, giữ sàn đá
            nh = round(w / want)
            im = im.crop((0, h - nh, w, h))
        im = im.resize(BG_SIZE, Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1, percent=35, threshold=2))
        path = os.path.join(OUT, 'bg-%d.jpg' % i)
        im.save(path, quality=90, optimize=True, progressive=True, subsampling=0)
        print('bg-%d       %dx%d  %d KB' % (i, BG_SIZE[0], BG_SIZE[1], os.path.getsize(path) // 1024))

if __name__ == '__main__':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    main()
