window.createLiveCardLocator = function ({ videoEl, overlayEl, onAutoSnap }) {
  const c = document.createElement("canvas");
  c.width = 160; c.height = 120;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  let prev = null, stable = 0, lastSnap = 0, tid = null;
  const setBox = (col, glow) => { if (!overlayEl) return; overlayEl.style.borderColor = col; overlayEl.style.boxShadow = glow; };
  function tick() {
    if (!videoEl || videoEl.readyState < 2) return;
    ctx.drawImage(videoEl, 0, 0, 160, 120);
    const d = ctx.getImageData(30, 15, 100, 90).data, cur = new Uint8Array(9000);
    let edge = 0, mot = 0;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      cur[p] = l;
      if (p > 100) edge += Math.abs(l - cur[p - 1]) + Math.abs(l - cur[p - 100]);
      if (prev) mot += Math.abs(l - prev[p]);
    }
    const avgE = edge / 9000, avgM = prev ? mot / 9000 : 999;
    prev = cur;
    if (Date.now() - lastSnap >= 1600 && avgE >= 22 && avgM <= 14) {
      if (++stable >= 3) {
        setBox("#00ff66", "0 0 24px rgba(0,255,102,0.55)");
        lastSnap = Date.now(); stable = 0;
        if (onAutoSnap && !window.__isScanBusy) onAutoSnap();
      } else setBox("#facc15", "0 0 14px rgba(250,204,21,0.35)");
    } else { stable = 0; setBox("rgba(255,255,255,0.5)", "none"); }
  }
  return {
    start() { if (!tid) { prev = null; stable = 0; tid = setInterval(tick, 120); } },
    stop() { clearInterval(tid); tid = null; prev = null; setBox("rgba(255,255,255,0.5)", "none"); }
  };
};
