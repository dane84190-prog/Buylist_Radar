#!/usr/bin/env python3
"""
BuyList Radar — Secret Sauce Visual Fingerprint Indexer (build_visual_index.py)
Generates a compact static visual_index.json compatible 1-to-1 with BuyList Radar v4 PWA.

Fingerprint format (matches index.html bit-for-bit):
  - dHash: 64-bit horizontal difference hash (9x8 grayscale -> 16-char lowercase hex)
  - rgb:   4x4 area-averaged RGB grid (48 integers, 0..255)

Free zero-key public APIs supported:
  - pokemon   -> TCGdex (https://api.tcgdex.net/v2/en)
  - mtg       -> Scryfall (https://api.scryfall.com)
  - yugioh    -> YGOProDeck (https://db.ygoprodeck.com/api/v7)
  - onepiece  -> OPTCG API (https://optcgapi.com/api)
  - starwars  -> SWU-DB (https://api.swu-db.com)

Usage:
  pip install pillow requests
  python3 build_visual_index.py --games pokemon,mtg,yugioh,onepiece,starwars --limit 250 --out visual_index.json
  python3 build_visual_index.py --games pokemon --limit 1000 --gzip
"""

import argparse
import gzip
import io
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

try:
    import requests
    from PIL import Image
except ImportError:
    print("Missing dependency. Run: pip install pillow requests", file=sys.stderr)
    sys.exit(1)

USD_TO_AUD = 1.54
EUR_TO_AUD = 1.66
HEADERS = {"User-Agent": "BuyListRadar-VisualIndexer/1.0"}


def compute_fingerprint(img: Image.Image) -> dict:
    """Compute exact 64-bit dHash (hex) + 4x4 RGB colour-grid vector matching index.html."""
    rgb_img = img.convert("RGB")

    # 1) 64-bit dHash on 9x8 grayscale (BT.601 luma matching JS 0.299R+0.587G+0.114B)
    small = rgb_img.resize((9, 8), Image.Resampling.BILINEAR)
    px = small.load()
    bits = 0
    for y in range(8):
        for x in range(8):
            r0, g0, b0 = px[x, y]
            r1, g1, b1 = px[x + 1, y]
            l0 = 0.299 * r0 + 0.587 * g0 + 0.114 * b0
            l1 = 0.299 * r1 + 0.587 * g1 + 0.114 * b1
            bits = (bits << 1) | (1 if l0 > l1 else 0)
    dhash_hex = f"{bits:016x}"

    # 2) 4x4 RGB colour-grid (48 ints, 0..255)
    grid = rgb_img.resize((4, 4), Image.Resampling.BOX)
    gpx = grid.load()
    vec = []
    for y in range(4):
        for x in range(4):
            r, g, b = gpx[x, y]
            vec.extend([int(r), int(g), int(b)])

    return {"h": dhash_hex, "c": vec}


def fetch_image_fp(url: str, session: requests.Session):
    if not url:
        return None
    try:
        r = session.get(url, headers=HEADERS, timeout=12)
        if r.status_code != 200 or not r.content:
            return None
        img = Image.open(io.BytesIO(r.content))
        return compute_fingerprint(img)
    except Exception:
        return None


def list_pokemon(limit: int, session: requests.Session):
    cards = []
    r = session.get("https://api.tcgdex.net/v2/en/cards", headers=HEADERS, timeout=20)
    r.raise_for_status()
    items = r.json()
    for it in items:
        img = it.get("image")
        if not img:
            continue
        cards.append({
            "game": "Pokémon",
            "name": it.get("name", ""),
            "setCode": str(it.get("id", "PKM")).upper(),
            "img": f"{img}/low.webp",
            "priceAud": 0.0,
        })
        if len(cards) >= limit:
            break
    return cards


def list_mtg(limit: int, session: requests.Session):
    cards = []
    url = "https://api.scryfall.com/cards/search?q=game%3Apaper+is%3Abooster&order=edhrec"
    while url and len(cards) < limit:
        r = session.get(url, headers=HEADERS, timeout=20)
        if r.status_code != 200:
            break
        data = r.json()
        for c in data.get("data", []):
            uris = c.get("image_uris") or (c.get("card_faces", [{}])[0].get("image_uris") if c.get("card_faces") else None)
            if not uris or not uris.get("small"):
                continue
            p = c.get("prices") or {}
            usd = float(p.get("usd") or p.get("usd_foil") or 0)
            eur = float(p.get("eur") or 0)
            aud = round(usd * USD_TO_AUD if usd > 0 else eur * EUR_TO_AUD, 2)
            cards.append({
                "game": "MTG",
                "name": c.get("name", ""),
                "setCode": f"{(c.get('set') or '').upper()} {c.get('collector_number') or ''}".strip(),
                "img": uris["small"],
                "priceAud": aud,
            })
            if len(cards) >= limit:
                break
        url = data.get("next_page") if data.get("has_more") else None
        time.sleep(0.12)
    return cards


def list_yugioh(limit: int, session: requests.Session):
    cards = []
    r = session.get(f"https://db.ygoprodeck.com/api/v7/cardinfo.php?num={limit}&offset=0&misc=yes", headers=HEADERS, timeout=25)
    r.raise_for_status()
    for c in r.json().get("data", []):
        imgs = c.get("card_images") or []
        if not imgs:
            continue
        url = imgs[0].get("image_url_small") or imgs[0].get("image_url")
        if not url:
            continue
        cp = (c.get("card_prices") or [{}])[0]
        usd = float(cp.get("tcgplayer_price") or cp.get("ebay_price") or 0)
        eur = float(cp.get("cardmarket_price") or 0)
        aud = round(usd * USD_TO_AUD if usd > 0 else eur * EUR_TO_AUD, 2)
        sets = c.get("card_sets") or []
        set_code = sets[0].get("set_code") if sets else str(c.get("id", "YGO"))
        cards.append({
            "game": "Yu-Gi-Oh!",
            "name": c.get("name", ""),
            "setCode": set_code,
            "img": url,
            "priceAud": aud,
        })
        if len(cards) >= limit:
            break
    return cards


def list_onepiece(limit: int, session: requests.Session):
    cards = []
    r = session.get("https://optcgapi.com/api/allSetCards/", headers=HEADERS, timeout=25)
    if r.status_code != 200:
        return cards
    items = r.json()
    if isinstance(items, dict):
        items = items.get("data", [])
    for c in items:
        img = c.get("card_image") or ""
        sid = c.get("card_set_id") or c.get("set_id") or ""
        if not img and sid:
            img = f"https://en.onepiece-cardgame.com/images/cardlist/card/{sid}.png"
        if not img:
            continue
        raw_p = float(c.get("market_price") or c.get("inventory_price") or 0)
        cards.append({
            "game": "One Piece",
            "name": c.get("card_name") or c.get("name") or "",
            "setCode": sid or "OP",
            "img": img,
            "priceAud": round(raw_p * USD_TO_AUD, 2) if raw_p > 0 else 0.0,
        })
        if len(cards) >= limit:
            break
    return cards


def list_starwars(limit: int, session: requests.Session):
    cards = []
    r = session.get("https://api.swu-db.com/cards/sor", headers=HEADERS, timeout=20)
    if r.status_code != 200:
        return cards
    items = r.json()
    if isinstance(items, dict):
        items = items.get("data", [])
    for c in items:
        img = c.get("FrontArt") or ""
        if not img:
            continue
        sub = c.get("Subtitle")
        name = f"{c.get('Name', '')} — {sub}" if sub else c.get("Name", "")
        cards.append({
            "game": "Star Wars",
            "name": name,
            "setCode": f"{c.get('Set', '')} {c.get('Number', '')}".strip(),
            "img": img,
            "priceAud": 0.0,
        })
        if len(cards) >= limit:
            break
    return cards


FETCHERS = {
    "pokemon": list_pokemon,
    "mtg": list_mtg,
    "yugioh": list_yugioh,
    "onepiece": list_onepiece,
    "starwars": list_starwars,
}


def main():
    parser = argparse.ArgumentParser(description="Build visual_index.json for BuyList Radar v4")
    parser.add_argument("--games", default="pokemon,mtg,yugioh,onepiece,starwars", help="Comma-separated games")
    parser.add_argument("--limit", type=int, default=200, help="Max cards per game")
    parser.add_argument("--workers", type=int, default=12, help="Concurrent image fetchers")
    parser.add_argument("--out", default="visual_index.json", help="Output JSON path")
    parser.add_argument("--gzip", action="store_true", help="Also write .json.gz compressed copy")
    args = parser.parse_args()

    session = requests.Session()
    games = [g.strip().lower() for g in args.games.split(",") if g.strip()]
    all_meta = []

    for g in games:
        fn = FETCHERS.get(g)
        if not fn:
            print(f"[skip] Unknown game: {g}")
            continue
        print(f"[list] Fetching up to {args.limit} {g} cards...")
        try:
            batch = fn(args.limit, session)
            print(f"       Got {len(batch)} candidates.")
            all_meta.extend(batch)
        except Exception as e:
            print(f"[warn] Failed listing {g}: {e}")

    entries = []
    done = 0
    total = len(all_meta)
    print(f"[hash] Fingerprinting {total} card images using {args.workers} workers...")

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(fetch_image_fp, m["img"], session): m for m in all_meta}
        for fut in as_completed(futs):
            done += 1
            meta = futs[fut]
            fp = fut.result()
            if fp:
                entries.append({
                    "g": meta["game"],
                    "n": meta["name"],
                    "s": meta["setCode"],
                    "i": meta["img"],
                    "p": meta["priceAud"],
                    "h": fp["h"],
                    "c": fp["c"],
                })
            if done % 50 == 0 or done == total:
                print(f"       {done}/{total} processed ({len(entries)} indexed)")

    payload = {
        "version": 1,
        "algo": "dhash64+rgb4x4",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "count": len(entries),
        "entries": entries,
    }

    out_path = Path(args.out)
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    out_path.write_bytes(raw)
    print(f"[done] Wrote {out_path} ({len(raw):,} bytes, {len(entries)} cards)")

    if args.gzip:
        gz_path = out_path.with_suffix(out_path.suffix + ".gz")
        with gzip.open(gz_path, "wb", compresslevel=9) as f:
            f.write(raw)
        print(f"[done] Wrote {gz_path} ({gz_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
