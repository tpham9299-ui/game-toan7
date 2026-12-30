#!/usr/bin/env python3
"""
tools/optimize_assets.py — tách nền nhân vật + nén ảnh nền sang WebP (chạy 1 lần, offline).

  python tools/optimize_assets.py            # xử lý tất cả (ảnh gốc PNG đọc từ assets-src/ nếu có, nếu không thì assets/)
  python tools/optimize_assets.py hero boss-1  # chỉ vài tệp
  python tools/optimize_assets.py --debug      # xuất thêm tools/_debug/*.png (nhân vật đặt trên nền magenta để soi viền)

Nhân vật (hero, hero-attack, boss-N, boss-N-attack):
  - có `rembg` thì dùng rembg; không thì: thu nhỏ về cao 800px, tìm nền tối nối với biên bằng flood-fill
    (ngưỡng độ sáng + chặn bởi đường viền sáng của nhân vật), giữ thành phần liên thông lớn nhất,
    lấp lỗ nhỏ, xoá dấu ✦ góc dưới phải, co 1px + feather ~2px, mờ dần mép đáy ảnh để chân hoà vào sàn.
  - xuất assets/<tên>.webp (RGBA, cao ≤ 800).
Ảnh nền (bg-menu, bg-arena-1..5): cắt 4% mép dưới và 4% mép phải (mất ✦), rộng ≤ 1600 → assets/<tên>.webp.
Ảnh gốc PNG được chuyển sang assets-src/ (ngoài thư mục chạy) để assets/ chỉ còn bản nhẹ.
"""
import sys, shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent
ASSETS, SRC, DEBUG = ROOT / 'assets', ROOT / 'assets-src', ROOT / 'tools' / '_debug'
CHARS = ['hero', 'hero-attack'] + [f'boss-{i}{s}' for i in range(1, 6) for s in ('', '-attack')]
BGS = ['bg-menu'] + [f'bg-arena-{i}' for i in range(1, 6)]
CHAR_H, BG_W = 800, 1600

try:
    from rembg import remove as _rembg  # type: ignore
except Exception:
    _rembg = None


def find_src(name):
    for d in (SRC, ASSETS):
        p = d / f'{name}.png'
        if p.exists():
            return p
    return None


# ngưỡng riêng cho ảnh có nền khung/lưới sáng hơn bình thường
PARAMS = {'hero-attack': dict(mx=75, grad=1.6, sig=3.0, band=44)}
# ảnh mà áo/tóc tối gần bằng nền: dựng bóng người bằng 'chi tiết' (sáng hoặc nhiều cạnh) rồi đóng kín + lấp lỗ
DETAIL = set()
TRIM = {'hero-attack': .05}


def seg_flood(rgb, mx_t=78, grad_t=5.5, sig=1.2, band=14):
    """rgb: float32 HxWx3 (0..255) → mask float 0..1 (1 = nhân vật)."""
    h, w, _ = rgb.shape
    mx = rgb.max(axis=2)
    lum = rgb @ np.array([.299, .587, .114], dtype=np.float32)
    sm = ndi.gaussian_filter(lum, sig)
    gy, gx = np.gradient(sm)
    grad = np.hypot(gx, gy)
    # nền = tối + phẳng; đường viền sáng của nhân vật có gradient lớn nên chặn dòng chảy
    cand = (mx < mx_t) & (grad < grad_t)
    lab, n = ndi.label(cand)
    k = band   # dải biên rộng 14px (một số ảnh có viền khung mảnh sát mép làm kẹt mạch nền)
    border = np.unique(np.concatenate([lab[:k].ravel(), lab[-k:].ravel(), lab[:, :k].ravel(), lab[:, -k:].ravel()]))
    border = border[border > 0]
    bg = np.isin(lab, border)
    # khoảng tối phẳng lớn không nối biên (vd. giữa gậy và thân Hero) cũng là nền
    cand2 = (mx < 40) & (grad < 3)
    cand2[int(h * .62):] = False      # nửa dưới thân thường cũng tối: không đụng
    l2, n2 = ndi.label(cand2)
    if n2:
        s2 = ndi.sum(cand2, l2, range(1, n2 + 1))
        bg |= np.isin(l2, [i for i, v in enumerate(s2, 1) if v > h * w * 0.01])
    fg = ~bg
    # cắt gai lởm chởm của quầng nền: mở hình thái bán kính ~4px rồi nở lại có giới hạn trong fg
    core = ndi.binary_opening(fg, structure=np.ones((3, 3)), iterations=2)
    fg = ndi.binary_dilation(core, structure=np.ones((3, 3)), iterations=3) & fg
    # bỏ đốm sáng rời rạc của nền (bokeh, ✦): giữ thành phần lớn nhất
    lab, n = ndi.label(ndi.binary_opening(fg, iterations=1))
    if n == 0:
        return np.ones((h, w), np.float32)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    keep = np.zeros_like(fg)
    big = sizes.max()
    for i, s in enumerate(sizes, 1):
        if s >= big * 0.04:           # giữ cả mảnh lớn (đá bay, gậy…), bỏ đốm nhỏ
            keep |= lab == i
    keep = ndi.binary_dilation(keep, iterations=1) & fg
    # lấp lỗ nhỏ bên trong thân (< 0.4% diện tích), giữ khoảng hở lớn
    holes = ndi.binary_fill_holes(keep) & ~keep
    hl, hn = ndi.label(holes)
    if hn:
        hs = ndi.sum(holes, hl, range(1, hn + 1))
        for i, s in enumerate(hs, 1):
            if s < h * w * 0.004:
                keep |= hl == i
    return keep.astype(np.float32)


def seg_detail(rgb):
    h, w, _ = rgb.shape
    mx = rgb.max(axis=2)
    lum = rgb @ np.array([.299, .587, .114], dtype=np.float32)
    sm = ndi.gaussian_filter(lum, 1.0)
    gy, gx = np.gradient(sm)
    grad = ndi.gaussian_filter(np.hypot(gx, gy), 1.5)
    det = (mx > 110) | (grad > 2.4)
    mg = int(min(h, w) * .045)                 # bỏ viền khung thẻ sát mép ảnh
    det[:mg] = det[-mg:] = False; det[:, :mg] = det[:, -mg:] = False
    det = ndi.binary_opening(det, iterations=1)
    m = ndi.binary_closing(det, structure=np.ones((3, 3)), iterations=14)
    m = ndi.binary_fill_holes(m)
    m = ndi.binary_opening(m, structure=np.ones((3, 3)), iterations=5)
    lab, n = ndi.label(m)
    if n > 1:
        sizes = ndi.sum(m, lab, range(1, n + 1)); m = lab == (1 + int(np.argmax(sizes)))
    m = ndi.binary_erosion(m, iterations=4)    # closing nở biên: co lại một phần
    return m.astype(np.float32)


def clear_sparkle(mask, rgb):
    """xoá dấu ✦ trắng ở góc dưới phải (nếu dính thân thì chỉ xoá phần rất sáng ở vùng góc)."""
    h, w = mask.shape
    y0, x0 = int(h * .93), int(w * .90)
    reg = rgb[y0:, x0:]
    bright = (reg.min(axis=2) > 150)
    bright = ndi.binary_dilation(bright, iterations=3)
    m = mask[y0:, x0:]
    m[bright] = 0
    mask[y0:, x0:] = m
    return mask


def process_char(name, debug):
    src = find_src(name)
    if not src:
        print('  (thiếu)', name); return
    im = Image.open(src).convert('RGBA')
    w = round(im.width * CHAR_H / im.height)
    im = im.resize((w, CHAR_H), Image.LANCZOS)
    rgb = np.asarray(im.convert('RGB'), np.float32)
    if _rembg:
        out = _rembg(im.convert('RGB'))
        mask = np.asarray(out.getchannel('A'), np.float32) / 255.
    elif name in DETAIL:
        mask = seg_detail(rgb)
    else:
        mask = seg_flood(rgb, **({'mx_t': PARAMS[name]['mx'], 'grad_t': PARAMS[name]['grad'], 'sig': PARAMS[name]['sig'], 'band': PARAMS[name]['band']} if name in PARAMS else {}))
    mask = clear_sparkle(mask, rgb)
    if name in TRIM:                       # ảnh có khung thẻ: cắt sạch dải viền khung (và ✦) sát mép
        m_ = int(CHAR_H * TRIM[name]); mask[:m_] = 0; mask[-m_:] = 0; mask[:, :m_] = 0; mask[:, -m_:] = 0
    # sau khi xoá ✦, giữ lại thành phần lớn nhất lần nữa cho chắc
    lab, n = ndi.label(mask > .5)
    if n > 1:
        sizes = ndi.sum(mask > .5, lab, range(1, n + 1)); big = sizes.max()
        mask = np.where(np.isin(lab, [i for i, s in enumerate(sizes, 1) if s >= big * .04]), mask, 0)
    # co 1px (bỏ viền nền tối) rồi feather ~2px
    mask = ndi.binary_erosion(mask > .5, iterations=1).astype(np.float32)
    mask = ndi.gaussian_filter(mask, 1.1)
    mask = np.clip((mask - .12) / .76, 0, 1)
    # mờ dần mép đáy: nhân vật bị cắt ngang đáy khung → chân hoà vào sàn/bóng
    fade = int(CHAR_H * .06)
    ramp = np.ones(CHAR_H, np.float32); ramp[-fade:] = np.linspace(1, 0, fade) ** 1.3
    mask *= ramp[:, None]
    # khử màu nền ở rìa: kéo màu rìa về màu bên trong
    a = (mask * 255).astype(np.uint8)
    rgba = np.dstack([rgb.astype(np.uint8), a])
    out = Image.fromarray(rgba, 'RGBA')
    dst = ASSETS / f'{name}.webp'
    out.save(dst, 'WEBP', quality=82, method=6, alpha_quality=90)
    if debug:
        DEBUG.mkdir(parents=True, exist_ok=True)
        bgc = Image.new('RGBA', out.size, (255, 0, 200, 255)); bgc.alpha_composite(out)
        bgc.convert('RGB').resize((out.width // 2, out.height // 2)).save(DEBUG / f'{name}.png')
    print(f'  {name}.webp  {out.size}  {dst.stat().st_size // 1024} KB')


def process_bg(name):
    src = find_src(name)
    if not src:
        print('  (thiếu)', name); return
    im = Image.open(src).convert('RGB')
    im = im.crop((0, 0, int(im.width * .96), int(im.height * .96)))     # bỏ ✦ ở góc dưới phải
    if im.width > BG_W:
        im = im.resize((BG_W, round(im.height * BG_W / im.width)), Image.LANCZOS)
    dst = ASSETS / f'{name}.webp'
    im.save(dst, 'WEBP', quality=72, method=6)
    print(f'  {name}.webp  {im.size}  {dst.stat().st_size // 1024} KB')


def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    debug = '--debug' in sys.argv
    ASSETS.mkdir(exist_ok=True)
    print('rembg' if _rembg else 'flood-fill (không có rembg)')
    names = args or (CHARS + BGS)
    for n in names:
        if n in CHARS:
            process_char(n, debug)
        else:
            process_bg(n)
    if not args:  # chạy đủ → dọn PNG gốc sang assets-src/
        SRC.mkdir(exist_ok=True)
        for n in CHARS + BGS:
            p = ASSETS / f'{n}.png'
            if p.exists() and (ASSETS / f'{n}.webp').exists():
                shutil.move(str(p), str(SRC / p.name))
        tot = sum(f.stat().st_size for f in ASSETS.glob('*.webp'))
        print(f'Tổng assets/*.webp: {tot / 1048576:.2f} MB')


if __name__ == '__main__':
    main()
