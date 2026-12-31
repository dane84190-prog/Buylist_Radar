(function () {
  if (window.__autoSlotsLoaded) return;
  window.__autoSlotsLoaded = true;
  const scanned = [];

  const modal = document.createElement("div");
  modal.id = "br-card-modal";
  modal.style.cssText = "position:fixed;inset:0;z-index:1000001;background:rgba(0,0,0,0.85);display:none;align-items:flex-end;justify-content:center;padding:14px;font-family:system-ui,sans-serif;";
  const mount = () => { if (!document.getElementById("br-card-modal")) document.body.appendChild(modal); };
  document.body ? mount() : document.addEventListener("DOMContentLoaded", mount);

  function openDetail(c) {
    modal.style.display = "flex";
    modal.innerHTML = `<div style="width:100%;max-width:440px;background:#111116;border:2px solid #00ff66;border-radius:18px;padding:18px;color:#fff;"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;"><div><div style="font-size:11px;color:#a1a1aa;font-weight:800;text-transform:uppercase;">${c.tcg}</div><div style="font-size:21px;font-weight:900;margin-top:2px;">${c.name}</div><div style="font-size:13px;color:#a1a1aa;">${c.set}</div></div><button id="br-cm-close" style="background:#27272a;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:800;">✕</button></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0;"><div style="background:#08080b;border:1px solid #27272a;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#a1a1aa;">MARKET PRICE</div><div style="font-size:24px;font-weight:900;color:#ff3b7f;">$${c.market.toFixed(2)}</div></div><div style="background:#08080b;border:1px solid #00ff66;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#a1a1aa;">TOP BUYLIST</div><div style="font-size:24px;font-weight:900;color:#00ff66;">$${c.buylist.toFixed(2)}</div></div></div><div style="display:flex;gap:10px;"><button id="br-cm-auc" style="flex:1;background:#facc15;color:#000;border:none;border-radius:12px;padding:13px;font-weight:900;font-size:13px;text-transform:uppercase;">🔥 Send to 5-Min Auction</button></div></div>`;
    modal.querySelector("#br-cm-close").onclick = () => { modal.style.display = "none"; };
    modal.querySelector("#br-cm-auc").onclick = () => {
      modal.style.display = "none";
      if (window.sendToFiveMinAuction) window.sendToFiveMinAuction(c);
    };
  }

  window.pushAutoBannerCard = function (raw) {
    const c = {
      name: raw.name || raw.cardName || "Unknown Card",
      set: raw.set_name || raw.set || "Detected Set",
      tcg: raw.tcg || "TCG",
      buylist: Number(raw.top_buylist_aud || raw.buylist || 0),
      market: Number(raw.market_price_aud || raw.marketPrice || raw.market_price || raw.market || raw.price || raw.ungraded || raw.loose_price || 0)
    };
    scanned.unshift(c);
    const hud = document.getElementById("br-ah-hud");
    if (!hud) return;
    hud.style.cssText = "position:absolute;left:0;right:0;bottom:0;z-index:2;background:rgba(7,7,10,0.95);border-top:2px solid #00ff66;padding:12px 10px 18px;display:flex;gap:12px;overflow-x:auto;align-items:stretch;";
    hud.innerHTML = scanned.map((item, idx) => `<div data-slot="${idx}" style="min-width:155px;max-width:165px;flex-shrink:0;background:#14141b;border:2px solid #00ff66;border-radius:14px;padding:12px;display:flex;flex-direction:column;justify-content:space-between;cursor:pointer;box-shadow:0 4px 18px rgba(0,255,102,0.22);"><div><div style="font-weight:900;font-size:15px;color:#fff;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.name}</div><div style="font-size:11px;color:#a1a1aa;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.set}</div></div><div style="margin-top:10px;padding-top:8px;border-top:1px solid #27272a;"><div style="color:#00ff66;font-weight:900;font-size:18px;">$${item.buylist.toFixed(2)}</div><div style="color:#ff3b7f;font-weight:800;font-size:12px;">Mkt $${item.market.toFixed(2)}</div><div style="margin-top:6px;font-size:10px;font-weight:900;color:#facc15;text-transform:uppercase;">TAP FOR STATS &amp; AUCTION</div></div></div>`).join("");
    hud.querySelectorAll("[data-slot]").forEach((el) => {
      el.onclick = () => openDetail(scanned[Number(el.dataset.slot)]);
    });
  };
})();
