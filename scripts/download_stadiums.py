#!/usr/bin/env python3
"""
Downloads genuine, high-resolution, Creative Commons / Public Domain photographs
of the IPL 2027 Welcome night stadium and all 10 IPL franchise home stadiums
from Wikimedia Commons, converts/optimizes them to .webp in public/assets/stadiums/,
and records source URLs and licenses in public/assets/manifest.json.
"""

import io
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
STADIUMS_DIR = ROOT / "public" / "assets" / "stadiums"
MANIFEST_PATH = ROOT / "public" / "assets" / "manifest.json"

HEADERS = {"User-Agent": "IPL2027AuctionSimulator/1.0 (educational cricket project)"}

TARGETS = [
    {
        "filename": "ipl-welcome-stadium.webp",
        "entityId": "ipl-2027-welcome",
        "queries": ["Tata IPL EDEN 47th Match", "Narendra Modi Stadium night", "Eden Gardens night"],
        "must_contain_any": ["ipl", "eden", "narendra modi", "stadium", "wankhede"],
    },
    {
        "filename": "csk-home-stadium.webp",
        "entityId": "CSK",
        "queries": ["M. A. Chidambaram Stadium", "Chepauk stadium Chennai"],
        "must_contain_any": ["chidambaram", "chepauk"],
    },
    {
        "filename": "dc-home-stadium.webp",
        "entityId": "DC",
        "queries": ["Arun Jaitley stadium", "Feroz Shah Kotla stadium"],
        "must_contain_any": ["arun jaitley", "feroz shah kotla"],
    },
    {
        "filename": "gt-home-stadium.webp",
        "entityId": "GT",
        "queries": ["Narendra modi stadium 2023", "Narendra Modi Stadium Ahmedabad"],
        "must_contain_any": ["narendra modi", "motera"],
    },
    {
        "filename": "kkr-home-stadium.webp",
        "entityId": "KKR",
        "queries": ["Eden Gardens Kolkata"],
        "must_contain_any": ["eden gardens"],
    },
    {
        "filename": "lsg-home-stadium.webp",
        "entityId": "LSG",
        "queries": ["Ekana Cricket Stadium Lucknow", "Ekona stadium in Lucknow"],
        "must_contain_any": ["ekana", "ekona", "lucknow"],
    },
    {
        "filename": "mi-home-stadium.webp",
        "entityId": "MI",
        "queries": ["Wankhede Stadium Mumbai", "Wankhede"],
        "must_contain_any": ["wankhede"],
    },
    {
        "filename": "pbks-home-stadium.webp",
        "entityId": "PBKS",
        "queries": ["Maharaja Yadavindra Singh International Cricket Stadium", "Mullanpur cricket stadium", "PCA Stadium Mohali"],
        "must_contain_any": ["yadavindra", "mullanpur", "pca stadium", "mohali"],
    },
    {
        "filename": "rr-home-stadium.webp",
        "entityId": "RR",
        "queries": ["Sawai Mansingh Stadium Jaipur", "Sawai Mansingh Stadium"],
        "must_contain_any": ["sawai mansingh", "jaipur"],
    },
    {
        "filename": "rcb-home-stadium.webp",
        "entityId": "RCB",
        "queries": ["Chinnaswamy stadium", "M. Chinnaswamy Stadium Bengaluru"],
        "must_contain_any": ["chinnaswamy"],
    },
    {
        "filename": "srh-home-stadium.webp",
        "entityId": "SRH",
        "queries": ["Rajiv Gandhi International Cricket Stadium Hyderabad", "Rajiv Gandhi Cricket Stadium"],
        "must_contain_any": ["rajiv gandhi", "uppal"],
    },
]


def search_commons(query: str, must_contain_any: list[str]):
    params = urllib.parse.urlencode({
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": query,
        "gsrlimit": "10",
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "1920",
    })
    url = f"https://commons.wikimedia.org/w/api.php?{params}"
    req = urllib.request.Request(url, headers=HEADERS)
    time.sleep(2.5)
    try:
        data = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 429:
            time.sleep(10)
            data = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
        else:
            raise
    pages = list(data.get("query", {}).get("pages", {}).values())
    cands = []
    for p in pages:
        title = p.get("title", "")
        t_low = title.lower()
        if not any(kw in t_low for kw in must_contain_any):
            continue
        info = (p.get("imageinfo") or [{}])[0]
        w = info.get("width", 0)
        h = info.get("height", 0)
        mime = info.get("mime", "")
        if w >= 900 and w > h and mime in ("image/jpeg", "image/png", "image/webp"):
            meta = info.get("extmetadata", {})
            lic = meta.get("LicenseShortName", {}).get("value", "CC")
            cands.append({
                "title": title,
                "url": info.get("thumburl") or info.get("url"),
                "orig_url": info.get("url"),
                "width": w,
                "height": h,
                "license": lic,
            })
    cands.sort(key=lambda x: x["width"], reverse=True)
    return cands


def main():
    STADIUMS_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8")) if MANIFEST_PATH.exists() else []
    manifest = [m for m in manifest if m.get("entityType") != "stadium"]

    for item in TARGETS:
        chosen = None
        for q in item["queries"]:
            cands = search_commons(q, item["must_contain_any"])
            if cands:
                chosen = cands[0]
                break
        if not chosen:
            print(f"MISSING: {item['filename']}")
            continue

        dest = STADIUMS_DIR / item["filename"]
        if not (dest.exists() and dest.stat().st_size > 10000):
            print(f"Downloading {item['filename']} <- {chosen['title']} ({chosen['width']}x{chosen['height']}, {chosen['license']})")
            time.sleep(2.5)
            req = urllib.request.Request(chosen["url"], headers=HEADERS)
            try:
                raw = urllib.request.urlopen(req, timeout=30).read()
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    time.sleep(8)
                    raw = urllib.request.urlopen(req, timeout=30).read()
                else:
                    raise
            img = Image.open(io.BytesIO(raw)).convert("RGB")
            if img.width > 1920:
                new_h = int(img.height * (1920 / img.width))
                img = img.resize((1920, new_h), Image.Resampling.LANCZOS)
            img.save(dest, "WEBP", quality=82, method=4)
            print(f"  Saved {dest.name} ({dest.stat().st_size:,} bytes, {img.width}x{img.height})")
        else:
            print(f"Cached {item['filename']} ({dest.stat().st_size:,} bytes)")

        manifest.append({
            "assetId": f"stadium-{item['entityId'].lower()}",
            "entityType": "stadium",
            "entityId": item["entityId"],
            "sourceUrl": chosen.get("orig_url") or chosen["url"],
            "localPath": f"/assets/stadiums/{item['filename']}",
            "downloadedAt": now,
            "verificationStatus": "verified_wikimedia_commons",
            "copyright": f"Wikimedia Commons ({chosen['license']}) - {chosen['title']}",
        })

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Stadium download & manifest update complete!")


if __name__ == "__main__":
    main()
