#!/usr/bin/env python3
"""抓產品圖（由 .github/workflows/fetch-images.yml 執行，工作目錄是 data 分支）。

兩個步驟分開，避免和手機 App 同時寫入 products.json 時互相覆蓋：

  fetch  找出 image_status == "pending" 且有 source_url 的產品，
         下載圖片 → 標準化（裁掉四周背景、淺色底校正成純白、置中補成正方形）
         → 縮成 600×600 的 webp → 存到 OUT_DIR，
         結果寫到 OUT_DIR/results.json（不動 products.json）
  apply  把 results.json 套用到「最新的」products.json：
         只更新仍是 pending、且 source_url 沒被改過的產品

source_url 可以是商品頁（依序找 og:image → twitter:image → JSON-LD image），
也可以直接是圖片網址。商品頁擋爬蟲時（momo、酷澎、蝦皮常見），
可以另外填 image_url（圖片本身的網址），會優先使用。
"""
import hashlib
import io
import json
import os
import re
import sys
import time
from html.parser import HTMLParser
from urllib.parse import urljoin
from urllib.request import Request, urlopen

PRODUCTS = 'data/products.json'
IMG_DIR = 'images/products'
UA = (
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
)
MAX_SIDE = 600
QUALITY = 80
DELAY = 2.5  # 每個請求之間至少間隔 2 秒


def http_get(url, accept='text/html,application/xhtml+xml,*/*;q=0.8', referer=None):
    headers = {'User-Agent': UA, 'Accept': accept, 'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8'}
    if referer:
        headers['Referer'] = referer  # 有些圖片 CDN 會檢查來源頁（防盜連）
    req = Request(url, headers=headers)
    with urlopen(req, timeout=25) as res:
        ctype = res.headers.get('Content-Type', '')
        body = res.read(15 * 1024 * 1024)
        return res.geturl(), ctype, body


class MetaParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.jsonld = []
        self.title = ''
        self._in_ld = False
        self._in_title = False
        self._buf = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or '') for k, v in attrs}
        if tag == 'meta':
            key = (a.get('property') or a.get('name') or '').lower()
            if key in ('og:image', 'og:image:secure_url', 'twitter:image', 'twitter:image:src', 'og:title') and a.get('content'):
                self.meta.setdefault(key, a['content'])
        elif tag == 'title':
            self._in_title = True
        elif tag == 'script' and 'ld+json' in a.get('type', '').lower():
            self._in_ld = True
            self._buf = []

    def handle_data(self, data):
        if self._in_ld:
            self._buf.append(data)
        elif self._in_title:
            self.title += data

    def handle_endtag(self, tag):
        if tag == 'title':
            self._in_title = False
        if tag == 'script' and self._in_ld:
            self._in_ld = False
            self.jsonld.append(''.join(self._buf))


def image_from_jsonld(blocks):
    def walk(node):
        if isinstance(node, list):
            for x in node:
                r = walk(x)
                if r:
                    return r
        elif isinstance(node, dict):
            img = node.get('image')
            if isinstance(img, str):
                return img
            if isinstance(img, list) and img:
                first = img[0]
                return first if isinstance(first, str) else (first or {}).get('url')
            if isinstance(img, dict) and img.get('url'):
                return img['url']
            for v in node.values():
                if isinstance(v, (list, dict)):
                    r = walk(v)
                    if r:
                        return r
        return None

    for raw in blocks:
        try:
            r = walk(json.loads(raw.strip()))
            if r:
                return r
        except Exception:
            continue
    return None


SIZE_RE = re.compile(
    r'(?<![\w.])(\d+(?:\.\d+)?)\s*(ml|mL|ML|g|G|公克|毫升|片|P|pcs)(?![A-Za-z])'
)


def find_size(*texts):
    """從品名或商品頁標題找容量，例如「50ml」「4.5g」「100 片」；找不到回傳 None"""
    for text in texts:
        for m in SIZE_RE.finditer(text or ''):
            num, unit = m.group(1), m.group(2)
            unit = {'mL': 'ml', 'ML': 'ml', '毫升': 'ml', 'G': 'g', '公克': 'g', 'P': ' 片', 'pcs': ' 片', '片': ' 片'}.get(unit, unit)
            if unit == ' 片' and float(num) < 5:
                continue  # 「1P」「2片」多半是組合數量，不是容量
            return f'{num}{unit}'
    return None


def page_title(html):
    p = MetaParser()
    p.feed(html)
    return p.meta.get('og:title') or p.title.strip()


def find_image_url(page_url, html):
    p = MetaParser()
    p.feed(html)
    for key in ('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'):
        if p.meta.get(key):
            return urljoin(page_url, p.meta[key])
    img = image_from_jsonld(p.jsonld)
    if img:
        return urljoin(page_url, img)
    return None


FILL = 0.8  # 產品占正方形畫面的比例（長邊）


def _corner_color(im):
    """取四個角落小區塊的中位數顏色當作背景色，並回傳背景是否「乾淨一致」"""
    from PIL import ImageStat

    w, h = im.size
    k = max(4, min(w, h) // 40)
    boxes = [(0, 0, k, k), (w - k, 0, w, k), (0, h - k, k, h), (w - k, h - k, w, h)]
    colors = [tuple(int(c) for c in ImageStat.Stat(im.crop(b)).median) for b in boxes]
    med = tuple(sorted(c[i] for c in colors)[2] for i in range(3))
    spread = max(max(abs(c[i] - med[i]) for i in range(3)) for c in colors)
    return med, spread <= 12


def normalize(im):
    """統一商品圖：裁掉四周背景 → 淺色背景校正成純白 → 置中放進正方形，產品占 80%"""
    from PIL import Image, ImageChops

    bg, uniform = _corner_color(im)
    if uniform:
        diff = ImageChops.difference(im, Image.new('RGB', im.size, bg)).convert('L')
        mask = diff.point(lambda v: 255 if v > 22 else 0)
        bbox = mask.getbbox()
        if bbox:
            bw, bh = bbox[2] - bbox[0], bbox[3] - bbox[1]
            if bw * bh > 0.02 * im.size[0] * im.size[1]:  # 避免誤判成只剩雜點
                im = im.crop(bbox)
        light = min(bg) >= 215 and max(bg) - min(bg) <= 20
        if light and bg != (255, 255, 255):
            # 淺灰、米白底 → 等比例拉亮成純白，產品顏色幾乎不受影響
            lut = []
            for ch in range(3):
                scale = 255 / max(bg[ch], 1)
                lut += [min(255, round(v * scale)) for v in range(256)]
            im = im.point(lut)
        canvas_color = (255, 255, 255) if light else bg
    else:
        canvas_color = (255, 255, 255)  # 背景雜亂（例如實拍照）就不裁切，只補成正方形
    w, h = im.size
    side = max(w, h)
    if uniform:
        side = round(side / FILL)
    canvas = Image.new('RGB', (side, side), canvas_color)
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    return canvas


def to_webp(data):
    from PIL import Image

    im = Image.open(io.BytesIO(data))
    im.load()
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGB', im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        im = bg
    else:
        im = im.convert('RGB')
    im = normalize(im)
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, 'WEBP', quality=QUALITY, method=6)
    return out.getvalue()


def fetch(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    products = json.load(open(PRODUCTS, encoding='utf-8'))
    todo = [p for p in products if p.get('image_status') == 'pending' and (p.get('image_url') or p.get('source_url'))]
    print(f'{len(todo)} 個產品等待抓圖')
    results = {}
    for i, p in enumerate(todo):
        if i:
            time.sleep(DELAY)
        url = p.get('image_url') or p['source_url']
        size = None if p.get('size') else find_size(p.get('name'))
        try:
            page = p.get('source_url') if p.get('image_url') else None
            final, ctype, body = http_get(url, referer=page)
            if ctype.startswith('image/'):
                img_bytes = body
            else:
                html = body.decode('utf-8', 'replace')
                if not size and not p.get('size'):
                    size = find_size(page_title(html))  # 順便從商品頁標題抓容量
                img_url = find_image_url(final, html)
                if not img_url:
                    raise RuntimeError('頁面上找不到 og:image / twitter:image / JSON-LD 圖片')
                time.sleep(DELAY)
                _, ictype, img_bytes = http_get(img_url, accept='image/avif,image/webp,image/*,*/*;q=0.8', referer=final)
            webp = to_webp(img_bytes)
            # 檔名帶內容雜湊：換圖時網址跟著變，手機和 CDN 的舊快取就不會擋住新圖
            name = f"{p['id']}-{hashlib.sha1(webp).hexdigest()[:8]}.webp"
            with open(os.path.join(out_dir, name), 'wb') as f:
                f.write(webp)
            results[p['id']] = {'source_url': url, 'ok': True, 'file': name, 'size': size}
            print(f"✓ {p['id']} {p.get('brand', '')} {p.get('name', '')} ({len(webp) // 1024} KB)")
        except Exception as e:  # noqa: BLE001
            msg = str(e)
            if hasattr(e, 'code'):
                msg = f'HTTP {e.code}'
            results[p['id']] = {'source_url': url, 'ok': False, 'error': msg[:200], 'size': size}
            print(f"✗ {p['id']} {p.get('brand', '')} {p.get('name', '')}: {msg}")
    json.dump(results, open(os.path.join(out_dir, 'results.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)


def apply(out_dir):
    path = os.path.join(out_dir, 'results.json')
    if not os.path.exists(path):
        return
    results = json.load(open(path, encoding='utf-8'))
    products = json.load(open(PRODUCTS, encoding='utf-8'))
    changed = False
    os.makedirs(IMG_DIR, exist_ok=True)
    for p in products:
        r = results.get(p['id'])
        # 抓圖期間如果使用者改了網址或自己上傳了照片，就不要覆蓋
        if not r or p.get('image_status') != 'pending' or (p.get('image_url') or p.get('source_url')) != r['source_url']:
            continue
        if r.get('size') and not p.get('size'):
            p['size'] = r['size']  # 只補空白的容量，不覆蓋自己填的
        if r['ok']:
            dest = f"{IMG_DIR}/{r['file']}"
            with open(os.path.join(out_dir, r['file']), 'rb') as src, open(dest, 'wb') as dst:
                dst.write(src.read())
            old = p.get('image')
            if old and old != dest and old.startswith(f"{IMG_DIR}/{p['id']}") and os.path.exists(old):
                os.remove(old)  # 舊圖不再使用
            p['image'] = dest
            p['image_status'] = 'done'
            p.pop('image_error', None)
        else:
            p['image_status'] = 'failed'
            p['image_error'] = r['error']
        changed = True
    if changed:
        with open(PRODUCTS, 'w', encoding='utf-8') as f:
            f.write(json.dumps(products, ensure_ascii=False, indent=2) + '\n')
    print('products.json 已更新' if changed else 'products.json 沒有變動')


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('fetch', 'apply'):
        print('用法：fetch_images.py fetch|apply OUT_DIR')
        sys.exit(2)
    {'fetch': fetch, 'apply': apply}[sys.argv[1]](sys.argv[2])
