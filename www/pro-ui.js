(function () {
  function strip() {
    document.querySelectorAll('div,span,p').forEach(el => {
      if (!el.children.length && /ALIGN CARD NAME HERE/i.test(el.textContent || '')) {
        const box = el.closest('[class*="border-dashed"]');
        if (box && box.id !== 'vs-stage') box.style.setProperty('display', 'none', 'important');
        el.style.setProperty('display', 'none', 'important');
      }
    });
    document.querySelectorAll('#vs-stage [class*="border-dashed"]').forEach(el => {
      el.style.setProperty('display', 'none', 'important');
    });
    const pills = [...document.querySelectorAll('button,a')].filter(el =>
      /5-Min\s*Auctions/i.test(el.textContent || '') && !el.dataset.navTab
    );
    pills.forEach(p => { p.dataset.navTab = '1'; p.style.setProperty('display', 'none', 'important'); });
    if (pills.length && !document.getElementById('nav-tab-auctions')) {
      const ref = [...document.querySelectorAll('nav button,nav a,footer button,[class*="bottom-0"] button')]
        .find(b => /^Sync$/i.test((b.textContent || '').trim()));
      const bar = ref ? ref.parentElement : document.querySelector('nav');
      if (bar) {
        const t = document.createElement('button');
        t.id = 'nav-tab-auctions'; t.type = 'button'; t.dataset.navTab = '1';
        t.textContent = 'Auctions';
        if (ref) t.className = ref.className;
        t.style.cssText = ref
          ? 'color:#34d399;white-space:nowrap;'
          : 'color:#34d399;font-size:11px;font-weight:700;padding:4px 6px;background:transparent;border:none;white-space:nowrap;';
        t.onclick = () => pills[0].click();
        bar.appendChild(t);
      }
    }
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', strip) : strip();
  setTimeout(strip, 400);
  setTimeout(strip, 1200);
})();
