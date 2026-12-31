(function () {
  if (document.getElementById("br-splash")) return;
  const s = document.createElement("div");
  s.id = "br-splash";
  s.style.cssText = "position:fixed;inset:0;z-index:99999;background:#070709;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:opacity 0.6s ease;font-family:system-ui,sans-serif;";
  s.innerHTML = `
    <div style="position:absolute;font-size:18vw;font-weight:900;letter-spacing:0.15em;opacity:0.05;pointer-events:none;">VAPORX</div>
    <div style="width:84px;height:84px;border-radius:50%;border:2px solid #00ff66;display:flex;align-items:center;justify-content:center;box-shadow:0 0 35px rgba(0,255,102,0.4);margin-bottom:18px;">
      <div style="width:42px;height:42px;border-radius:50%;border:1px solid #00ff66;display:flex;align-items:center;justify-content:center;">
        <div style="width:12px;height:12px;border-radius:50%;background:#00ff66;"></div>
      </div>
    </div>
    <div style="font-size:32px;font-weight:900;letter-spacing:0.18em;">BUYLIST <span style="color:#00ff66;">RADAR</span></div>
    <div style="font-size:11px;letter-spacing:0.28em;color:#71717a;margin-top:8px;">VAPORX TECHNOLOGIES PTY LTD</div>
  `;
  document.body.prepend(s);
  setTimeout(() => {
    s.style.opacity = "0";
    setTimeout(() => s.remove(), 650);
  }, 4500);
})();
