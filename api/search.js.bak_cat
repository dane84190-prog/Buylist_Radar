export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const q = (req.query.q || '').trim();
  const token = process.env.PRICECHARTING_API_KEY;
  if (!token) return res.status(500).json({ error: 'PRICECHARTING_API_KEY not set in Vercel' });
  if (!q) return res.status(200).json({ products: [] });

  try {
    const r = await fetch(`https://www.pricecharting.com/api/products?t=${encodeURIComponent(token)}&q=${encodeURIComponent(q)}`);
    const data = await r.json();
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}
