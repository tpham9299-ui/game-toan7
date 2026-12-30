#!/usr/bin/env python3
"""pack_fbx_offline.py - đóng gói mọi tệp .fbx trong assets/models/ thành js/models-bundle.js

    python tools/pack_fbx_offline.py            # quét assets/models/*.fbx
    python tools/pack_fbx_offline.py --keep-all # giữ nguyên từng tệp (không cắt, không thu nhỏ)

Kết quả: window.FBX_BUNDLE = { "hero_idle": "<base64>", "boss1_attack": "<base64>", ... }
         window.MODEL_TEXTURES = { "hero": "data:image/jpeg;..." }  (ảnh màu Hero, trích từ hero_color.glb nếu chưa có hero_albedo.png)
         window.TEX_BUNDLE = { "bg-arena-1": "data:image/webp;base64,...", "hero_diffuse": "data:image/png;..." }
(TEX_BUNDLE chứa bg-menu.png, bg-arena-N.webp|png, boss-N.webp|png và ảnh trong assets/models/.
 Lý do: qua file:// Chrome/Edge coi ảnh tải bằng URL là "khác nguồn" nên WebGL không dùng được làm texture;
 nhúng data-URI thì dùng được.)
Game giải Base64 -> ArrayBuffer -> THREE.FBXLoader.parse(buf, 'assets/models/') nên chạy được qua file://
mà không cần fetch (không dính CORS). Thêm boss2_*.fbx .. boss5_*.fbx rồi chạy lại là tự nhận.

Vì Mixamo xuất MỖI tệp động tác kèm cả lưới + texture (≈20MB/tệp), script giảm dung lượng:
  * Tệp `<nhân vật>_idle` (hoặc tệp đầu tiên của nhân vật đó) giữ nguyên lưới + xương, texture PNG > --tex-size
    được thu nhỏ (mặc định 1024px).
  * Các tệp động tác còn lại chỉ giữ xương + AnimationCurve: bỏ Geometry/Deformer/Material/Texture/Video/Pose
    và Model dạng Mesh (game chỉ lấy animations[0] của chúng).
Chỉ dùng thư viện chuẩn; Pillow chỉ cần khi thu nhỏ texture (không có thì giữ nguyên texture).
"""
import argparse, base64, io, json, os, struct, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'models')
OUT = os.path.join(ROOT, 'js', 'models-bundle.js')

PNG_MAGIC = bytes([0x89, 0x50, 0x4E, 0x47])
DROP_TYPES = {'Geometry', 'Deformer', 'Material', 'Texture', 'Video', 'Pose'}


class Node:
    __slots__ = ('name', 'props', 'children', 'nprops')

    def __init__(self, name, props, children):
        self.name, self.props, self.children, self.nprops = name, props, children, len(props)


def parse_nodes(d, p, ver, limit):
    """Đọc dãy nút từ p tới limit; props giữ nguyên dạng bytes thô (gồm ký tự kiểu)."""
    big = ver >= 7500
    hdr = 24 if big else 12
    out = []
    while p < limit:
        if big:
            end, npr, plen = struct.unpack_from('<QQQ', d, p)
        else:
            end, npr, plen = struct.unpack_from('<III', d, p)
        if end == 0:
            break
        q = p + hdr
        nl = d[q]
        name = d[q + 1:q + 1 + nl].decode('latin1')
        q += 1 + nl
        props = []
        for _ in range(npr):
            s = q
            t = chr(d[q]); q += 1
            if t in 'SR':
                n = struct.unpack_from('<I', d, q)[0]; q += 4 + n
            elif t in 'YCFDLIB':
                q += {'Y': 2, 'C': 1, 'F': 4, 'D': 8, 'L': 8, 'I': 4, 'B': 1}[t]
            elif t in 'fdlib':
                _, _, clen = struct.unpack_from('<III', d, q); q += 12 + clen
            else:
                raise ValueError('kiểu thuộc tính lạ: ' + t)
            props.append(bytes(d[s:q]))
        assert q == p + hdr + 1 + nl + plen, 'lệch độ dài thuộc tính'
        children = parse_nodes(d, q, ver, end) if q < end else []
        out.append(Node(name, props, children))
        p = end
    return out


def node_size(n, big, memo):
    k = id(n)
    if k in memo:
        return memo[k]
    hdr = 24 if big else 12
    nul = 25 if big else 13
    s = hdr + 1 + len(n.name) + sum(len(x) for x in n.props)
    if n.children:
        s += sum(node_size(c, big, memo) for c in n.children) + nul
    memo[k] = s
    return s


def serialize(top, ver, header, footer):
    big = ver >= 7500
    memo = {}
    buf = bytearray(header)

    def walk(n):
        pos = len(buf)
        total = node_size(n, big, memo)
        plen = sum(len(x) for x in n.props)
        buf.extend(struct.pack('<QQQ' if big else '<III', pos + total, len(n.props), plen))
        nm = n.name.encode('latin1')
        buf.append(len(nm)); buf.extend(nm)
        for x in n.props:
            buf.extend(x)
        if n.children:
            for c in n.children:
                walk(c)
            buf.extend(b'\0' * (25 if big else 13))
        assert len(buf) == pos + total, 'sai kích thước nút ' + n.name

    for n in top:
        walk(n)
    buf.extend(b'\0' * (25 if big else 13))
    buf.extend(footer)
    return bytes(buf)


def prop_str(raw):
    n = struct.unpack_from('<I', raw, 1)[0]
    return raw[5:5 + n]


def strip_to_animation(top):
    for n in top:
        if n.name != 'Objects':
            continue
        keep = []
        for c in n.children:
            if c.name in DROP_TYPES:
                continue
            if c.name == 'Model' and len(c.props) > 2 and prop_str(c.props[2]) == b'Mesh':
                continue
            keep.append(c)
        n.children = keep


def shrink_textures(top, max_px):
    try:
        from PIL import Image
    except ImportError:
        print('  (không có Pillow: giữ nguyên texture)')
        return
    for n in top:
        if n.name != 'Objects':
            continue
        for v in n.children:
            if v.name != 'Video':
                continue
            for c in v.children:
                if c.name != 'Content' or not c.props or c.props[0][:1] != b'R':
                    continue
                data = c.props[0][5:]
                if len(data) < 4096:
                    continue
                try:
                    im = Image.open(io.BytesIO(data))
                    if max(im.size) <= max_px or im.format != 'PNG':
                        continue
                    k = max_px / max(im.size)
                    im = im.convert('RGBA' if 'A' in im.getbands() else 'RGB').resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
                    bio = io.BytesIO(); im.save(bio, 'PNG', optimize=True)
                    new = bio.getvalue()
                    print('  texture %d -> %d KB' % (len(data) // 1024, len(new) // 1024))
                    c.props[0] = b'R' + struct.pack('<I', len(new)) + new
                except Exception as e:  # texture lạ: giữ nguyên
                    print('  bỏ qua texture:', e)


def process(path, full, tex_px):
    d = open(path, 'rb').read()
    if not d.startswith(b'Kaydara FBX Binary'):
        raise ValueError('không phải FBX nhị phân (ASCII FBX chưa hỗ trợ): ' + path)
    ver = struct.unpack_from('<I', d, 23)[0]
    big = ver >= 7500
    top = parse_nodes(d, 27, ver, len(d))
    # vị trí kết thúc dãy nút (chỗ bắt đầu bản ghi null cuối) để lấy đuôi tệp
    p = 27
    while True:
        end = struct.unpack_from('<Q' if big else '<I', d, p)[0]
        if end == 0:
            break
        p = end
    footer = d[p + (25 if big else 13):]
    if not full:
        strip_to_animation(top)
    elif tex_px:
        shrink_textures(top, tex_px)
    return serialize(top, ver, d[:27], footer)


def extract_glb_albedo(glb_path, out_png):
    """Đọc chunk JSON + BIN của GLB, lấy ảnh baseColor (PNG/JPEG) -> out_png. Trả về (bytes gốc, mime)."""
    d = open(glb_path, 'rb').read()
    if d[:4] != b'glTF':
        raise ValueError('không phải GLB: ' + glb_path)
    p, js, binc = 12, None, None
    while p + 8 <= len(d):
        ln, ty = struct.unpack_from('<II', d, p)
        body = d[p + 8:p + 8 + ln]
        if ty == 0x4E4F534A: js = json.loads(body.decode('utf-8'))
        elif ty == 0x004E4942 and binc is None: binc = body
        p += 8 + ln
    if js is None or binc is None:
        raise ValueError('GLB thiếu chunk JSON/BIN')
    mat = js['materials'][0]['pbrMetallicRoughness']
    ti = mat['baseColorTexture']['index']
    img = js['images'][js['textures'][ti]['source']]
    bv = js['bufferViews'][img['bufferView']]
    raw = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    mime = img.get('mimeType') or ('image/png' if raw[:4] == PNG_MAGIC else 'image/jpeg')
    try:
        from PIL import Image
        Image.open(io.BytesIO(raw)).convert('RGB').save(out_png, 'PNG', optimize=True)
    except ImportError:
        open(out_png, 'wb').write(raw)           # không có Pillow: ghi nguyên bytes (đuôi .png nhưng nội dung có thể là JPEG)
    print('Đã trích baseColor từ %s -> %s (%d KB, %s)' % (os.path.basename(glb_path), os.path.basename(out_png), os.path.getsize(out_png) // 1024, mime))
    return raw, mime


def image_data_uri(path, max_px=2048):
    """Ảnh -> data-URI; ảnh lớn hơn max_px thu nhỏ, ảnh không trong suốt lưu JPEG q92 cho nhẹ."""
    raw = open(path, 'rb').read()
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(raw))
        if max(im.size) > max_px:
            k = max_px / max(im.size)
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        bio = io.BytesIO()
        if 'A' in im.getbands():
            im.save(bio, 'PNG', optimize=True); mime = 'image/png'
        else:
            im.convert('RGB').save(bio, 'JPEG', quality=92, optimize=True); mime = 'image/jpeg'
        raw = bio.getvalue()
    except ImportError:
        mime = 'image/png' if raw[:4] == PNG_MAGIC else 'image/jpeg'
    return 'data:%s;base64,%s' % (mime, base64.b64encode(raw).decode('ascii'))


def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=SRC)
    ap.add_argument('--out', default=OUT)
    ap.add_argument('--tex-size', type=int, default=1024, help='cạnh dài tối đa của texture PNG (0 = giữ nguyên)')
    ap.add_argument('--keep-all', action='store_true', help='không cắt, không thu nhỏ: đóng gói nguyên tệp')
    a = ap.parse_args()

    files = sorted(f for f in os.listdir(a.src) if f.lower().endswith('.fbx'))
    if not files:
        sys.exit('Không có tệp .fbx trong ' + a.src)
    # mỗi nhân vật (tiền tố trước dấu _ cuối cùng) có đúng 1 tệp giữ lưới: *_idle, nếu thiếu thì tệp đầu tiên
    owners = {}
    for f in files:
        stem = f[:-4]; who = stem.rsplit('_', 1)[0]
        if who not in owners or stem.endswith('_idle'):
            owners[who] = stem
    bundle, total_in = {}, 0
    for f in files:
        stem = f[:-4]; who = stem.rsplit('_', 1)[0]
        full = a.keep_all or owners[who] == stem
        src = os.path.join(a.src, f)
        total_in += os.path.getsize(src)
        print('%-18s %s' % (stem, 'đủ lưới+xương' if full else 'chỉ xương+động tác'))
        data = open(src, 'rb').read() if a.keep_all else process(src, full, a.tex_size)
        bundle[stem] = base64.b64encode(data).decode('ascii')
        print('  %.1f MB -> %.1f MB' % (os.path.getsize(src) / 1048576, len(data) / 1048576))
    tex = {}
    assets = os.path.dirname(a.src)
    # PNG is the artist-owned source. Always rebuild WebP so stale derivatives
    # can never override a newly replaced background in the offline bundle.
    for stage in range(1, 6):
        png = os.path.join(assets, 'bg-arena-%d.png' % stage)
        webp = os.path.join(assets, 'bg-arena-%d.webp' % stage)
        if os.path.exists(png):
            try:
                from PIL import Image
                with Image.open(png) as im:
                    im.convert('RGB').save(webp, 'WEBP', quality=95, method=6)
                print('Background %d: refreshed WebP (%d KB)' % (stage, os.path.getsize(webp) // 1024))
            except ImportError:
                # Without Pillow embed the new PNG, never an old WebP.
                if os.path.exists(webp):
                    raise RuntimeError('Install Pillow to refresh background WebP: ' + png)
    mime = {'.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'}
    def add_tex(key, path):
        ext = os.path.splitext(path)[1].lower()
        if key in tex and ext != '.webp':
            return                                   # ưu tiên .webp (nhẹ hơn)
        tex[key] = 'data:%s;base64,%s' % (mime[ext], base64.b64encode(open(path, 'rb').read()).decode('ascii'))
    for f in sorted(os.listdir(assets)):
        if (f.startswith('bg-arena-') or f.startswith('boss-') and '-attack' not in f) and os.path.splitext(f)[1].lower() in mime:
            add_tex(os.path.splitext(f)[0], os.path.join(assets, f))
    add_tex('bg-menu', os.path.join(assets, 'bg-menu.png'))
    for f in sorted(os.listdir(a.src)):
        if os.path.splitext(f)[1].lower() in mime:
            add_tex(os.path.splitext(f)[0], os.path.join(a.src, f))
    # texture màu của Hero: ưu tiên assets/models/hero_albedo.png; chưa có thì trích từ hero_color.glb
    model_tex = {}
    albedo = os.path.join(a.src, 'hero_albedo.png'); glb = os.path.join(a.src, 'hero_color.glb')
    if not os.path.exists(albedo) and os.path.exists(glb):
        try:
            extract_glb_albedo(glb, albedo)
        except Exception as e:
            print('Không trích được ảnh từ GLB:', e)
    if os.path.exists(albedo):
        model_tex['hero'] = image_data_uri(albedo)
        tex.pop('hero_albedo', None)                 # tránh nhúng trùng vào TEX_BUNDLE
        print('Texture Hero: %d KB (data-URI)' % (len(model_tex['hero']) // 1024))
    else:
        print('CHƯA có hero_albedo.png / hero_color.glb: Hero dùng màu giáp mặc định')
    print('Ảnh nhúng:', ', '.join(tex) or '(không có)')
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, 'w', encoding='utf-8', newline='\n') as fp:
        fp.write('/* models-bundle.js - SINH TỰ ĐỘNG bởi tools/pack_fbx_offline.py, đừng sửa tay. */\n')
        fp.write('window.FBX_BUNDLE = {\n')
        fp.write(',\n'.join('  %s: "%s"' % (json.dumps(k), v) for k, v in bundle.items()))
        fp.write('\n};\n')
        fp.write('window.TEX_BUNDLE = {\n')
        fp.write(',\n'.join('  %s: "%s"' % (json.dumps(k), v) for k, v in tex.items()))
        fp.write('\n};\n')
        fp.write('window.MODEL_TEXTURES = {' + chr(10))
        fp.write((',' + chr(10)).join('  %s: "%s"' % (json.dumps(k), v) for k, v in model_tex.items()))
        fp.write(chr(10) + '};' + chr(10))
    print('Đã ghi %s (%.1f MB, %d tệp; gốc %.0f MB)' % (a.out, os.path.getsize(a.out) / 1048576, len(bundle), total_in / 1048576))


if __name__ == '__main__':
    main()
