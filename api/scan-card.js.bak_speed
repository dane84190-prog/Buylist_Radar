export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!apiKey) return res.status(500).json({ ok: false, error: 'GEMINI_API_KEY not configured' });

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
  }

  const rawB64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  const imageBase64 = rawB64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
  const mimeType = body.mimeType === 'image/png' || body.mimeType === 'image/webp' ? body.mimeType : 'image/jpeg';
  const gameHint = typeof body.gameHint === 'string' ? body.gameHint.slice(0, 40) : '';

  if (!imageBase64 || imageBase64.length < 500) {
    return res.status(400).json({ ok: false, error: 'Missing or empty image' });
  }
  if (imageBase64.length > 4000000) {
    return res.status(413).json({ ok: false, error: 'Image too large' });
  }

  const prompt = [
    'Identify the main trading card visible in this photo.',
    gameHint ? `User selected game hint: ${gameHint}.` : '',
    'If no trading card is clearly visible, set isCard to false and leave other strings empty.',
    'For name, return only the exact printed card title (no HP, attack text, stage labels, or flavour text).',
    'For setCode, return the printed set abbreviation if visible (e.g. SV1, OP05, LOB, MH3), else empty string.',
    'For number, return the collector number as printed (e.g. 004/102, OP05-119, 123), else empty string.',
    'For game, use one of: Pokemon, Magic: The Gathering, Yu-Gi-Oh!, One Piece, Star Wars: Unlimited, Lorcana, Other, Unknown.'
  ].filter(Boolean).join(' ');

  const payload = {
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType, data: imageBase64 } },
        { text: prompt }
      ]
    }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          isCard: { type: 'BOOLEAN' },
          game: { type: 'STRING' },
          name: { type: 'STRING' },
          setCode: { type: 'STRING' },
          number: { type: 'STRING' }
        },
        required: ['isCard', 'game', 'name', 'setCode', 'number']
      },
      maxOutputTokens: 512
    }
  };

  try {
    const upstream = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(payload)
      }
    );

    const raw = await upstream.text();
    let json = {};
    try { json = JSON.parse(raw); } catch {}

    if (!upstream.ok) {
      const msg = (json.error && json.error.message) || `Gemini HTTP ${upstream.status}`;
      return res.status(upstream.status).json({ ok: false, error: msg.slice(0, 180) });
    }

    const parts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
    const textOut = parts.filter(p => p && p.text && !p.thought).map(p => p.text).join('').trim();
    const cleaned = textOut.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    let parsed = null;
    try { parsed = JSON.parse(cleaned); } catch {}
    if (!parsed || typeof parsed !== 'object') {
      return res.status(502).json({ ok: false, error: 'Model returned non-JSON output' });
    }

    return res.status(200).json({
      ok: true,
      isCard: Boolean(parsed.isCard),
      game: String(parsed.game || 'Unknown').trim(),
      name: String(parsed.name || '').trim(),
      setCode: String(parsed.setCode || '').trim(),
      number: String(parsed.number || '').trim()
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: (err && err.message) || 'Upstream request failed' });
  }
}
