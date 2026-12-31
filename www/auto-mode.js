(function () {
  if (window.__autoHuntLoaded) return;
  window.__autoHuntLoaded = true;
  let stream = null, raf = 0, lastTick = 0, busy = false, lastSnap = 0, prev = null;

  const ping = () => {
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)();
      const o = a.createOscillator(), g = a.createGain();
      o.frequency.setValueAtTime(980, a.currentTime);
      g.gain.setValueAtTime(0.12, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.08);
      o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.09);
    } catch {}
  };

  const btn = document.createElement("button");
  btn.id = "br-auto-btn"; btn.textContent = "⚡ AUTO HUNT";
  btn.style.cssText = "position:fixed;bottom:88px;right:14px;z-index:999999;background:#00ff66;color:#000;border:none;border-radius:999px;padding:7px 14px;font:900 11px system-ui;letter-spacing:0.06em;box-shadow:0 0 18px rgba(0,255,102,0.55);";

  const ov = document.createElement("div");
  ov.id = "br-auto-ov";
  ov.style.cssText = "position:fixed;inset:0;z-index:9999;background:#000;display:none;flex-direction:column;font-family:system-ui,sans-serif;";
  ov.innerHTML = `<video id="br-ah-vid" playsinline muted style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"></video><div id="br-ah-box" style="position:absolute;border:3px solid rgba(255,255,255,0.35);border-radius:12px;transition:all 0.07s linear;pointer-events:none;left:20%;top:18%;width:60%;height:54%;"></div><div style="position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;padding:12px;background:linear-gradient(#000c,transparent);"><span id="br-ah-stat" style="color:#00ff66;font-weight:900;font-size:12px;">⚡ LIGHTNING HUNT</span><button id="br-ah-close" style="background:#18181b;color:#fff;border:1px solid #3f3f46;border-radius:8px;padding:6px 12px;font-weight:800;font-size:12px;">EXIT</button></div><div id="br-ah-hud" style="position:absolute;left:12px;right:12px;bottom:16px;z-index:2;background:#09090cf0;border:1px solid #00ff66;border-radius:14px;padding:12px;color:#fff;display:none;"></div>`;
  const mount = () => { if (!document.getElementById("br-auto-btn")) document.body.append(btn, ov); };
  document.body ? mount() : document.addEventListener("DOMContentLoaded", mount);
  const c = document.createElement("canvas"); c.width = 80; c.height = 60;
  const ctx = c.getContext("2d", { willReadFrequently: true });

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (ts - lastTick < 60 || busy) return;
    lastTick = ts;
    const vid = document.getElementById("br-ah-vid");
    const box = document.getElementById("br-ah-box");
    const stat = document.getElementById("br-ah-stat");
    if (!vid || vid.readyState < 2) return;
    ctx.drawImage(vid, 0, 0, 80, 60);
    const d = ctx.getImageData(0, 0, 80, 60).data, cur = new Uint8Array(4800);
    let minX = 80, maxX = 0, minY = 60, maxY = 0, hits = 0, mot = 0;
    for (let y = 0; y < 60; y++) {
      for (let x = 0; x < 80; x++) {
        const p = y * 80 + x, i = p * 4;
        const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        cur[p] = l;
        if (y > 2 && x > 2 && y < 57 && x < 77) {
          if (Math.abs(l - cur[p - 1]) + Math.abs(l - cur[p - 80]) > 34) {
            hits++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
        if (prev) mot += Math.abs(l - prev[p]);
      }
    }
    const avgMot = prev ? mot / 4800 : 99; prev = cur;
    if (hits > 95 && maxX - minX > 14 && maxY - minY > 18) {
      const rx = minX / 80, ry = minY / 60, rw = (maxX - minX) / 80, rh = (maxY - minY) / 60;
      box.style.left = (rx * 100) + "%"; box.style.top = (ry * 100) + "%";
      box.style.width = (rw * 100) + "%"; box.style.height = (rh * 100) + "%";
      if (avgMot < 18 && Date.now() - lastSnap > 700) {
        box.style.borderColor = "#00ff66"; box.style.boxShadow = "0 0 28px #00ff66";
        stat.textContent = "⚡ LOCKED"; lastSnap = Date.now(); ping();
        fireScan(vid, { rx, ry, rw, rh });
      }
    } else {
      box.style.borderColor = "rgba(255,255,255,0.35)"; box.style.boxShadow = "none";
      stat.textContent = "⚡ LIGHTNING HUNT";
    }
  }
  const c = document.createElement("canvas"); c.width = 80; c.height = 60;
  const ctx = c.getContext("2d", { willReadFrequently: true });

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (ts - lastTick < 60 || busy) return;
    lastTick = ts;
    const vid = document.getElementById("br-ah-vid");
    const box = document.getElementById("br-ah-box");
    const stat = document.getElementById("br-ah-stat");
    if (!vid || vid.readyState < 2) return;
    ctx.drawImage(vid, 0, 0, 80, 60);
    const d = ctx.getImageData(0, 0, 80, 60).data, cur = new Uint8Array(4800);
    let minX = 80, maxX = 0, minY = 60, maxY = 0, hits = 0, mot = 0;
    for (let y = 0; y < 60; y++) {
      for (let x = 0; x < 80; x++) {
        const p = y * 80 + x, i = p * 4;
        const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        cur[p] = l;
        if (y > 2 && x > 2 && y < 57 && x < 77) {
          if (Math.abs(l - cur[p - 1]) + Math.abs(l - cur[p - 80]) > 34) {
            hits++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
        if (prev) mot += Math.abs(l - prev[p]);
      }
    }
    const avgMot = prev ? mot / 4800 : 99; prev = cur;
    if (hits > 95 && maxX - minX > 14 && maxY - minY > 18) {
      const rx = minX / 80, ry = minY / 60, rw = (maxX - minX) / 80, rh = (maxY - minY) / 60;
      box.style.left = (rx * 100) + "%"; box.style.top = (ry * 100) + "%";
      box.style.width = (rw * 100) + "%"; box.style.height = (rh * 100) + "%";
      if (avgMot < 18 && Date.now() - lastSnap > 700) {
        box.style.borderColor = "#00ff66"; box.style.boxShadow = "0 0 28px #00ff66";
        stat.textContent = "⚡ LOCKED"; lastSnap = Date.now(); ping();
        fireScan(vid, { rx, ry, rw, rh });
      }
    } else {
      box.style.borderColor = "rgba(255,255,255,0.35)"; box.style.boxShadow = "none";
      stat.textContent = "⚡ LIGHTNING HUNT";
    }
  }
  const c = document.createElement("canvas"); c.width = 80; c.height = 60;
  const ctx = c.getContext("2d", { willReadFrequently: true });

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (ts - lastTick < 60 || busy) return;
    lastTick = ts;
    const vid = document.getElementById("br-ah-vid");
    const box = document.getElementById("br-ah-box");
    const stat = document.getElementById("br-ah-stat");
    if (!vid || vid.readyState < 2) return;
    ctx.drawImage(vid, 0, 0, 80, 60);
    const d = ctx.getImageData(0, 0, 80, 60).data, cur = new Uint8Array(4800);
    let minX = 80, maxX = 0, minY = 60, maxY = 0, hits = 0, mot = 0;
    for (let y = 0; y < 60; y++) {
      for (let x = 0; x < 80; x++) {
        const p = y * 80 + x, i = p * 4;
        const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        cur[p] = l;
        if (y > 2 && x > 2 && y < 57 && x < 77) {
          if (Math.abs(l - cur[p - 1]) + Math.abs(l - cur[p - 80]) > 34) {
            hits++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
        if (prev) mot += Math.abs(l - prev[p]);
      }
    }
    const avgMot = prev ? mot / 4800 : 99; prev = cur;
    if (hits > 95 && maxX - minX > 14 && maxY - minY > 18) {
      const rx = minX / 80, ry = minY / 60, rw = (maxX - minX) / 80, rh = (maxY - minY) / 60;
      box.style.left = (rx * 100) + "%"; box.style.top = (ry * 100) + "%";
      box.style.width = (rw * 100) + "%"; box.style.height = (rh * 100) + "%";
      if (avgMot < 18 && Date.now() - lastSnap > 700) {
        box.style.borderColor = "#00ff66"; box.style.boxShadow = "0 0 28px #00ff66";
        stat.textContent = "⚡ LOCKED"; lastSnap = Date.now(); ping();
        fireScan(vid, { rx, ry, rw, rh });
      }
    } else {
      box.style.borderColor = "rgba(255,255,255,0.35)"; box.style.boxShadow = "none";
      stat.textContent = "⚡ LIGHTNING HUNT";
    }
  }
  async function fireScan(vid, r) {
    busy = true;
    const hud = document.getElementById("br-ah-hud"), stat = document.getElementById("br-ah-stat");
    const ctrl = new AbortController(), tid = setTimeout(() => ctrl.abort(), 5000);
    try {
      const vw = vid.videoWidth || 1280, vh = vid.videoHeight || 720;
      const sx = Math.max(0, (r.rx - 0.04) * vw), sy = Math.max(0, (r.ry - 0.04) * vh);
      const sw = Math.min(vw - sx, (r.rw + 0.08) * vw), sh = Math.min(vh - sy, (r.rh + 0.08) * vh);
      const sc = document.createElement("canvas");
      const scale = Math.min(1, 480 / sw);
      sc.width = Math.round(sw * scale); sc.height = Math.round(sh * scale);
      sc.getContext("2d").drawImage(vid, sx, sy, sw, sh, 0, 0, sc.width, sc.height);
      const dataUrl = sc.toDataURL("image/jpeg", 0.62);
      const res = await fetch("/api/scan-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: dataUrl, tcg: "All" }),
        signal: ctrl.signal
      });
      const data = await res.json();
      const card = (data.cards && data.cards[0]) || data.card || data;
      if (card && (card.name || card.cardName)) {
        if (window.pushAutoBannerCard) { window.pushAutoBannerCard(card); } else { hud.style.display = "block"; }
        hud.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;"><div><div style="font-weight:900;font-size:15px;">${card.name || card.cardName}</div><div style="font-size:11px;color:#a1a1aa;">${card.set_name || card.set || "Detected"}</div></div><div style="text-align:right;"><div style="color:#00ff66;font-weight:900;font-size:16px;">$${Number(card.top_buylist_aud || card.buylist || 0).toFixed(2)}</div><div style="color:#ff3b7f;font-weight:700;font-size:11px;">Mkt $${Number(card.market_price_aud || card.marketPrice || card.market_price || card.market || card.price || card.ungraded || card.loose_price || 0).toFixed(2)}</div></div></div>`;
        } stat.textContent = "⚡ HIT — NEXT CARD";
      }
    } catch { stat.textContent = "⚡ HUNTING..."; }
    finally { clearTimeout(tid); busy = false; }
  }

  btn.onclick = async () => {
    ov.style.display = "flex";
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const vid = document.getElementById("br-ah-vid");
      vid.srcObject = stream; await vid.play();
      raf = requestAnimationFrame(loop);
    } catch { document.getElementById("br-ah-stat").textContent = "CAMERA PERMISSION NEEDED"; }
  };
  ov.querySelector("#br-ah-close").onclick = () => {
    cancelAnimationFrame(raf); prev = null; busy = false;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    ov.style.display = "none";
  };
})();
