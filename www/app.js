(() => {
  'use strict';

  const STORAGE_KEY = 'buylist_radar_vault_v22';
  const SETTINGS_KEY = 'buylist_radar_settings_v17';
  const NEURAL_DB_NAME = 'buylist_radar_neural_db';
  const NEURAL_STORE = 'vectors';
  const API_TIMEOUT_MS = 5500;
  const AI_MATCH_THRESHOLD = 0.92;
  const AI_MARGIN_MIN = 0.025;

  const CONDITIONS = [
    { key: 'NM', mult: 1.0 },
    { key: 'LP', mult: 0.85 },
    { key: 'MP', mult: 0.7 },
    { key: 'HP', mult: 0.5 },
    { key: 'DMG', mult: 0.3 }
  ];
  const FINISHES = [
    { key: 'Raw', mult: 1.0 },
    { key: 'Holo', mult: 1.25 },
    { key: 'Rev', mult: 1.1 }
  ];

  const NOISE_WORDS = new Set([
    'BASIC', 'STAGE', 'STAGE1', 'STAGE2', 'HP', 'VMAX', 'VSTAR', 'EX', 'GX',
    'TRAINER', 'SUPPORTER', 'ITEM', 'STADIUM', 'TOOL', 'ENERGY', 'SPECIAL',
    'EVOLVES', 'FROM', 'POKEMON', 'POKÉMON', 'CARD', 'RULE', 'BOX', 'ABILITY',
    'WEAKNESS', 'RESISTANCE', 'RETREAT', 'ILLUS', 'NO', 'HT', 'WT', 'LBS'
  ]);

  const AI_SEED_QUERIES = {
    pokemon: ['Pikachu', 'Charizard', 'Mewtwo', 'Eevee', 'Gengar', 'Umbreon', 'Rayquaza', 'Lugia'],
    mtg: ['Lightning Bolt', 'Black Lotus', 'Sol Ring', 'Counterspell', 'Llanowar Elves'],
    yugioh: ['Blue-Eyes', 'Dark Magician', 'Exodia', 'Ash Blossom', 'Red-Eyes'],
    onepiece: ['Luffy', 'Zoro', 'Nami', 'Shanks', 'Law'],
    swu: ['Luke Skywalker', 'Darth Vader', 'Boba Fett', 'Han Solo']
  };

  const PLACEHOLDER_IMG =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 168'%3E%3Crect width='120' height='168' rx='10' fill='%2311161d' stroke='%2324303c'/%3E%3Ctext x='60' y='88' text-anchor='middle' fill='%238b9bb0' font-family='sans-serif' font-size='12'%3ENo Image%3C/text%3E%3C/svg%3E";

  const state = {
    mode: 'single',
    zoom: 1,
    minZoom: 1,
    maxZoom: 3,
    voice: true,
    busy: false,
    training: false,
    stream: null,
    aiModel: null,
    aiLoading: false,
    neuralVectors: [],
    ocrWorker: null,
    settings: loadSettings(),
    vault: loadVault(),
    lastCooldownTs: 0,
    audioCtx: null,
    db: null,
    pendingBatch: [],
    autoDetect: false,
    autoTimer: null,
    lastFrameSig: null
  };

  const el = {
    scannerScreen: document.getElementById('scannerScreen'),
    listScreen: document.getElementById('listScreen'),
    video: document.getElementById('video'),
    trackerCanvas: document.getElementById('trackerCanvas'),
    gameSelect: document.getElementById('gameSelect'),
    aiTrainBtn: document.getElementById('aiTrainBtn'),
    findToggleBtn: document.getElementById('findToggleBtn'),
    zoomBtn: document.getElementById('zoomBtn'),
    settingsBtn: document.getElementById('settingsBtn'),
    autoBtn: document.getElementById('autoBtn'),
    voiceBtn: document.getElementById('voiceBtn'),
    findBar: document.getElementById('findBar'),
    findInput: document.getElementById('findInput'),
    findSubmitBtn: document.getElementById('findSubmitBtn'),
    cardFrame: document.getElementById('cardFrame'),
    nameBand: document.getElementById('nameBand'),
    binderGrid: document.getElementById('binderGrid'),
    statusPill: document.getElementById('statusPill'),
    subPill: document.getElementById('subPill'),
    aiBadge: document.getElementById('aiBadge'),
    previewCanvas: document.getElementById('previewCanvas'),
    cropCanvas: document.getElementById('cropCanvas'),
    cardCanvas: document.getElementById('cardCanvas'),
    fullCanvas: document.getElementById('fullCanvas'),
    bottomStrip: document.getElementById('bottomStrip'),
    stripTitle: document.getElementById('stripTitle'),
    stripSub: document.getElementById('stripSub'),
    stripTotal: document.getElementById('stripTotal'),
    stripOffer: document.getElementById('stripOffer'),
    openListBtn: document.getElementById('openListBtn'),
    countVal: document.getElementById('countVal'),
    shutterBtn: document.getElementById('shutterBtn'),
    exportBtn: document.getElementById('exportBtn'),
    backBtn: document.getElementById('backBtn'),
    listExportBtn: document.getElementById('listExportBtn'),
    clearAllBtn: document.getElementById('clearAllBtn'),
    listTotal: document.getElementById('listTotal'),
    listCash: document.getElementById('listCash'),
    listCredit: document.getElementById('listCredit'),
    cashLbl: document.getElementById('cashLbl'),
    creditLbl: document.getElementById('creditLbl'),
    scannedList: document.getElementById('scannedList'),
    pickerModal: document.getElementById('pickerModal'),
    pickerTitle: document.getElementById('pickerTitle'),
    pickerCloseBtn: document.getElementById('pickerCloseBtn'),
    pickerSearchInput: document.getElementById('pickerSearchInput'),
    pickerSearchBtn: document.getElementById('pickerSearchBtn'),
    pickerGrid: document.getElementById('pickerGrid'),
    pickerFooter: document.getElementById('pickerFooter'),
    addAllBatchBtn: document.getElementById('addAllBatchBtn'),
    settingsModal: document.getElementById('settingsModal'),
    settingsCloseBtn: document.getElementById('settingsCloseBtn'),
    settingsSaveBtn: document.getElementById('settingsSaveBtn'),
    geminiKeyInput: document.getElementById('geminiKeyInput'),
    pcKeyInput: document.getElementById('pcKeyInput'),
    cashPctInput: document.getElementById('cashPctInput'),
    creditPctInput: document.getElementById('creditPctInput'),
    fxRateInput: document.getElementById('fxRateInput')
  };

  /* -------------------- Settings & Storage -------------------- */
  function loadSettings() {
    const defaults = { geminiKey: '', pcKey: '', cashPct: 60, creditPct: 75, fxRate: 1.54 };
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return defaults;
      const p = JSON.parse(raw);
      return {
        geminiKey: String(p.geminiKey || '').trim(),
        pcKey: String(p.pcKey || '').trim(),
        cashPct: Math.min(100, Math.max(1, Number(p.cashPct) || 60)),
        creditPct: Math.min(100, Math.max(1, Number(p.creditPct) || 75)),
        fxRate: Math.min(5, Math.max(0.5, Number(p.fxRate) || 1.54))
      };
    } catch {
      return defaults;
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch { /* noop */ }
  }

  function loadVault() {
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('buylist_radar_vault_v21') ||
        localStorage.getItem('buylist_radar_vault_v20') ||
        localStorage.getItem('buylist_radar_vault_v19') ||
        localStorage.getItem('buylist_radar_vault_v18') ||
        localStorage.getItem('buylist_radar_vault_v17') ||
        localStorage.getItem('buylist_radar_vault_v16') ||
        localStorage.getItem('buylist_radar_vault_v15') ||
        localStorage.getItem('buylist_radar_vault_v14') ||
        localStorage.getItem('buylist_radar_vault_v13') ||
        localStorage.getItem('buylist_radar_vault_v12') ||
        localStorage.getItem('buylist_radar_vault_v11');
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.map((c) => ({ ...c, qty: Math.max(1, Number(c.qty) || 1) }));
    } catch {
      return [];
    }
  }

  function saveVault() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.vault));
    } catch {
      setStatus('Storage full — export CSV', 'warn');
    }
  }

  function openNeuralDB() {
    if (!window.indexedDB) return Promise.resolve();
    return new Promise((resolve) => {
      const req = indexedDB.open(NEURAL_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(NEURAL_STORE)) {
          db.createObjectStore(NEURAL_STORE, { keyPath: 'uid' });
        }
      };
      req.onsuccess = () => {
        state.db = req.result;
        loadAllVectors().then(resolve);
      };
      req.onerror = () => resolve();
    });
  }

  function loadAllVectors() {
    if (!state.db) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        const tx = state.db.transaction(NEURAL_STORE, 'readonly');
        const req = tx.objectStore(NEURAL_STORE).getAll();
        req.onsuccess = () => {
          state.neuralVectors = Array.isArray(req.result) ? req.result : [];
          updateAiBadge();
          resolve();
        };
        req.onerror = () => resolve();
      } catch { resolve(); }
    });
  }

  function saveNeuralVector(entry) {
    if (!state.db || !entry || !entry.vec) return;
    try {
      const tx = state.db.transaction(NEURAL_STORE, 'readwrite');
      tx.objectStore(NEURAL_STORE).put(entry);
      const idx = state.neuralVectors.findIndex((v) => v.uid === entry.uid);
      if (idx >= 0) state.neuralVectors[idx] = entry;
      else state.neuralVectors.push(entry);
      updateAiBadge();
    } catch { /* noop */ }
  }

  function updateAiBadge() {
    const modeTag = state.settings.geminiKey ? 'Vision ON' : (state.aiModel ? 'AI ready' : 'AI offline');
    const pcTag = state.settings.pcKey ? ' · PC' : '';
    el.aiBadge.textContent = `${modeTag}${pcTag} · ${state.neuralVectors.length}`;
  }

  /* -------------------- Embedded MobileNet v2 Fallback Bot -------------------- */
  async function loadAiModel() {
    if (state.aiModel || state.aiLoading) return state.aiModel;
    state.aiLoading = true;
    updateAiBadge();
    try {
      for (let i = 0; i < 20 && (!window.tf || !window.mobilenet); i++) {
        await new Promise((r) => setTimeout(r, 250));
      }
      if (!window.mobilenet || !window.tf) throw new Error('MobileNet unavailable');
      state.aiModel = await window.mobilenet.load({ version: 2, alpha: 0.5 });
      state.aiLoading = false;
      updateAiBadge();
      return state.aiModel;
    } catch {
      state.aiLoading = false;
      updateAiBadge();
      return null;
    }
  }

  function normalizeVector(arr) {
    let sumSq = 0;
    for (let i = 0; i < arr.length; i++) sumSq += arr[i] * arr[i];
    const norm = Math.sqrt(sumSq) || 1;
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = arr[i] / norm;
    return Array.from(out);
  }

  function cosineSim(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0;
    for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
    return dot;
  }

  async function embedFromSource(sourceEl) {
    const model = await loadAiModel();
    if (!model || !window.tf) return null;
    const tensor = model.infer(sourceEl, true);
    const data = await tensor.data();
    tensor.dispose();
    return normalizeVector(data);
  }

  function loadImageCors(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });
  }

  async function learnCardArtwork(card) {
    if (!card || !card.image || card.image.startsWith('data:')) return false;
    try {
      const img = await loadImageCors(card.image);
      const vec = await embedFromSource(img);
      if (!vec) return false;
      saveNeuralVector({
        uid: `${card.game}:${card.setCode}:${card.number}:${card.name}`.toLowerCase(),
        name: card.name, game: card.game, setCode: card.setCode,
        setName: card.setName, number: card.number, image: card.image,
        baseAud: card.baseAud, vec, updatedAt: Date.now()
      });
      return true;
    } catch { return false; }
  }

  function findAiMatches(queryVec) {
    if (!queryVec || !state.neuralVectors.length) return [];
    const scored = state.neuralVectors.map((item) => ({
      ...item, score: cosineSim(queryVec, item.vec), aiMatch: true
    }));
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0], second = scored[1];
    const clearMargin = !second || top.score - second.score >= AI_MARGIN_MIN;
    if (top.score >= AI_MATCH_THRESHOLD && clearMargin) {
      return scored.slice(0, 3).filter((x) => x.score >= AI_MATCH_THRESHOLD - 0.04);
    }
    return [];
  }

  async function runAiTrainer() {
    if (state.training) return;
    state.training = true;
    el.aiTrainBtn.classList.add('busy');
    el.aiTrainBtn.textContent = 'AI…';
    try {
      setStatus('Loading MobileNet v2 neural net…', 'ai');
      const model = await loadAiModel();
      if (!model) { setStatus('AI failed to load (check internet)', 'warn'); return; }
      const game = el.gameSelect.value;
      const seeds = AI_SEED_QUERIES[game] || AI_SEED_QUERIES.pokemon;
      let trained = 0;
      for (let i = 0; i < seeds.length; i++) {
        setStatus(`AI+ training ${game}: ${seeds[i]} (${i + 1}/${seeds.length})`, 'ai');
        const cards = await searchCards(seeds[i], game);
        for (const card of cards.slice(0, 3)) {
          if (await learnCardArtwork(card)) trained++;
        }
      }
      setStatus(`AI+ trained ${trained} cards into phone DB`, 'ok');
      beep(1040, 90);
    } finally {
      state.training = false;
      el.aiTrainBtn.classList.remove('busy');
      el.aiTrainBtn.textContent = 'AI+';
      updateAiBadge();
    }
  }

  /* -------------------- Feedback & Pricing Helpers -------------------- */
  function setStatus(text, tone = '') {
    el.statusPill.textContent = text;
    el.statusPill.className = 'status-pill' + (tone ? ` ${tone}` : '');
  }

  function beep(freq = 880, ms = 70) {
    try {
      if (!state.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) state.audioCtx = new AC();
      }
      if (!state.audioCtx) return;
      const osc = state.audioCtx.createOscillator();
      const gain = state.audioCtx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq; gain.gain.value = 0.08;
      osc.connect(gain); gain.connect(state.audioCtx.destination);
      osc.start(); osc.stop(state.audioCtx.currentTime + ms / 1000);
    } catch { /* noop */ }
  }

  function vibrate(pattern = 40) {
    if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* noop */ } }
  }

  function speakCard(name, aud) {
    if (!state.voice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(`${name}, ${aud > 0 ? aud.toFixed(2) + ' dollars' : 'price pending'}`);
      const auVoice = window.speechSynthesis.getVoices().find((v) => /en[-_]AU/i.test(v.lang));
      if (auVoice) utter.voice = auVoice;
      utter.rate = 1.08;
      window.speechSynthesis.speak(utter);
    } catch { /* noop */ }
  }

  function formatAud(val) { return `$${(Number(val) || 0).toFixed(2)}`; }

  function calcUnitValue(item) {
    const c = CONDITIONS.find((x) => x.key === item.condition) || CONDITIONS[0];
    const f = FINISHES.find((x) => x.key === item.finish) || FINISHES[0];
    return Number(item.baseAud || 0) * c.mult * f.mult;
  }

  function calcRowValue(item) {
    return calcUnitValue(item) * Math.max(1, Number(item.qty) || 1);
  }

  /* -------------------- Camera & Crop Math -------------------- */
  function getVideoDisplayBox() {
    const v = el.video;
    const vRect = v.getBoundingClientRect();
    if (!v.videoWidth || !v.videoHeight || !vRect.width || !vRect.height) {
      return { left: vRect.left, top: vRect.top, width: vRect.width, height: vRect.height, scale: 1 };
    }
    // Match CSS object-fit: cover so camera fills the entire screen edge-to-edge
    const coverScale = Math.max(vRect.width / v.videoWidth, vRect.height / v.videoHeight);
    const drawW = v.videoWidth * coverScale;
    const drawH = v.videoHeight * coverScale;
    const left = vRect.left + (vRect.width - drawW) / 2;
    const top = vRect.top + (vRect.height - drawH) / 2;
    return { left, top, width: drawW, height: drawH, scale: coverScale };
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('Camera unavailable — use Find button', 'warn');
      return;
    }
    setStatus('Opening camera…');
    try {
      const candidates = [
        { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false },
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        { video: true, audio: false }
      ];
      let stream = null;
      for (const constraints of candidates) {
        try {
          stream = await Promise.race([
            navigator.mediaDevices.getUserMedia(constraints),
            new Promise((_, rej) => setTimeout(() => rej(new Error('Camera timeout')), 6000))
          ]);
          if (stream) break;
        } catch {
          // Try next lighter constraint set
        }
      }
      if (!stream) throw new Error('No camera stream');
      state.stream = stream;
      el.video.srcObject = stream;
      el.video.play().catch(() => {});

      const onPlaying = () => {
        el.video.removeEventListener('playing', onPlaying);
        setStatus(state.settings.geminiKey ? 'Gemini Vision ready — tap shutter' : 'Ready — tap shutter or add keys in ⚙', 'ok');
        // Apply lowest hardware zoom only AFTER video is actively flowing to avoid Android camera hangs
        setTimeout(() => {
          try {
            const track = stream.getVideoTracks?.()[0];
            if (track && typeof track.getCapabilities === 'function') {
              const caps = track.getCapabilities();
              if (caps && caps.zoom && Number.isFinite(caps.zoom.min)) {
                state.minZoom = Math.max(0.4, Math.round(caps.zoom.min * 10) / 10);
                state.maxZoom = Math.max(state.minZoom, Math.round((caps.zoom.max || 3) * 10) / 10);
                state.zoom = Math.max(state.minZoom, 1);
              }
            }
            applyZoom();
          } catch {}
        }, 350);
      };
      el.video.addEventListener('playing', onPlaying);
      if (el.video.readyState >= 2) onPlaying();
    } catch {
      setStatus('Allow camera permission or use Find', 'warn');
    }
  }

  function applyZoom() {
    const track = state.stream?.getVideoTracks?.()[0];
    if (track && typeof track.getCapabilities === 'function') {
      const caps = track.getCapabilities();
      if (caps && caps.zoom) {
        const target = Math.min(caps.zoom.max, Math.max(caps.zoom.min, state.zoom));
        track.applyConstraints({ advanced: [{ zoom: target }] }).catch(() => {});
        el.video.style.transform = 'scale(1)';
        el.zoomBtn.textContent = `${Math.round(target * 10) / 10}×`;
        return;
      }
    }
    el.video.style.transform = `scale(${state.zoom})`;
    el.zoomBtn.textContent = `${Math.round(state.zoom * 10) / 10}×`;
  }

  function captureFullFrameBase64(maxDim = 1280) {
    const v = el.video;
    if (!v.videoWidth || !v.videoHeight) return null;
    const scale = Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.max(160, Math.round(v.videoWidth * scale));
    const h = Math.max(160, Math.round(v.videoHeight * scale));
    el.fullCanvas.width = w; el.fullCanvas.height = h;
    const ctx = el.fullCanvas.getContext('2d');
    ctx.drawImage(v, 0, 0, w, h);
    const dataUrl = el.fullCanvas.toDataURL('image/jpeg', 0.82);
    return dataUrl.split(',')[1];
  }

  function cropElementToCanvas(targetEl, outCanvas, options = {}) {
    const { maxWidth = 960, enhance = false, preview = false, topBandRatio = 0 } = options;
    const v = el.video;
    if (!v.videoWidth || !v.videoHeight) return { glarePct: 0, ok: false };

    const vRect = v.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    const box = getVideoDisplayBox();

    const cssScale = el.video.style.transform === 'scale(1)' ? 1 : state.zoom;
    const cx = vRect.left + vRect.width / 2;
    const cy = vRect.top + vRect.height / 2;
    const unzoomedLeft = cx + (tRect.left - cx) / cssScale;
    const unzoomedTop = cy + (tRect.top - cy) / cssScale;
    const unzoomedW = tRect.width / cssScale;
    const unzoomedH = tRect.height / cssScale;

    const sx = Math.max(0, (unzoomedLeft - box.left) / box.scale);
    const sy = Math.max(0, (unzoomedTop - box.top) / box.scale);
    const sw = Math.min(v.videoWidth - sx, unzoomedW / box.scale);
    let sh = Math.min(v.videoHeight - sy, unzoomedH / box.scale);
    if (topBandRatio > 0 && topBandRatio < 1) sh = Math.max(12, sh * topBandRatio);
    if (sw <= 4 || sh <= 4) return { glarePct: 0, ok: false };

    const scale = Math.min(2.0, maxWidth / sw);
    outCanvas.width = Math.max(64, Math.round(sw * scale));
    outCanvas.height = Math.max(24, Math.round(sh * scale));
    const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);

    let glarePct = 0;
    if (enhance) {
      const img = ctx.getImageData(0, 0, outCanvas.width, outCanvas.height);
      const d = img.data;
      let blown = 0;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum > 246) blown++;
        const boosted = lum < 125 ? lum * 0.7 : Math.min(255, (lum - 125) * 1.45 + 125);
        d[i] = d[i + 1] = d[i + 2] = boosted;
      }
      ctx.putImageData(img, 0, 0);
      glarePct = Math.round((blown / (d.length / 4)) * 100);
    }

    if (preview) {
      const pCtx = el.previewCanvas.getContext('2d');
      el.previewCanvas.width = 224; el.previewCanvas.height = 56;
      pCtx.drawImage(outCanvas, 0, 0, 224, 56);
    }
    return { glarePct, ok: true };
  }

  /* -------------------- Gemini Flash Vision Multi-Card Scanner -------------------- */
  function mapGameKey(label) {
    const s = String(label || '').toLowerCase();
    if (s.includes('magic') || s.includes('mtg')) return 'mtg';
    if (s.includes('yu-gi') || s.includes('yugi')) return 'yugioh';
    if (s.includes('one piece') || s.includes('optcg')) return 'onepiece';
    if (s.includes('star wars') || s.includes('swu')) return 'swu';
    return 'pokemon';
  }

  async function scanWithGeminiVision() {
    const apiKey = state.settings.geminiKey;
    if (!apiKey) return null;
    const b64 = captureFullFrameBase64(1280);
    if (!b64) throw new Error('Camera frame not ready');

    setStatus('Gemini Vision scanning all cards in frame…', 'ai');
    const prompt =
      'Identify EVERY trading card visible in this photo (up to 9+ cards, sleeves/glare/angles OK). ' +
      'Check artwork, set symbol, edition stamp, and collector number. ' +
      'Return strictly valid JSON array only (no markdown fences) with objects: ' +
      '[{"name":"string","game":"pokemon|mtg|yugioh|onepiece|swu","set_code":"string","set_name":"string","number":"string","variant":"Raw|Holo|Rev","confidence":0.0}]';

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'image/jpeg', data: b64 } }
          ]
        }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Gemini error (${res.status}): ${errTxt.slice(0, 80)}`);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const cleaned = rawText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => x && x.name).slice(0, 9);
  }

  /* -------------------- PriceCharting + Multi-Game Free API Lookup -------------------- */
  async function fetchJson(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function searchPriceCharting(query) {
    const token = state.settings.pcKey;
    if (!token) return [];
    try {
      const q = encodeURIComponent(query);
      const data = await fetchJson(`https://www.pricecharting.com/api/products?t=${encodeURIComponent(token)}&q=${q}`);
      const list = Array.isArray(data?.products) ? data.products : [];
      return list.slice(0, 6).map((p) => {
        const looseCents = Number(p['loose-price'] || p['cib-price'] || 0);
        const usd = looseCents > 0 ? looseCents / 100 : 0;
        return {
          id: String(p.id || query),
          name: p['product-name'] || query,
          game: p['console-name'] || 'TCG',
          setCode: '',
          setName: p['console-name'] || 'PriceCharting',
          number: '',
          image: PLACEHOLDER_IMG,
          baseAud: usd ? Number((usd * state.settings.fxRate).toFixed(2)) : 0,
          source: 'PriceCharting'
        };
      });
    } catch {
      return [];
    }
  }

  async function searchCards(query, game) {
    const q = (query || '').trim();
    if (!q) return [];
    const fx = state.settings.fxRate;
    const enc = encodeURIComponent(q);

    // Try PriceCharting Legendary API first if key is configured
    if (state.settings.pcKey) {
      const pcHits = await searchPriceCharting(q);
      if (pcHits.length) return pcHits;
    }

    try {
      if (game === 'pokemon') {
        const list = await fetchJson(`https://api.tcgdex.net/v2/en/cards?name=${enc}`);
        const top = (Array.isArray(list) ? list : []).slice(0, 6);
        return await Promise.all(
          top.map(async (c) => {
            try {
              const d = await fetchJson(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(c.id)}`);
              const rawUsd = d?.pricing?.tcgplayer?.normal?.marketPrice || d?.pricing?.tcgplayer?.holofoil?.marketPrice || d?.pricing?.cardmarket?.avg || 0;
              return {
                id: d.id, name: d.name || c.name, game: 'Pokémon',
                setCode: (d.set?.id || '').toUpperCase(), setName: d.set?.name || 'Pokémon TCG',
                number: d.localId || '', image: d.image ? `${d.image}/low.webp` : (c.image ? `${c.image}/low.webp` : PLACEHOLDER_IMG),
                baseAud: rawUsd ? Number((rawUsd * fx).toFixed(2)) : 0
              };
            } catch {
              return {
                id: c.id, name: c.name, game: 'Pokémon', setCode: '', setName: 'Pokémon TCG',
                number: c.localId || '', image: c.image ? `${c.image}/low.webp` : PLACEHOLDER_IMG, baseAud: 0
              };
            }
          })
        );
      }

      if (game === 'mtg') {
        const data = await fetchJson(`https://api.scryfall.com/cards/search?q=${enc}&unique=prints`);
        return (data.data || []).slice(0, 6).map((c) => {
          const usd = Number(c.prices?.usd || c.prices?.usd_foil || 0);
          return {
            id: c.id, name: c.name, game: 'MTG',
            setCode: (c.set || '').toUpperCase(), setName: c.set_name || 'Magic: The Gathering',
            number: c.collector_number || '',
            image: c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.normal || PLACEHOLDER_IMG,
            baseAud: usd ? Number((usd * fx).toFixed(2)) : 0
          };
        });
      }

      if (game === 'yugioh') {
        const data = await fetchJson(`https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${enc}`);
        return (data.data || []).slice(0, 6).map((c) => {
          const usd = Number(c.card_prices?.[0]?.tcgplayer_price || 0);
          const firstSet = c.card_sets?.[0];
          return {
            id: String(c.id), name: c.name, game: 'Yu-Gi-Oh!',
            setCode: firstSet?.set_code || '', setName: firstSet?.set_name || 'Yu-Gi-Oh!',
            number: firstSet?.set_code || '',
            image: c.card_images?.[0]?.image_url_small || PLACEHOLDER_IMG,
            baseAud: usd ? Number((usd * fx).toFixed(2)) : 0
          };
        });
      }

      if (game === 'onepiece') {
        const data = await fetchJson(`https://optcgapi.com/api/sets/filtered/?card_name=${enc}`);
        const rows = Array.isArray(data) ? data : (data.data || []);
        return rows.slice(0, 6).map((c) => {
          const usd = Number(c.market_price || c.inventory_price || 0);
          return {
            id: c.card_set_id || c.card_name, name: c.card_name || q, game: 'One Piece',
            setCode: c.set_id || '', setName: c.set_name || 'One Piece TCG',
            number: c.card_set_id || '', image: c.card_image || PLACEHOLDER_IMG,
            baseAud: usd ? Number((usd * fx).toFixed(2)) : 0
          };
        });
      }

      if (game === 'swu') {
        const data = await fetchJson(`https://api.swu-db.com/cards/search?q=${enc}`);
        return (data.data || []).slice(0, 6).map((c) => ({
          id: `${c.Set}-${c.Number}`, name: c.Name + (c.Subtitle ? ` — ${c.Subtitle}` : ''),
          game: 'Star Wars', setCode: c.Set || '', setName: 'Star Wars: Unlimited',
          number: c.Number || '', image: c.FrontArt || PLACEHOLDER_IMG, baseAud: 0
        }));
      }
    } catch { return []; }
    return [];
  }

  /* -------------------- Multi-pass OCR Fallback -------------------- */
  async function getOcrWorker() {
    if (state.ocrWorker) return state.ocrWorker;
    for (let i = 0; i < 20 && !window.Tesseract; i++) await new Promise((r) => setTimeout(r, 250));
    if (!window.Tesseract) throw new Error('OCR engine still loading');
    state.ocrWorker = await window.Tesseract.createWorker('eng');
    return state.ocrWorker;
  }

  function cleanOcrQuery(raw) {
    if (!raw) return '';
    const cleaned = raw.replace(/[^a-zA-Z0-9\s\-/'&]/g, ' ').replace(/\s+/g, ' ').trim();
    const numMatch = cleaned.match(/\b([A-Z]{2,5}\d{1,3}-\d{2,4}|\d{1,4}\/\d{2,4})\b/i);
    if (numMatch) return numMatch[1];
    return cleaned.split(' ').filter((w) => {
      if (w.length < 2) return false;
      const up = w.toUpperCase();
      return !NOISE_WORDS.has(up) && !/^\d+$/.test(w) && !/^(HP\d+|\d+HP)$/i.test(w);
    }).slice(0, 4).join(' ').trim();
  }

  async function runOcrRead(canvas) {
    const worker = await getOcrWorker();
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    let res = await worker.recognize(canvas);
    let raw = (res?.data?.text || '').trim();
    let q = cleanOcrQuery(raw);
    if (q.length >= 3) return { raw, query: q };
    await worker.setParameters({ tessedit_pageseg_mode: '7', preserve_interword_spaces: '1' });
    res = await worker.recognize(canvas);
    raw = (res?.data?.text || '').trim() || raw;
    return { raw, query: cleanOcrQuery(raw) };
  }

  /* -------------------- Scan Orchestration -------------------- */
  async function runBinderMultiScan() {
    const cells = Array.from(el.binderGrid.querySelectorAll('.binder-cell'));
    cells.forEach((c) => c.classList.remove('active-scan', 'hit'));
    const found = [];
    const game = el.gameSelect.value;

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      cell.classList.add('active-scan');
      setStatus(`Multi-scan slot ${i + 1}/9…`, 'ai');

      let matched = null;
      if (state.neuralVectors.length > 0) {
        const cardCrop = cropElementToCanvas(cell, el.cardCanvas, { maxWidth: 280 });
        if (cardCrop.ok) {
          const aiHits = findAiMatches(await embedFromSource(el.cardCanvas));
          if (aiHits.length) matched = { ...aiHits[0], source: `Slot ${i + 1} · AI` };
        }
      }
      if (!matched) {
        const bandCrop = cropElementToCanvas(cell, el.cropCanvas, { maxWidth: 640, enhance: true, preview: true, topBandRatio: 0.22 });
        if (bandCrop.ok) {
          const { raw, query } = await runOcrRead(el.cropCanvas);
          if (raw) el.subPill.textContent = `Slot ${i + 1}: "${raw.replace(/\s+/g, ' ').slice(0, 24)}"`;
          if (query && query.length >= 3) {
            const apiHits = await searchCards(query, game);
            if (apiHits.length) matched = { ...apiHits[0], source: `Slot ${i + 1}` };
          }
        }
      }
      cell.classList.remove('active-scan');
      if (matched) { cell.classList.add('hit'); found.push(matched); }
    }

    if (!found.length) {
      setStatus('No cards identified across 3×3 grid — add Gemini key in ⚙ for pinpoint page reads', 'warn');
      vibrate([30, 40, 30]);
      return;
    }
    state.pendingBatch = found;
    openPicker(`Multi-Scan (${found.length} of 9 found)`, found, true);
    setStatus(`Multi-scan complete: ${found.length} card(s) found`, 'ok');
    beep(1040, 90);
  }

  async function runScan() {
    if (state.busy) return;
    if (state.mode === 'rapid' && Date.now() - state.lastCooldownTs < 1000) return;

    state.busy = true;
    el.shutterBtn.classList.add('busy');
    el.cardFrame.classList.add('scanning');

    try {
      // 1) If Gemini Vision key is configured, run pinpoint single-shot multi-card scan first!
      if (state.settings.geminiKey) {
        const detected = await scanWithGeminiVision();
        if (detected && detected.length) {
          setStatus(`Resolving prices for ${detected.length} card(s)…`, 'ai');
          const resolved = await Promise.all(
            detected.map(async (d) => {
              const gKey = mapGameKey(d.game);
              const q = [d.name, d.number].filter(Boolean).join(' ');
              const hits = await searchCards(q, gKey);
              const best = hits[0] || {
                id: `${gKey}-${d.name}-${d.number || ''}`,
                name: d.name, game: d.game || gKey,
                setCode: d.set_code || '', setName: d.set_name || '',
                number: d.number || '', image: PLACEHOLDER_IMG, baseAud: 0
              };
              return {
                ...best,
                finish: d.variant === 'Holo' || d.variant === 'Rev' ? d.variant : 'Raw',
                source: `Gemini ${Math.round((Number(d.confidence) || 0.9) * 100)}%`
              };
            })
          );
          state.pendingBatch = resolved;
          openPicker(`Vision Found ${resolved.length} Card(s)`, resolved, true);
          setStatus(`Vision found ${resolved.length} card(s)!`, 'ok');
          beep(1040, 90);
          return;
        }
        setStatus('Gemini saw no clear cards — trying local scan…', 'warn');
      }

      // 2) Binder 3x3 sequential multi-scan
      if (state.mode === 'binder') {
        await runBinderMultiScan();
        return;
      }

      // 3) On-device fallback: MobileNet v2 -> 2-pass OCR -> live API lookup
      const cardCrop = cropElementToCanvas(el.cardFrame, el.cardCanvas, { maxWidth: 320 });
      const nameCrop = cropElementToCanvas(el.nameBand, el.cropCanvas, { maxWidth: 960, enhance: true, preview: true });
      if (!nameCrop.ok) { setStatus('Camera not ready — use Find', 'warn'); return; }

      let aiHits = [];
      if (cardCrop.ok && state.neuralVectors.length > 0) {
        setStatus('1/3 Checking AI neural DB…', 'ai');
        aiHits = findAiMatches(await embedFromSource(el.cardCanvas));
        if (aiHits.length && state.mode === 'rapid' && aiHits[0].score >= 0.95) {
          logCard(aiHits[0], `AI ${Math.round(aiHits[0].score * 100)}%`);
          return;
        }
      }

      setStatus(nameCrop.glarePct >= 18 ? `GLARE ${nameCrop.glarePct}% · TILT CARD` : '2/3 Reading card name…', nameCrop.glarePct >= 18 ? 'warn' : '');
      const { raw, query } = await runOcrRead(el.cropCanvas);
      el.subPill.textContent = raw ? `Read: "${raw.replace(/\s+/g, ' ').slice(0, 32)}"` : 'Read: (blank/blurry)';

      let apiHits = [];
      if (query && query.length >= 3) {
        setStatus(`3/3 Searching "${query}"…`);
        apiHits = await searchCards(query, el.gameSelect.value);
      }

      const combined = [...aiHits];
      const seen = new Set(aiHits.map((c) => `${c.game}:${c.name}:${c.number}`.toLowerCase()));
      apiHits.forEach((c) => {
        const key = `${c.game}:${c.name}:${c.number}`.toLowerCase();
        if (!seen.has(key)) combined.push(c);
      });

      if (!combined.length) {
        setStatus(query ? `No match for "${query}" — refine in Find` : 'No clear read — tilt card or add Gemini key in ⚙', 'warn');
        vibrate([30, 40, 30]);
        if (query) openPicker(query, [], false);
        return;
      }

      openPicker(query || 'AI Match', combined.slice(0, 6), false);
      setStatus(`Found ${combined.slice(0, 6).length} match(es)`, 'ok');
    } catch (err) {
      setStatus(err.message || 'Scan failed — try Find', 'warn');
    } finally {
      state.busy = false;
      state.lastCooldownTs = Date.now();
      el.shutterBtn.classList.remove('busy');
      el.cardFrame.classList.remove('scanning');
    }
  }

  /* -------------------- Visual Picker + Duplicate Stacking Vault -------------------- */
  function openPicker(query, cards, isBatch = false) {
    el.pickerTitle.textContent = isBatch ? query : (query ? `Matches: "${query}"` : 'Select Exact Card');
    el.pickerSearchInput.value = (isBatch || query === 'AI Match') ? '' : (query || '');
    el.pickerFooter.classList.toggle('show', Boolean(isBatch && cards.length));
    el.addAllBatchBtn.textContent = `Add All ${cards.length} Cards to Vault`;
    renderPickerGrid(cards);
    el.pickerModal.classList.add('open');
  }
  function closePicker() { el.pickerModal.classList.remove('open'); }

  function renderPickerGrid(cards) {
    el.pickerGrid.innerHTML = '';
    if (!cards.length) {
      el.pickerGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No cards matched. Refine above or check Settings.</div>';
      return;
    }
    cards.forEach((card) => {
      const btn = document.createElement('button');
      btn.className = 'pick-card';
      const badge = card.aiMatch
        ? `<span class="pick-badge">AI ${Math.round(card.score * 100)}%</span>`
        : (card.source ? `<span class="pick-badge">${escapeHtml(card.source)}</span>` : '');
      btn.innerHTML = `
        ${badge}
        <img class="pick-img" src="${escapeAttr(card.image)}" alt="${escapeAttr(card.name)}" loading="lazy" onerror="this.src='${PLACEHOLDER_IMG}'" />
        <div class="pick-body">
          <div class="pick-name">${escapeHtml(card.name)}</div>
          <div class="pick-sub">${escapeHtml(card.setCode || card.game)}${card.number ? ' · #' + escapeHtml(card.number) : ''}</div>
          <div class="pick-price">${card.baseAud > 0 ? formatAud(card.baseAud) + ' AUD' : 'Tap to log'}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        logCard(card, card.source || (card.aiMatch ? 'AI' : 'Picker'));
        learnCardArtwork(card).catch(() => {});
        closePicker();
      });
      el.pickerGrid.appendChild(btn);
    });
  }

  function logCard(card, source = '') {
    const finish = card.finish || 'Raw';
    const condition = 'NM';
    const key = `${card.game}|${card.name}|${card.setCode}|${card.number}|${condition}|${finish}`.toLowerCase();
    const existing = state.vault.find(
      (c) => `${c.game}|${c.name}|${c.setCode}|${c.number}|${c.condition}|${c.finish}`.toLowerCase() === key
    );

    if (existing) {
      existing.qty = (Number(existing.qty) || 1) + 1;
      existing.scannedAt = new Date().toISOString();
    } else {
      state.vault.unshift({
        uid: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        id: card.id, name: card.name, game: card.game,
        setCode: card.setCode, setName: card.setName, number: card.number,
        image: card.image, baseAud: Number(card.baseAud || 0),
        condition, finish, qty: 1, source, scannedAt: new Date().toISOString()
      });
    }

    saveVault();
    updateSummaryUI();
    renderScannedList();
    beep(960, 75);
    vibrate(45);
    speakCard(card.name, Number(card.baseAud || 0));
    setStatus(`Logged: ${card.name}`, 'ok');
  }

  function updateSummaryUI() {
    const market = state.vault.reduce((sum, item) => sum + calcRowValue(item), 0);
    const totalQty = state.vault.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
    const cash = market * (state.settings.cashPct / 100);
    const credit = market * (state.settings.creditPct / 100);

    el.countVal.textContent = String(totalQty);
    el.stripTotal.textContent = formatAud(market);
    el.stripOffer.textContent = `Cash ${formatAud(cash)}`;
    el.listTotal.textContent = formatAud(market);
    el.listCash.textContent = formatAud(cash);
    el.listCredit.textContent = formatAud(credit);
    el.cashLbl.textContent = `Cash ${state.settings.cashPct}%`;
    el.creditLbl.textContent = `Credit ${state.settings.creditPct}%`;

    if (state.vault.length > 0) {
      const latest = state.vault[0];
      el.stripTitle.textContent = `${latest.name}${latest.qty > 1 ? ` ×${latest.qty}` : ''}`;
      el.stripSub.textContent = `${latest.game}${latest.setCode ? ' · ' + latest.setCode : ''} · Tap to open list`;
    } else {
      el.stripTitle.textContent = 'No cards scanned yet';
      el.stripSub.textContent = 'Tap here or green count badge to view list';
    }
  }

  function deleteCard(uid) {
    state.vault = state.vault.filter((c) => c.uid !== uid);
    saveVault(); updateSummaryUI(); renderScannedList(); vibrate(25);
  }
  function adjustQty(uid, delta) {
    const item = state.vault.find((c) => c.uid === uid);
    if (!item) return;
    item.qty = (Number(item.qty) || 1) + delta;
    if (item.qty <= 0) { deleteCard(uid); return; }
    saveVault(); updateSummaryUI(); renderScannedList();
  }
  function cycleCondition(uid) {
    const item = state.vault.find((c) => c.uid === uid);
    if (!item) return;
    item.condition = CONDITIONS[(CONDITIONS.findIndex((x) => x.key === item.condition) + 1) % CONDITIONS.length].key;
    saveVault(); updateSummaryUI(); renderScannedList();
  }
  function cycleFinish(uid) {
    const item = state.vault.find((c) => c.uid === uid);
    if (!item) return;
    item.finish = FINISHES[(FINISHES.findIndex((x) => x.key === item.finish) + 1) % FINISHES.length].key;
    saveVault(); updateSummaryUI(); renderScannedList();
  }

  function renderScannedList() {
    el.scannedList.innerHTML = '';
    if (!state.vault.length) {
      el.scannedList.innerHTML = '<div class="empty-state">No cards scanned yet.<br/><br/>Tap ✕ or swipe any row left to delete.</div>';
      return;
    }
    state.vault.forEach((item) => {
      const wrap = document.createElement('div');
      wrap.className = 'swipe-row';

      const delBg = document.createElement('div');
      delBg.className = 'swipe-delete-bg';
      delBg.textContent = 'DELETE';
      delBg.addEventListener('click', () => deleteCard(item.uid));

      const row = document.createElement('div');
      row.className = 'card-row';
      row.innerHTML = `
        <img class="card-thumb" src="${escapeAttr(item.image)}" alt="${escapeAttr(item.name)}" onerror="this.src='${PLACEHOLDER_IMG}'" />
        <div class="card-meta">
          <div class="card-name">${escapeHtml(item.name)}</div>
          <div class="card-set">${escapeHtml(item.game)}${item.setCode ? ' · ' + escapeHtml(item.setCode) : ''}${item.number ? ' #' + escapeHtml(item.number) : ''}</div>
          <div class="card-toggles">
            <button class="mini-btn cond-btn">${escapeHtml(item.condition)}</button>
            <button class="mini-btn fin-btn">${escapeHtml(item.finish)}</button>
            <button class="mini-btn q-minus">−</button>
            <span style="font-size:0.74rem;font-weight:800;">×${item.qty || 1}</span>
            <button class="mini-btn q-plus">+</button>
          </div>
        </div>
        <div class="card-price">
          <div class="price-aud">${formatAud(calcRowValue(item))}</div>
          <button class="btn-x" title="Delete card">✕</button>
        </div>
      `;
      row.querySelector('.cond-btn').addEventListener('click', (e) => { e.stopPropagation(); cycleCondition(item.uid); });
      row.querySelector('.fin-btn').addEventListener('click', (e) => { e.stopPropagation(); cycleFinish(item.uid); });
      row.querySelector('.q-minus').addEventListener('click', (e) => { e.stopPropagation(); adjustQty(item.uid, -1); });
      row.querySelector('.q-plus').addEventListener('click', (e) => { e.stopPropagation(); adjustQty(item.uid, 1); });
      row.querySelector('.btn-x').addEventListener('click', (e) => { e.stopPropagation(); deleteCard(item.uid); });

      attachSwipeDelete(row, () => deleteCard(item.uid));
      wrap.appendChild(delBg); wrap.appendChild(row);
      el.scannedList.appendChild(wrap);
    });
  }

  function attachSwipeDelete(node, onDelete) {
    let startX = 0, dx = 0, dragging = false;
    node.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX; dx = 0; dragging = true; node.classList.add('dragging');
    }, { passive: true });
    node.addEventListener('touchmove', (e) => {
      if (!dragging) return;
      dx = e.touches[0].clientX - startX;
      node.style.transform = dx < 0 ? `translateX(${Math.max(-140, dx)}px)` : 'translateX(0px)';
    }, { passive: true });
    node.addEventListener('touchend', () => {
      if (!dragging) return;
      dragging = false; node.classList.remove('dragging');
      if (dx <= -95) { node.style.transform = 'translateX(-110%)'; setTimeout(onDelete, 140); }
      else if (dx <= -48) node.style.transform = 'translateX(-88px)';
      else node.style.transform = 'translateX(0px)';
    });
  }

  /* -------------------- CSV Export -------------------- */
  function exportCsv() {
    if (!state.vault.length) { setStatus('Nothing to export yet', 'warn'); return; }
    const headers = ['Name', 'Game', 'Set Code', 'Set Name', 'Number', 'Qty', 'Condition', 'Finish', 'Source', 'Market Unit AUD', 'Market Total AUD', `Cash ${state.settings.cashPct}% AUD`, `Credit ${state.settings.creditPct}% AUD`, 'Scanned At'];
    const lines = [headers.join(',')];
    state.vault.forEach((c) => {
      const mkt = calcRowValue(c);
      const vals = [
        c.name, c.game, c.setCode, c.setName, c.number, c.qty || 1, c.condition, c.finish, c.source || '',
        calcUnitValue(c).toFixed(2), mkt.toFixed(2),
        (mkt * state.settings.cashPct / 100).toFixed(2),
        (mkt * state.settings.creditPct / 100).toFixed(2), c.scannedAt
      ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
      lines.push(vals.join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `buylist_radar_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    setStatus(`Exported ${state.vault.length} line(s) to CSV`, 'ok');
  }

  /* -------------------- Smart Card-Shape 9-Card Tracker -------------------- */
  const tracker = {
    canvas: document.createElement('canvas'),
    ctx: null,
    boxes: [],
    prevCandidates: [],
    lastDetectTs: 0
  };
  tracker.canvas.width = 120;
  tracker.canvas.height = 160;
  tracker.ctx = tracker.canvas.getContext('2d', { willReadFrequently: true });

  function isSkinPixel(r, g, b) {
    // YCbCr skin-tone chrominance band (fast rejection for hands, fingers, toes)
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    return y > 40 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
  }

  function scoreCardCandidate(img, tw, th, x0, y0, w, h, rectFill) {
    // 1. Standard TCG card ratio (63x88mm ≈ 0.716 portrait). Allow slight perspective tilt.
    const ratio = w / Math.max(1, h);
    const portraitRatio = ratio <= 1 ? ratio : 1 / ratio;
    if (portraitRatio < 0.52 || portraitRatio > 0.88) return null;

    // 2. Rectangularity — real cards are solid 4-sided rectangles, not organic blobs
    if (rectFill < 0.62) return null;

    // 3. Reasonable card size on screen (4% to 78% of frame area)
    const areaFrac = (w * h) / (tw * th);
    if (areaFrac < 0.04 || areaFrac > 0.78) return null;

    // 4. Reject skin-dominated interior (fingers, toes, hands)
    const ix0 = Math.max(1, Math.floor(x0 + w * 0.18));
    const ix1 = Math.min(tw - 2, Math.floor(x0 + w * 0.82));
    const iy0 = Math.max(1, Math.floor(y0 + h * 0.18));
    const iy1 = Math.min(th - 2, Math.floor(y0 + h * 0.82));
    let skinCnt = 0, sampleCnt = 0, sumLum = 0, sumLum2 = 0;
    for (let y = iy0; y <= iy1; y += 2) {
      for (let x = ix0; x <= ix1; x += 2) {
        const i = (y * tw + x) * 4;
        const r = img[i], g = img[i + 1], b = img[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        sumLum += lum;
        sumLum2 += lum * lum;
        if (isSkinPixel(r, g, b)) skinCnt++;
        sampleCnt++;
      }
    }
    if (!sampleCnt) return null;
    if (skinCnt / sampleCnt > 0.45) return null;

    // 5. Interior printed detail check (reject flat plain walls / blank paper)
    const mean = sumLum / sampleCnt;
    const std = Math.sqrt(Math.max(0, sumLum2 / sampleCnt - mean * mean));
    if (std < 18) return null;

    // 6. 4-sided crisp card-border edge check
    const lumAt = (x, y) => {
      const cx = Math.max(0, Math.min(tw - 1, Math.round(x)));
      const cy = Math.max(0, Math.min(th - 1, Math.round(y)));
      const i = (cy * tw + cx) * 4;
      return 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
    };
    const edgeBand = (pts) => {
      let strong = 0;
      for (const [x, y, nx, ny] of pts) {
        if (Math.abs(lumAt(x, y) - lumAt(x + nx, y + ny)) >= 14) strong++;
      }
      return pts.length ? strong / pts.length : 0;
    };
    const topPts = [], botPts = [], leftPts = [], rightPts = [];
    for (let x = x0 + w * 0.15; x <= x0 + w * 0.85; x += 3) {
      topPts.push([x, y0, 0, -2]);
      botPts.push([x, y0 + h, 0, 2]);
    }
    for (let y = y0 + h * 0.15; y <= y0 + h * 0.85; y += 3) {
      leftPts.push([x0, y, -2, 0]);
      rightPts.push([x0 + w, y, 2, 0]);
    }
    const sides = [edgeBand(topPts), edgeBand(botPts), edgeBand(leftPts), edgeBand(rightPts)];
    const strongSides = sides.filter((s) => s >= 0.32).length;
    const avgBorder = sides.reduce((a, b) => a + b, 0) / 4;
    if (strongSides < 3 || avgBorder < 0.30) return null;

    // Score how "card-like" this rectangle is (0.0 to 1.0)
    const ratioScore = 1 - Math.abs(portraitRatio - 0.716) / 0.25;
    const conf = Math.max(0.45, Math.min(0.99, ratioScore * 0.35 + rectFill * 0.25 + avgBorder * 0.40));
    return conf;
  }

  function detectCardRectsFromVideo() {
    const v = el.video;
    if (!v.videoWidth || !v.videoHeight) return [];
    const tw = tracker.canvas.width, th = tracker.canvas.height;
    tracker.ctx.drawImage(v, 0, 0, tw, th);
    const img = tracker.ctx.getImageData(0, 0, tw, th).data;

    const cols = 15, rows = 20, cw = tw / cols, ch = th / rows;
    const energy = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        let sum = 0, cnt = 0;
        const yEnd = Math.min(th - 1, Math.floor((r + 1) * ch));
        const xEnd = Math.min(tw - 1, Math.floor((c + 1) * cw));
        for (let y = Math.floor(r * ch); y < yEnd; y++) {
          for (let x = Math.floor(c * cw); x < xEnd; x++) {
            const idx = (y * tw + x) * 4, rgt = idx + 4, dwn = idx + tw * 4;
            const lum = 0.299 * img[idx] + 0.587 * img[idx + 1] + 0.114 * img[idx + 2];
            const lr = 0.299 * img[rgt] + 0.587 * img[rgt + 1] + 0.114 * img[rgt + 2];
            const ld = 0.299 * img[dwn] + 0.587 * img[dwn + 1] + 0.114 * img[dwn + 2];
            sum += Math.abs(lum - lr) + Math.abs(lum - ld);
            cnt++;
          }
        }
        row.push(cnt ? sum / cnt : 0);
      }
      energy.push(row);
    }

    const flat = energy.flat();
    const avg = flat.reduce((a, b) => a + b, 0) / flat.length;
    const thresh = Math.max(18, avg * 1.32);
    const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
    const candidates = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (visited[r][c] || energy[r][c] < thresh) continue;
        const q = [[r, c]];
        visited[r][c] = true;
        let minR = r, maxR = r, minC = c, maxC = c, cells = 0;
        while (q.length) {
          const [cr, cc] = q.pop();
          cells++;
          if (cr < minR) minR = cr; if (cr > maxR) maxR = cr;
          if (cc < minC) minC = cc; if (cc > maxC) maxC = cc;
          for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nr = cr + dr, nc = cc + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc] && energy[nr][nc] >= thresh) {
              visited[nr][nc] = true;
              q.push([nr, nc]);
            }
          }
        }
        const bCols = maxC - minC + 1;
        const bRows = maxR - minR + 1;
        const rectFill = cells / (bCols * bRows);
        const x0 = minC * cw, y0 = minR * ch, w = bCols * cw, h = bRows * ch;
        const conf = scoreCardCandidate(img, tw, th, x0, y0, w, h, rectFill);
        if (conf !== null) {
          candidates.push({ x: minC / cols, y: minR / rows, w: bCols / cols, h: bRows / rows, conf });
        }
      }
    }

    candidates.sort((a, b) => b.conf - a.conf);
    // 2-frame stability check so stray flicker never flashes a green box
    const confirmed = candidates.filter((cand) =>
      tracker.prevCandidates.some((prev) =>
        Math.abs((cand.x + cand.w / 2) - (prev.x + prev.w / 2)) < 0.12 &&
        Math.abs((cand.y + cand.h / 2) - (prev.y + prev.h / 2)) < 0.12
      )
    );
    tracker.prevCandidates = candidates.slice(0, 12);
    return confirmed.slice(0, 9);
  }

  function drawCornerBrackets(ctx, x, y, w, h, color, lineW = 3, label = '') {
    const corner = Math.max(14, Math.min(w, h) * 0.22);
    ctx.strokeStyle = color; ctx.lineWidth = lineW; ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(x, y + corner); ctx.lineTo(x, y); ctx.lineTo(x + corner, y);
    ctx.moveTo(x + w - corner, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + corner);
    ctx.moveTo(x + w, y + h - corner); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - corner, y + h);
    ctx.moveTo(x + corner, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - corner);
    ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(57, 255, 20, 0.06)'; ctx.fillRect(x, y, w, h);
    if (label) {
      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(9, 11, 14, 0.82)';
      ctx.fillRect(x + 4, Math.max(2, y - 18), tw + 10, 16);
      ctx.fillStyle = color; ctx.fillText(label, x + 9, Math.max(14, y - 6));
    }
  }

  function renderTrackerLoop(ts) {
    const c = el.trackerCanvas;
    if (c && el.scannerScreen.classList.contains('active')) {
      const rect = c.getBoundingClientRect();
      if (c.width !== Math.round(rect.width) || c.height !== Math.round(rect.height)) {
        c.width = Math.max(1, Math.round(rect.width)); c.height = Math.max(1, Math.round(rect.height));
      }
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      if (el.video.readyState >= 2 && ts - tracker.lastDetectTs > 220) {
        tracker.lastDetectTs = ts;
        const found = detectCardRectsFromVideo();
        tracker.boxes = found.length
          ? found.map((nb, i) => {
              const old = tracker.boxes[i];
              if (!old) return nb;
              return {
                x: old.x + (nb.x - old.x) * 0.30, y: old.y + (nb.y - old.y) * 0.30,
                w: old.w + (nb.w - old.w) * 0.30, h: old.h + (nb.h - old.h) * 0.30, conf: nb.conf
              };
            })
          : [];
      }
      if (tracker.boxes.length && state.mode !== 'binder') {
        const box = getVideoDisplayBox();
        const offX = box.left - rect.left;
        const offY = box.top - rect.top;
        tracker.boxes.forEach((b, i) => {
          drawCornerBrackets(ctx, offX + b.x * box.width, offY + b.y * box.height, b.w * box.width, b.h * box.height,
            i === 0 ? '#39ff14' : '#00e5ff', 3, i === 0 ? `CARD ${Math.round(b.conf * 100)}%` : `CARD ${i + 1}`);
        });
      }
    }
    requestAnimationFrame(renderTrackerLoop);
  }

  /* -------------------- Auto-Detect Stability Watcher -------------------- */
  function computeFrameSig(canvas) {
    try {
      const tmp = document.createElement('canvas'); tmp.width = 16; tmp.height = 16;
      const tCtx = tmp.getContext('2d', { willReadFrequently: true });
      tCtx.drawImage(canvas, 0, 0, 16, 16);
      const d = tCtx.getImageData(0, 0, 16, 16).data;
      const sig = []; let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        sig.push(lum); sum += lum;
      }
      return { sig, avg: sum / sig.length };
    } catch { return null; }
  }
  function sigDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 999;
    let total = 0; for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
    return total / a.length;
  }
  function stopAutoDetect() {
    if (state.autoTimer) { clearInterval(state.autoTimer); state.autoTimer = null; }
    state.autoDetect = false; el.autoBtn.classList.remove('active');
  }
  function startAutoDetect() {
    stopAutoDetect();
    state.autoDetect = true; el.autoBtn.classList.add('active');
    setStatus('AUTO ON — hold card or page steady', 'ok');
    state.autoTimer = setInterval(async () => {
      if (!state.autoDetect || state.busy || el.pickerModal.classList.contains('open') || el.settingsModal.classList.contains('open')) return;
      if (!el.scannerScreen.classList.contains('active') || Date.now() - state.lastCooldownTs < 2400) return;
      const crop = cropElementToCanvas(el.cardFrame, el.cardCanvas, { maxWidth: 160 });
      if (!crop.ok) return;
      const cur = computeFrameSig(el.cardCanvas);
      if (!cur || cur.avg < 22) return;
      const diff = state.lastFrameSig ? sigDiff(state.lastFrameSig, cur.sig) : 999;
      state.lastFrameSig = cur.sig;
      if (diff < 12) await runScan();
    }, 1100);
  }

  /* -------------------- Escaping & Events -------------------- */
  function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function escapeAttr(str) { return escapeHtml(str).replace(/'/g, '&#39;'); }

  function showScreen(name) {
    el.scannerScreen.classList.toggle('active', name === 'scanner');
    el.listScreen.classList.toggle('active', name === 'list');
    if (name === 'list') renderScannedList();
  }

  async function handleManualFind(inputEl) {
    const q = (inputEl.value || '').trim();
    if (!q) return;
    setStatus(`Searching "${q}"…`);
    const results = await searchCards(q, el.gameSelect.value);
    openPicker(q, results, false);
  }

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.mode = btn.dataset.mode;
      const isBinder = state.mode === 'binder';
      el.binderGrid.classList.toggle('show', isBinder);
      el.cardFrame.classList.toggle('binder-mode', isBinder);
      state.zoom = Math.max(state.minZoom || 1, 1); applyZoom();
      setStatus(isBinder ? 'BINDER 3×3: fit up to 9 cards inside grid' : `Mode: ${state.mode.toUpperCase()}`);
    });
  });

  el.aiTrainBtn.addEventListener('click', runAiTrainer);
  el.autoBtn.addEventListener('click', () => {
    if (state.autoDetect) { stopAutoDetect(); setStatus('AUTO off — tap shutter to scan'); }
    else startAutoDetect();
  });
  el.zoomBtn.addEventListener('click', () => {
    const stops = [state.minZoom || 1, 1, 1.5, 2, 3].filter((v, i, a) => v >= (state.minZoom || 1) && v <= Math.max(3, state.minZoom || 1) && a.indexOf(v) === i).sort((a, b) => a - b);
    const idx = stops.findIndex((s) => Math.abs(s - state.zoom) < 0.08);
    state.zoom = stops[(idx + 1) % stops.length];
    applyZoom();
  });
  el.voiceBtn.addEventListener('click', () => {
    state.voice = !state.voice; el.voiceBtn.classList.toggle('active', state.voice);
  });
  el.findToggleBtn.addEventListener('click', () => {
    el.findBar.classList.toggle('open');
    if (el.findBar.classList.contains('open')) el.findInput.focus();
  });
  el.findSubmitBtn.addEventListener('click', () => handleManualFind(el.findInput));
  el.findInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleManualFind(el.findInput); });
  el.pickerSearchBtn.addEventListener('click', () => handleManualFind(el.pickerSearchInput));
  el.pickerSearchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleManualFind(el.pickerSearchInput); });
  el.pickerCloseBtn.addEventListener('click', closePicker);
  el.addAllBatchBtn.addEventListener('click', () => {
    const batch = state.pendingBatch.slice();
    state.pendingBatch = [];
    batch.forEach((card) => { logCard(card, card.source || 'Multi'); learnCardArtwork(card).catch(() => {}); });
    closePicker();
  });

  // Settings Modal
  el.settingsBtn.addEventListener('click', () => {
    el.geminiKeyInput.value = state.settings.geminiKey;
    el.pcKeyInput.value = state.settings.pcKey;
    el.cashPctInput.value = state.settings.cashPct;
    el.creditPctInput.value = state.settings.creditPct;
    el.fxRateInput.value = state.settings.fxRate;
    el.settingsModal.classList.add('open');
  });
  el.settingsCloseBtn.addEventListener('click', () => el.settingsModal.classList.remove('open'));
  el.settingsSaveBtn.addEventListener('click', () => {
    state.settings = {
      geminiKey: el.geminiKeyInput.value.trim(),
      pcKey: el.pcKeyInput.value.trim(),
      cashPct: Math.min(100, Math.max(1, Number(el.cashPctInput.value) || 60)),
      creditPct: Math.min(100, Math.max(1, Number(el.creditPctInput.value) || 75)),
      fxRate: Math.min(5, Math.max(0.5, Number(el.fxRateInput.value) || 1.54))
    };
    saveSettings();
    updateSummaryUI();
    updateAiBadge();
    renderScannedList();
    el.settingsModal.classList.remove('open');
    setStatus('Settings saved', 'ok');
    beep(1020, 60);
  });

  el.shutterBtn.addEventListener('click', runScan);
  el.openListBtn.addEventListener('click', () => showScreen('list'));
  el.bottomStrip.addEventListener('click', () => showScreen('list'));
  el.backBtn.addEventListener('click', () => showScreen('scanner'));
  el.exportBtn.addEventListener('click', exportCsv);
  el.listExportBtn.addEventListener('click', exportCsv);
  el.clearAllBtn.addEventListener('click', () => {
    if (!state.vault.length) return;
    if (!confirm(`Clear all ${state.vault.length} card line(s)?`)) return;
    state.vault = []; saveVault(); updateSummaryUI(); renderScannedList();
  });

  /* -------------------- Boot -------------------- */
  // Automatically remove any old caching Service Workers & stale Cache Storage
  if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister());
    }).catch(() => {});
  }
  if ('caches' in window && caches.keys) {
    caches.keys().then((keys) => {
      keys.forEach((k) => caches.delete(k));
    }).catch(() => {});
  }
  openNeuralDB();
  updateSummaryUI();
  updateAiBadge();
  startCamera();
  requestAnimationFrame(renderTrackerLoop);
  // Lazy-load on-device AI well after camera is running so startup never freezes
  setTimeout(() => {
    if (!state.settings.geminiKey && el.scannerScreen.classList.contains('active')) {
      loadAiModel().catch(() => {});
    }
  }, 6000);
})();
