import csv, hashlib, hmac, io, json, os, re, time, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler
from pathlib import Path

TMP_STORE = Path("/tmp/buylist_live_shops.json")
MAX_ROWS = 5000

def _kv_cfg():
    url = (os.getenv("KV_REST_API_URL") or os.getenv("UPSTASH_REDIS_REST_URL") or "").rstrip("/")
    tok = os.getenv("KV_REST_API_TOKEN") or os.getenv("UPSTASH_REDIS_REST_TOKEN") or ""
    return url, tok

def _kv_cmd(*args):
    url, tok = _kv_cfg()
    if not url or not tok: return None
    req = urllib.request.Request(
        url, data=json.dumps(list(args)).encode("utf-8"), method="POST",
        headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=8) as r:
        return json.loads(r.read().decode("utf-8")).get("result")

def load_store():
    url, tok = _kv_cfg()
    if url and tok:
        raw = _kv_cmd("GET", "buylist_radar:shops_v1")
        return (json.loads(raw) if raw else {}), "kv"
    if TMP_STORE.exists():
        try: return json.loads(TMP_STORE.read_text(encoding="utf-8")), "tmp"
        except Exception: pass
    return {}, "tmp"

def save_store(data):
    url, tok = _kv_cfg()
    if url and tok:
        _kv_cmd("SET", "buylist_radar:shops_v1", json.dumps(data))
        return "kv"
    TMP_STORE.write_text(json.dumps(data), encoding="utf-8")
    return "tmp"

def verify_sig(email, shop, sig):
    sec = (os.getenv("ONBOARD_SECRET") or "").strip()
    if not sec: return True, "open"
    if not sig: return False, "missing_sig"
    exp = hmac.new(sec.encode("utf-8"), f"{email}|{shop}".encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return hmac.compare_digest(exp, sig.strip()), "signed"

def _num(v):
    s = re.sub(r"[^0-9.\-]", "", str(v or ""))
    try: return round(float(s), 2) if s else 0.0
    except Exception: return 0.0

def parse_csv_rows(text, default_cur="USD"):
    rows = []
    if not text or not text.strip(): return rows
    rdr = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    for r in rdr:
        if len(rows) >= MAX_ROWS: break
        low = {str(k or "").strip().lower(): str(v or "").strip() for k, v in r.items()}
        name = low.get("card_name") or low.get("card name") or low.get("name") or low.get("card") or low.get("product name") or ""
        if not name: continue
        cash = _num(low.get("cash_offer") or low.get("cash") or low.get("buy price") or low.get("buy_price") or low.get("price"))
        cred = _num(low.get("store_credit_offer") or low.get("credit") or low.get("store credit"))
        if cash <= 0 and cred <= 0: continue
        rows.append({
            "game": low.get("game") or low.get("category") or "TCG",
            "set": low.get("set_name") or low.get("set") or low.get("expansion") or "",
            "card": name,
            "num": low.get("card_number") or low.get("number") or low.get("#") or "",
            "variant": low.get("variant") or low.get("foil") or "Normal",
            "cond": low.get("condition") or "NM",
            "cash": cash, "credit": cred,
            "qty": int(_num(low.get("max_qty") or low.get("qty") or 4) or 4),
            "cur": (low.get("currency") or default_cur or "USD").upper(),
        })
    return rows

def fetch_feed(url, default_cur="USD"):
    u = (url or "").strip()
    if not u.startswith(("http://", "https://")): raise ValueError("Feed URL must start with http:// or https://")
    m = re.search(r"docs\.google\.com/spreadsheets/d/([A-Za-z0-9_\-]+)", u)
    if m and "format=csv" not in u:
        u = f"https://docs.google.com/spreadsheets/d/{m.group(1)}/export?format=csv"
    req = urllib.request.Request(u, headers={"User-Agent": "BuylistRadarSync/1.0"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        raw = resp.read(2_500_000).decode("utf-8", errors="ignore")
    return parse_csv_rows(raw, default_cur)

class handler(BaseHTTPRequestHandler):
    def _send(self, obj, code=200):
        b = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def do_OPTIONS(self): self._send({"ok": True})

    def do_GET(self):
        store, mode = load_store()
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        sid = (q.get("shop_id") or [""])[0].strip()
        if sid:
            rec = store.get(sid)
            if not rec: return self._send({"ok": False, "error": "Shop not found"}, 404)
            return self._send({"ok": True, "storage": mode, "shop": rec})
        shops = [{"id": k, "shop": v["shop"], "city": v["city"], "country": v["country"],
                  "currency": v["currency"], "website": v["website"], "feed_url": v["feed_url"],
                  "item_count": len(v.get("items", [])), "updated_at": v["updated_at"],
                  "items": v.get("items", [])} for k, v in store.items()]
        self._send({"ok": True, "storage": mode, "shop_count": len(shops), "shops": shops})

    def do_POST(self):
        try:
            ln = int(self.headers.get("Content-Length", "0") or 0)
            body = json.loads(self.rfile.read(min(ln, 3_000_000)).decode("utf-8"))
        except Exception as e:
            return self._send({"ok": False, "error": f"Invalid JSON: {e}"}, 400)
        shop = str(body.get("shop") or "").strip()
        em = str(body.get("email") or "").strip().lower()
        sig = str(body.get("sig") or "").strip()
        if not shop or "@" not in em:
            return self._send({"ok": False, "error": "Shop name and valid email required"}, 400)
        ok_sig, mode_sig = verify_sig(em, shop, sig)
        if not ok_sig:
            return self._send({"ok": False, "error": "Invalid invite link signature"}, 403)
        cur = str(body.get("currency") or "USD").strip().upper()
        feed_url = str(body.get("feed_url") or "").strip()
        csv_text = str(body.get("csv_text") or "")
        items = []
        try:
            if feed_url: items = fetch_feed(feed_url, cur)
            elif csv_text.strip(): items = parse_csv_rows(csv_text, cur)
        except Exception as e:
            return self._send({"ok": False, "error": f"Buylist sync failed: {e}"}, 400)
        sid = re.sub(r"[^a-z0-9]+", "_", shop.lower()).strip("_")[:36] or "shop"
        store, _ = load_store()
        store[sid] = {
            "id": sid, "shop": shop, "email": em, "city": str(body.get("city") or "").strip(),
            "country": str(body.get("country") or "").strip(), "currency": cur,
            "website": str(body.get("website") or "").strip(), "feed_url": feed_url,
            "auth": mode_sig, "status": "LIVE", "updated_at": int(time.time()), "items": items,
        }
        st_mode = save_store(store)
        self._send({"ok": True, "shop_id": sid, "shop": shop, "status": "LIVE",
                    "item_count": len(items), "storage": st_mode, "preview": items[:5]})
