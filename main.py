import csv, io, json, os, sqlite3, threading, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "buylist.db")
RATE = 1.5377
ep = os.path.join(BASE, ".env")
if os.path.exists(ep):
    for l in open(ep, encoding="utf-8"):
        l = l.strip()
        if "=" in l and not l.startswith("#"):
            k, v = l.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
TOK = os.environ.get("PRICECHARTING_TOKEN", "").strip()
URLS = [u.strip() for u in os.environ.get("PRICECHARTING_CSV_URLS", "").split(",") if u.strip()]
ST = {"running": False, "last_msg": "Ready", "count": 0}
def gdb():
    c = sqlite3.connect(DB, timeout=30)
    c.row_factory = sqlite3.Row
    return c
def idb():
    with gdb() as c:
        c.execute("CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, console_name TEXT, product_name TEXT, loose_cents INT, cib_cents INT, new_cents INT, graded_cents INT, sales_volume INT)")
        ST["count"] = c.execute("SELECT COUNT(*) FROM products").fetchone()[0]
def cents(v):
    s = str(v or "").strip().replace("$","").replace(",","")
    try: return int(round(float(s)*100)) if "." in s else int(s)
    except: return 0
def sdb(q, finish="any"):
    t = [x.lower() for x in q.split() if x.strip()]
    if not t: return []
    w = ["LOWER(product_name||' '||console_name) LIKE ?"]*len(t)
    if finish == "reverse": w.append("LOWER(product_name) LIKE '%reverse%'")
    elif finish == "holo": w.append("(LOWER(product_name) LIKE '%holo%' OR LOWER(product_name) LIKE '%foil%') AND LOWER(product_name) NOT LIKE '%reverse%'")
    elif finish == "normal": w.append("LOWER(product_name) NOT LIKE '%holo%' AND LOWER(product_name) NOT LIKE '%foil%' AND LOWER(product_name) NOT LIKE '%reverse%'")
    with gdb() as c:
        return [dict(r) for r in c.execute(f"SELECT * FROM products WHERE {' AND '.join(w)} ORDER BY sales_volume DESC, loose_cents DESC LIMIT 10", [f"%{x}%" for x in t]).fetchall()]
def live(q):
    u = "https://www.pricecharting.com/api/products?" + urllib.parse.urlencode({"t":TOK,"q":q})
    return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent":"BR/2"}), timeout=15).read().decode())
def pv(d, loc):
    ks = [("loose_cents","Loose"),("cib_cents","CIB"),("new_cents","New"),("graded_cents","Graded")] if loc else [("loose-price","Loose"),("cib-price","CIB"),("new-price","New"),("graded-price","Graded")]
    for k, l in ks:
        v = d.get(k)
        if v and isinstance(v,(int,float)) and v>0: return round(v/100.0,2), l
    return 0.0, "None"
class H(BaseHTTPRequestHandler):
    def sj(self, c, d):
        b = json.dumps(d).encode()
        self.send_response(c); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path == "/":
            b = open(os.path.join(BASE,"index.html"),"rb").read()
            self.send_response(200); self.send_header("Content-Type","text/html; charset=utf-8"); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b)
        elif self.path == "/api/v1/sync/status": self.sj(200, ST)
        elif self.path == "/health": self.sj(200, {"ok":True,"db":ST["count"]})
        else: self.sj(404, {"error":"not found"})
    def do_POST(self):
        if self.path == "/api/v1/sync":
            threading.Thread(target=sync, daemon=True).start(); return self.sj(202, {"ok":True})
        b = json.loads(self.rfile.read(int(self.headers.get("Content-Length",0))).decode() or "{}")
        q, off, fin = (b.get("query") or "").strip(), float(b.get("au_buylist_aud",0) or 0), (b.get("finish") or "any").lower()
        try:
            rs = sdb(q, fin) or sdb(q, "any")
            opts = [{"card":x["product_name"],"set":x["console_name"],"usd":pv(x,True)[0],"src":pv(x,True)[1]} for x in rs]
            if rs: eng, (usd, src), nm, st = "LOCAL", pv(rs[0],True), rs[0]["product_name"], rs[0]["console_name"]
            else:
                ps = live(q).get("products") or []
                opts = [{"card":x.get("product-name","?"),"set":x.get("console-name",""),"usd":pv(x,False)[0],"src":pv(x,False)[1]} for x in ps[:10]]
                if not ps: return self.sj(404, {"error":"No card found"})
                eng, (usd, src), nm, st = "LIVE", pv(ps[0],False), ps[0].get("product-name","?"), ps[0].get("console-name","")
            aud = round(usd*RATE, 2)
            pct = round((off/aud)*100, 1) if off>0 and aud>0 else 0.0
            ver = "Enter AU offer or use tiers" if off<=0 else (f"Strong {pct}%" if pct>=75 else (f"Average {pct}%" if pct>=55 else f"Low {pct}%"))
            self.sj(200, {"engine":eng,"card":nm,"set":st,"price_source":src,"market_usd":usd,"market_aud_est":aud,"au_buylist_aud":off,"payout_pct":pct,"verdict":ver,"options":opts})
        except Exception as e: self.sj(502, {"error":str(e)})
if __name__ == "__main__":
    idb(); print("[READY] Feeds:", len(URLS), "| DB:", ST["count"]); print("[READY] Open http://127.0.0.1:8000"); HTTPServer(("0.0.0.0", 8000), H).serve_forever()
