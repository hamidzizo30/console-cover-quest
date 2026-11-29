"""Adds an estimated install size (GB) to each game in public/data/<console>.json.
Source: RAWG PC storage requirement when available, else a console/era estimate.
Usage: RAWG_API_KEY=... python3 scripts/rawg-storage.py"""
import json, os, re, urllib.parse, urllib.request, concurrent.futures as cf, threading
KEY = os.environ["RAWG_API_KEY"]
CACHE = os.path.expanduser("~/rawg-storage-cache.json")
cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
lock = threading.Lock()
CAP = {"ps2": 8.5, "ps3": 50, "xbox360": 16, "ps4": 150, "ps5": 200}
def get(url):
    with urllib.request.urlopen(url, timeout=30) as r: return json.load(r)
def parse(text):
    m = re.search(r"(?:Storage|Hard Drive|Hard Disk|HDD|Disk Space)[^:]*:\s*([\d.,]+)\s*(GB|MB|TB)", text or "", re.I)
    if not m: return None
    v = float(m.group(1).replace(",", "."))
    return round(v / 1024, 2) if m.group(2).upper() == "MB" else v * (1024 if m.group(2).upper() == "TB" else 1)
def lookup(title):
    if title in cache: return cache[title]
    out = None
    try:
        s = get(f"https://api.rawg.io/api/games?key={KEY}&page_size=1&search=" + urllib.parse.quote(title))
        if s.get("results"):
            d = get(f"https://api.rawg.io/api/games/{s['results'][0]['id']}?key={KEY}")
            for p in d.get("platforms", []):
                if p["platform"]["slug"] == "pc":
                    req = p.get("requirements") or {}
                    out = parse(req.get("minimum", "")) or parse(req.get("recommended", ""))
    except Exception as e:
        return "ERR"
    with lock: cache[title] = out
    return out
def estimate(c, g):
    indie = any(x in (g.get("genres") or []) for x in ("Indie", "Puzzle", "Arcade", "Point-and-click"))
    y = g.get("year") or 2015
    if c == "ps2": return 3.5
    if c == "xbox360": return 1.0 if indie else 7.0
    if c == "ps3": return 1.0 if indie else 12.0
    if c == "ps5": return 5.0 if indie else 60.0
    if indie: return 2.0
    return 25.0 if y < 2016 else 40.0 if y < 2019 else 50.0
for c in ["ps5", "ps3", "ps2", "xbox360", "ps4"]:
    path = f"public/data/{c}.json"; games = json.load(open(path))
    with cf.ThreadPoolExecutor(6) as ex: res = list(ex.map(lambda g: lookup(g["title"]), games))
    n = 0
    for g, r in zip(games, res):
        if isinstance(r, (int, float)) and 0.05 <= r <= CAP[c]:
            g["size"] = round(r, 1); g["sizeSrc"] = "rawg"; n += 1
        else:
            g["size"] = estimate(c, g); g.pop("sizeSrc", None)
    json.dump(games, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(cache, open(CACHE, "w"))
    print(c, len(games), "rawg:", n, flush=True)
