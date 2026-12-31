(function () {
  if (window.__auctionRoomLoaded) return;
  window.__auctionRoomLoaded = true;
  const KEY = "br_5min_auctions_v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const save = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} };

  const room = document.createElement("div");
  room.id = "br-auction-room";
  room.style.cssText = "position:fixed;inset:0;z-index:1000000;background:#07070a;color:#fff;display:none;flex-direction:column;font-family:system-ui,sans-serif;";
  room.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #27272a;background:#0d0d12;"><div><div style="font-weight:900;font-size:16px;letter-spacing:0.06em;">🔥 5-MIN AUCTION ROOM</div><div style="font-size:11px;color:#00ff66;">Live Rapid-Fire Lots</div></div><button id="br-ar-close" style="background:#18181b;color:#fff;border:1px solid #3f3f46;border-radius:8px;padding:7px 14px;font-weight:800;font-size:12px;">CLOSE</button></div><div id="br-ar-list" style="flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:12px;"></div>`;
  const mount = () => { if (!document.getElementById("br-auction-room")) document.body.appendChild(room); };
  document.body ? mount() : document.addEventListener("DOMContentLoaded", mount);

  function render() {
    const list = document.getElementById("br-ar-list");
    if (!list) return;
    const now = Date.now(), items = load();
    if (!items.length) {
      list.innerHTML = `<div style="text-align:center;color:#71717a;margin-top:40px;font-size:14px;">No active 5-minute auctions yet.<br>Tap any scanned card and hit <b>Send to Auction</b>.</div>`;
      return;
    }
    list.innerHTML = items.map((it) => {
      const left = Math.max(0, Math.floor((it.endsAt - now) / 1000));
      const m = String(Math.floor(left / 60)).padStart(2, "0"), s = String(left % 60).padStart(2, "0");
      return `<div style="background:#111116;border:1px solid ${left ? "#00ff66" : "#3f3f46"};border-radius:14px;padding:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;"><div><div style="font-weight:900;font-size:16px;">${it.name}</div><div style="font-size:12px;color:#a1a1aa;">${it.set} &middot; Mkt <span style="color:#ff3b7f;font-weight:800;">$${it.market.toFixed(2)}</span></div><div style="margin-top:6px;font-size:13px;font-weight:900;color:#00ff66;">Current Bid: $${it.bid.toFixed(2)}</div></div><div style="text-align:right;flex-shrink:0;"><div style="font-size:18px;font-weight:900;color:${left ? "#facc15" : "#ef4444"};">${left ? m + ":" + s : "ENDED"}</div>${left ? `<button data-bid="${it.id}" style="margin-top:6px;background:#00ff66;color:#000;border:none;border-radius:8px;padding:6px 12px;font-weight:900;font-size:12px;">+$5 BID</button>` : ""}</div></div>`;
    }).join("");
    list.querySelectorAll("[data-bid]").forEach((b) => {
      b.onclick = () => {
        const arr = load(), hit = arr.find((x) => x.id === b.dataset.bid);
        if (hit) { hit.bid = Number((hit.bid + 5).toFixed(2)); save(arr); render(); }
      };
    });
  }

  setInterval(() => { if (room.style.display === "flex") render(); }, 1000);
  room.querySelector("#br-ar-close").onclick = () => { room.style.display = "none"; };

  window.openAuctionRoom = function () { room.style.display = "flex"; render(); };
  window.sendToFiveMinAuction = function (card) {
    const arr = load();
    const mkt = Number(card.market || 0);
    const startBid = Math.max(1, Number((card.buylist || mkt * 0.7 || 5).toFixed(2)));
    arr.unshift({ id: "auc_" + Date.now(), name: card.name, set: card.set, market: mkt, buylist: Number(card.buylist || 0), bid: startBid, endsAt: Date.now() + 5 * 60 * 1000 });
    save(arr);
    window.openAuctionRoom();
  };
})();
