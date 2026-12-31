(function () {
  if (window.__vaultFoilLoaded) return;
  window.__vaultFoilLoaded = true;

  const VAULT_KEY = "buylist_radar_vault_v1";
  const VARIANTS = [
    { label: "Normal", mult: 1.0, color: "#a1a1aa" },
    { label: "Holo", mult: 1.35, color: "#38bdf8" },
    { label: "Rev Holo", mult: 1.2, color: "#c084fc" },
    { label: "Foil", mult: 1.45, color: "#facc15" }
  ];

  const getVault = () => {
    try { return JSON.parse(localStorage.getItem(VAULT_KEY) || "[]"); } catch { return []; }
  };
  const saveVault = (arr) => {
    try { localStorage.setItem(VAULT_KEY, JSON.stringify(arr)); } catch {}
  };

  window.sendCardToVaultSafe = function (card) {
    const v = getVault();
    v.unshift({ ...card, savedAt: Date.now() });
    saveVault(v);
    fetch("/api/vault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ card_id: card.id || card.name, quantity: 1 })
    }).catch(() => {});
  };

  // Sticky "Send All to Vault" bar (sits cleanly above bottom nav)
  const bar = document.createElement("div");
  bar.id = "vs-vault-bar";
  bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:72px;z-index:999;display:none;align-items:center;justify-content:space-between;background:#101014;border:1px solid #00ff66;border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,0.7);";
  bar.innerHTML = `<span id="vs-vault-count" style="color:#fff;font-size:12px;font-weight:800;">0 cards ready</span><button id="vs-send-all-btn" style="background:#00ff66;color:#000;border:none;border-radius:8px;padding:8px 14px;font-size:12px;font-weight:900;text-transform:uppercase;">Send All to Vault</button>`;
  document.body.appendChild(bar);

  function decorateCards() {
    const rows = document.querySelectorAll("[data-card-row], .card-result, .scanned-card");
    bar.style.display = rows.length ? "flex" : "none";
    document.getElementById("vs-vault-count").textContent = rows.length + " scanned card(s)";

    rows.forEach((row) => {
      if (row.dataset.vsWired) return;
      row.dataset.vsWired = "1";

      const txt = row.innerText || "";
      let vIdx = /reverse/i.test(txt) ? 2 : /holo/i.test(txt) ? 1 : /foil/i.test(txt) ? 3 : 0;

      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex;gap:6px;margin-top:6px;align-items:center;";

      const foilBtn = document.createElement("button");
      const updateFoilBtn = () => {
        const v = VARIANTS[vIdx];
        foilBtn.textContent = v.label;
        foilBtn.style.cssText = `background:#18181b;border:1px solid ${v.color};color:${v.color};border-radius:6px;padding:4px 8px;font-size:11px;font-weight:800;`;
        row.dataset.variant = v.label;
      };
      updateFoilBtn();
      foilBtn.onclick = (e) => { e.stopPropagation(); vIdx = (vIdx + 1) % VARIANTS.length; updateFoilBtn(); };

      const vaultBtn = document.createElement("button");
      vaultBtn.textContent = "+ Vault";
      vaultBtn.style.cssText = "background:#00ff66;color:#000;border:none;border-radius:6px;padding:4px 10px;font-size:11px;font-weight:900;";
      vaultBtn.onclick = (e) => {
        e.stopPropagation();
        window.sendCardToVaultSafe({ name: txt.split("\n")[0] || "Card", variant: VARIANTS[vIdx].label });
        vaultBtn.textContent = "In Vault ✓";
        vaultBtn.style.background = "#27272a";
        vaultBtn.style.color = "#00ff66";
      };

      wrap.append(foilBtn, vaultBtn);
      row.appendChild(wrap);
    });
  }

  document.getElementById("vs-send-all-btn").onclick = () => {
    const rows = document.querySelectorAll("[data-card-row], .card-result, .scanned-card");
    rows.forEach((r) => {
      const txt = r.innerText || "";
      window.sendCardToVaultSafe({ name: txt.split("\n")[0] || "Card", variant: r.dataset.variant || "Normal" });
    });
    document.getElementById("vs-send-all-btn").textContent = "Saved to Vault ✓";
    setTimeout(() => { document.getElementById("vs-send-all-btn").textContent = "Send All to Vault"; }, 1800);
  };

  // Crash-proof Clear All: revoke all blob URLs before wiping DOM
  window.safeClearAllScans = function () {
    document.querySelectorAll("img").forEach((img) => {
      if (img.src && img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    });
    if (window.clearBackupQueueMemory) window.clearBackupQueueMemory();
    setTimeout(() => { bar.style.display = "none"; }, 50);
  };

  new MutationObserver(decorateCards).observe(document.body, { childList: true, subtree: true });
  setTimeout(decorateCards, 600);
})();
