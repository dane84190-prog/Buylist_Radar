const FALLBACK_FX = Number(process.env.USD_TO_AUD) || 1.54;
let fxCache = { rate: FALLBACK_FX, live: false, ts: 0 };

async function getFx() {
  const ov = Number(process.env.USD_TO_AUD);
  if (Number.isFinite(ov) && ov > 0) return { rate: ov, live: false };
  if (fxCache.ts && Date.now() - fxCache.ts < 43200000) return { rate: fxCache.rate, live: fxCache.live };
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 2500);
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: ac.signal });
    if (r.ok) {
      const j = await r.json(), aud = Number(j && j.rates && j.rates.AUD);
      if (Number.isFinite(aud) && aud > 0.5 && aud < 5) fxCache = { rate: aud, live: true, ts: Date.now() };
    }
  } catch (_) {} finally { clearTimeout(tm); }
  return { rate: fxCache.rate, live: fxCache.live };
}

function gameKey(g) {
  const s = String(g || '').toLowerCase();
  if (!s || s === 'all') return 'all';
  if (/pok/.test(s)) return 'pokemon';
  if (/magic|mtg/.test(s)) return 'magic';
  if (/yu-?gi-?oh|ygo/.test(s)) return 'yugioh';
  if (/one\s*piece|optcg/.test(s)) return 'onepiece';
  if (/star\s*wars|swu/.test(s)) return 'starwars';
  return 'other';
}

function detectGame(c) {
  c = String(c || '');
  if (/pok[eé]mon/i.test(c)) return 'Pokémon';
  if (/\bmagic\b|\bmtg\b/i.test(c)) return 'Magic: The Gathering';
  if (/yu-?gi-?oh/i.test(c)) return 'Yu-Gi-Oh!';
  if (/one\s*piece/i.test(c)) return 'One Piece';
  if (/star\s*wars\s*unlimited/i.test(c)) return 'Star Wars: Unlimited';
  if (/star\s*wars/i.test(c)) return 'Star Wars';
  return '';
}

function detectLang(c, n) {
  if (/\bjapanese\b|\bjpn\b|\bocg\b/i.test(c || '')) return 'JP';
  if (/[\u3040-\u30ff\u4e00-\u9faf]/.test((c || '') + ' ' + (n || ''))) return 'JP';
  return 'EN';
}

function buildQ(q, gk, addJp) {
  const p = [q];
  if (gk === 'pokemon' && !/pok[eé]mon/i.test(q)) p.push('pokemon');
  if (gk === 'magic' && !/\bmagic\b|\bmtg\b/i.test(q)) p.push('magic');
  if (gk === 'yugioh' && !/yu-?gi-?oh/i.test(q)) p.push('yugioh');
  if (gk === 'onepiece' && !/one\s*piece/i.test(q)) p.push('one piece');
  if (gk === 'starwars' && !/star\s*wars/i.test(q)) p.push('star wars');
  if (addJp && !/japanese|jpn|ocg|[\u3040-\u30ff\u4e00-\u9faf]/i.test(q)) p.push('japanese');
  return p.join(' ').trim();
}

async function pcFetch(token, qs) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch('https://www.pricecharting.com/api/products?t=' + encodeURIComponent(token) + '&q=' + encodeURIComponent(qs), { signal: ac.signal });
    if (!r.ok) return { ok: false, status: r.status, error: 'PriceCharting HTTP ' + r.status };
    const d = await r.json();
    if (d && d.status === 'error') return { ok: false, status: 502, error: d['error-message'] || 'PriceCharting API error' };
    return { ok: true, products: Array.isArray(d.products) ? d.products : [] };
  } catch (e) {
    return { ok: false, status: 504, error: String((e && e.message) || e) };
  } finally { clearTimeout(tm); }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const q = String((req.query && req.query.q) || '').trim();
  const gameRaw = String((req.query && req.query.game) || 'All').trim();
  const lr = String((req.query && req.query.lang) || 'ALL').trim().toUpperCase();
  const lang = lr === 'JP' ? 'JP' : (lr === 'EN' ? 'EN' : 'ALL');
  const gk = gameKey(gameRaw);
  const token = String(process.env.PRICECHARTING_TOKEN || process.env.PRICECHARTING_API_KEY || '').trim();
  if (!token) return res.status(500).json({ error: 'PRICECHARTING_TOKEN not set in Vercel' });
  if (!q) return res.status(200).json({ ok: true, count: 0, items: [], products: [] });

  const qList = lang === 'JP' ? [buildQ(q, gk, true)] : lang === 'EN' ? [buildQ(q, gk, false)] : Array.from(new Set([buildQ(q, gk, false), buildQ(q, gk, true)]));
  const [fx, ...rawRes] = await Promise.all([getFx(), ...qList.map((qs) => pcFetch(token, qs))]);
  let good = rawRes.filter((x) => x.ok);
  if (!good.length) return res.status((rawRes[0] && rawRes[0].status) || 502).json({ error: (rawRes[0] && rawRes[0].error) || 'Upstream failed' });

  const parse = (list) => {
    const seen = new Set(), out = [];
    for (const ro of list) for (const p of ro.products) {
      if (!p || !p.id || seen.has(String(p.id))) continue;
      seen.add(String(p.id));
      const cName = String(p['console-name'] || ''), pName = String(p['product-name'] || ''), det = detectGame(cName);
      if (gk !== 'all' && gk !== 'other' && gameKey(det) !== gk) continue;
      if (gk === 'all' && !det) continue;
      const il = detectLang(cName, pName);
      if (lang !== 'ALL' && il !== lang) continue;
      const loose = Number(p['loose-price'] || 0), graded = Number(p['graded-price'] || 0);
      const priceUsd = loose > 0 ? Number((loose / 100).toFixed(2)) : 0;
      const gradedUsd = graded > 0 ? Number((graded / 100).toFixed(2)) : 0;
      const numM = /#([A-Za-z0-9\-\/]+)/.exec(pName);
      const setCode = numM ? numM[1] : (cName.replace(/^(Pokemon|Magic|YuGiOh|Yu-Gi-Oh!?|One Piece|Star Wars)\s*/i, '').replace(/Japanese\s*/i, '').slice(0, 18).trim() || 'PC');
      out.push({
        id: String(p.id), name: pName, setName: cName, setCode, game: det || cName || gameRaw,
        lang: il, variant: il + ' · Raw', priceUsd, priceAud: priceUsd > 0 ? Number((priceUsd * fx.rate).toFixed(2)) : 0,
        gradedUsd, gradedAud: gradedUsd > 0 ? Number((gradedUsd * fx.rate).toFixed(2)) : 0,
        pcUrl: 'https://www.pricecharting.com/search-products?type=prices&q=' + encodeURIComponent((pName + ' ' + cName).trim()),
        'product-name': pName, 'console-name': cName, 'loose-price': loose
      });
    }
    return out;
  };

  let items = parse(good);
  if (!items.length && qList[0] !== q) {
    const fb = await pcFetch(token, q);
    if (fb.ok) items = parse([fb]);
  }
  const ql = q.toLowerCase();
  items.sort((a, b) => {
    const ex = (b.name.toLowerCase().startsWith(ql) ? 1 : 0) - (a.name.toLowerCase().startsWith(ql) ? 1 : 0);
    if (ex) return ex;
    const sw = (b.game === 'Star Wars: Unlimited' ? 1 : 0) - (a.game === 'Star Wars: Unlimited' ? 1 : 0);
    if (sw) return sw;
    return (b.priceUsd > 0 ? 1 : 0) - (a.priceUsd > 0 ? 1 : 0);
  });
  const out = items.slice(0, 60);
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({ ok: true, query: q, game: gameRaw, lang, fxRate: Number(fx.rate.toFixed(4)), fxLive: fx.live, count: out.length, items: out, products: out });
};
