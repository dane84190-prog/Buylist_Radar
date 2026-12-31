window.__isScanBusy = false;
window.__backupQueue = window.__backupQueue || [];
window.safeScanSnapshot = async function (blob, o = {}) {
  if (!blob) return;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 12000);
  try {
    window.__isScanBusy = true;
    const f = new FormData();
    f.append("file", blob, "scan_" + Date.now() + ".jpg");
    f.append("tcg", o.tcg || "Pokemon");
    f.append("mode", o.mode || "single");
    f.append("grid_type", o.gridType || "auto");
    const r = await fetch(o.endpoint || "/api/scan", { method: "POST", body: f, signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    if (o.onSuccess) o.onSuccess(d);
  } catch (e) {
    window.__backupQueue.push({ id: "retry_" + Date.now(), blob, previewUrl: URL.createObjectURL(blob), tcg: o.tcg, mode: o.mode, gridType: o.gridType });
    if (o.onError) o.onError(e.name === "AbortError" ? "Scan timed out — saved to backup" : "Scan error — saved to backup");
  } finally {
    clearTimeout(tid);
    window.__isScanBusy = false;
  }
};
window.clearBackupQueueMemory = function () {
  while (window.__backupQueue.length) {
    const x = window.__backupQueue.pop();
    if (x && x.previewUrl) URL.revokeObjectURL(x.previewUrl);
  }
};
