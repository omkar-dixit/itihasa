# Downloads the pictures listed in content/images.yaml from Wikimedia Commons into app/img/,
# resized for phones. Run once after editing images.yaml; the files are then committed.
import hashlib, os, re, subprocess, sys, urllib.parse, urllib.request
import json

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'app', 'img')
RAW = os.path.join(ROOT, 'img_raw')
UA = 'ItihasaBuilder/1.0 (personal offline history atlas; github.com/omkar-dixit/itihasa)'
os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)

import yaml_loader  # tiny wrapper around js-yaml via node, see below


def slug(name):
    base = os.path.splitext(name)[0]
    base = base.encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', base).strip('-')[:60]


def urls(name):
    n = name.replace(' ', '_')
    h = hashlib.md5(n.encode('utf-8')).hexdigest()
    q = urllib.parse.quote(n)
    orig = f'https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{q}'
    thumb = f'https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/960px-{q}'
    return thumb, orig


def get(url, path):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    try:
        with urllib.request.urlopen(req, timeout=60) as r, open(path, 'wb') as f:
            f.write(r.read())
        return True
    except Exception as e:
        print('   failed', url[:90], e)
        return False


data = yaml_loader.load(os.path.join(ROOT, 'content', 'images.yaml'))
done = {}
for era, items in data.items():
    for it in items:
        name = it['file']
        s = it.get('as') or slug(name)
        out = os.path.join(OUT, s + '.jpg')
        if not os.path.exists(out):
            raw = os.path.join(RAW, s)
            thumb, orig = urls(name)
            import time
            ok = False
            for attempt in range(3):
                time.sleep(2 + attempt * 30)
                ok = get(thumb, raw) or (time.sleep(4) or get(orig, raw))
                if ok: break
            if not ok:
                print('MISSING', name); continue
            subprocess.run(['convert', raw + '[0]', '-auto-orient', '-resize', '900x1100>', '-strip', '-interlace', 'Plane', '-quality', '78', out], check=True)
        done[name] = 'img/' + s + '.jpg'
        print(f'{era:20} {os.path.getsize(out)//1024:4} KB  {s}')
json.dump(done, open(os.path.join(RAW, 'map.json'), 'w'), indent=1, ensure_ascii=False)
