/* Studio AI Hub v4.11.0 — Personal Assistant: Voice Control & Location Scheduling
 * Supports Malayalam (ml-IN) & English (en-US) voice commands across every page,
 * GPS + Saved Places location tagging for events/reminders/tasks, and spoken briefings.
 */
(function () {
  'use strict';

  const LOC_KEY = 'studio_ai_current_location';
  const PLACES_KEY = 'studio_ai_saved_places';
  const HISTORY_KEY = 'studio_ai_pa_history';
  const LANG_KEY = 'studio_ai_pa_lang';
  const SPEAK_KEY = 'studio_ai_pa_speak';

  const DEFAULT_PLACES = [
    { id: 'pl_home', name: 'Home', address: 'Home', lat: null, lon: null, icon: '🏠' },
    { id: 'pl_studio', name: 'Studio', address: 'Broadcast Studio', lat: null, lon: null, icon: '🎙️' },
    { id: 'pl_office', name: 'Office', address: 'Office', lat: null, lon: null, icon: '💼' },
    { id: 'pl_hospital', name: 'Hospital', address: 'Metro Malabar Cardiac Centre, Manjeri', lat: null, lon: null, icon: '🏥' }
  ];

  function bridge() {
    return window.StudioAssistantBridge || null;
  }

  function lsGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toLocalInputIso(dateObj) {
    const d = new Date(dateObj.getTime());
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }

  function mapUrlFor(label, lat, lon) {
    if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lat + ',' + lon)}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(label || '').trim())}`;
  }

  function loadPlaces() {
    const p = lsGet(PLACES_KEY, null);
    if (Array.isArray(p) && p.length) return p;
    lsSet(PLACES_KEY, DEFAULT_PLACES);
    return DEFAULT_PLACES.slice();
  }
  function savePlaces(arr) {
    lsSet(PLACES_KEY, arr);
    syncPlacesDatalist();
    renderRemindersHub();
  }

  function getActiveLocation() {
    return lsGet(LOC_KEY, null);
  }
  function setActiveLocation(locObj) {
    if (!locObj) {
      try { localStorage.removeItem(LOC_KEY); } catch {}
    } else {
      lsSet(LOC_KEY, {
        name: String(locObj.name || '').trim(),
        address: String(locObj.address || locObj.name || '').trim(),
        lat: Number.isFinite(Number(locObj.lat)) ? Number(locObj.lat) : null,
        lon: Number.isFinite(Number(locObj.lon)) ? Number(locObj.lon) : null,
        source: locObj.source || 'manual',
        updatedAt: locObj.updatedAt || new Date().toISOString()
      });
    }
    updateLocDisplays();
    renderRemindersHub();
  }

  function loadHistory() {
    const h = lsGet(HISTORY_KEY, []);
    return Array.isArray(h) ? h : [];
  }
  function pushHistory(cmd, summary, ok) {
    const h = loadHistory();
    h.unshift({ cmd, summary, ok: !!ok, ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
    lsSet(HISTORY_KEY, h.slice(0, 8));
  }

  function toast(msg, type) {
    const b = bridge();
    if (b && typeof b.showToast === 'function') b.showToast(msg, type || 'info');
  }

  function speakFeedback(text, forceLang) {
    if (lsGet(SPEAK_KEY, true) === false) return;
    const b = bridge();
    if (!b || typeof b.speakText !== 'function') return;
    const lang = forceLang || (/[ഀ-ൿ]/.test(String(text || '')) ? 'ml-IN' : (lsGet(LANG_KEY, 'ml-IN') || 'ml-IN'));
    try { b.speakText(String(text || ''), lang); } catch {}
  }

  function syncPlacesDatalist() {
    let dl = document.getElementById('pa-places-datalist');
    if (!dl) {
      dl = document.createElement('datalist');
      dl.id = 'pa-places-datalist';
      document.body.appendChild(dl);
    }
    const places = loadPlaces();
    const active = getActiveLocation();
    const seen = new Set();
    const opts = [];
    if (active && active.name) {
      seen.add(active.name.toLowerCase());
      opts.push(`<option value="${esc(active.name)}">${esc(active.address || active.name)}</option>`);
    }
    places.forEach((p) => {
      const k = String(p.name || '').toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k);
      opts.push(`<option value="${esc(p.name)}">${esc(p.address || p.name)}</option>`);
    });
    dl.innerHTML = opts.join('');
    ['rem-location', 'proj-location'].forEach((id) => {
      const inp = document.getElementById(id);
      if (inp) inp.setAttribute('list', 'pa-places-datalist');
    });
  }

  function updateLocDisplays() {
    const loc = getActiveLocation();
    const label = loc ? loc.name : 'Location not set';
    const sub = loc ? (loc.source === 'gps' ? 'GPS' : 'Saved') : 'Tap to detect';
    const pillTxt = document.getElementById('pa-fab-loc-txt');
    if (pillTxt) pillTxt.textContent = loc ? `${label} (${sub})` : 'Set Location';
    const modalLoc = document.getElementById('pa-sheet-loc-label');
    if (modalLoc) modalLoc.textContent = loc ? `${label}${loc.source === 'gps' ? ' · GPS' : ' · Saved'}` : 'Location not detected yet';
    const remOriginBadge = document.getElementById('rem-origin-preview');
    if (remOriginBadge) {
      remOriginBadge.textContent = loc ? `From: ${label}` : 'From: Not set';
    }
  }

  let detectingLoc = false;
  async function detectCurrentLocation(silent) {
    if (detectingLoc) return getActiveLocation();
    if (!navigator.geolocation) {
      if (!silent) toast('GPS geolocation not supported on this device', 'warn');
      return null;
    }
    detectingLoc = true;
    const statusEls = document.querySelectorAll('.pa-gps-status');
    statusEls.forEach((el) => { el.textContent = 'Detecting GPS...'; });

    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 60000
        });
      });
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lon = Number(pos.coords.longitude.toFixed(6));
      let name = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
      let address = name;
      try {
        const res = await fetch(`/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.label) name = data.label;
          if (data && data.fullAddress) address = data.fullAddress;
        }
      } catch {}
      const loc = { name, address, lat, lon, source: 'gps', updatedAt: new Date().toISOString() };
      setActiveLocation(loc);
      if (!silent) toast(`📍 Location set: ${name}`, 'ok');
      return loc;
    } catch (err) {
      const msg = err && err.code === 1
        ? 'Location permission denied — allow location in browser settings'
        : 'Could not detect GPS location';
      if (!silent) toast(msg, 'warn');
      return null;
    } finally {
      detectingLoc = false;
      statusEls.forEach((el) => { el.textContent = ''; });
      updateLocDisplays();
    }
  }

  // --- Natural Language Parser (Malayalam + English) ---
  function extractPriority(text) {
    const t = text.toLowerCase();
    if (/(high\s*priority|urgent|important|asap|critical|അർജന്റ്|പ്രധാന|ഹൈ|ഉടൻ|വേഗം)/.test(t)) return 'HIGH';
    if (/(low\s*priority|later|optional|ലോ|പിന്നീട്)/.test(t)) return 'LOW';
    return 'MEDIUM';
  }

  function extractCategory(text) {
    const t = text.toLowerCase();
    if (/(doctor|hospital|medicine|tablet|blood|lab|tmt|ecg|echo|health|checkup|clinic|sugar|bp|ഡോക്ടർ|ഹോസ്പിറ്റൽ|ആശുപത്രി|മരുന്ന്|ചെക്കപ്പ്|ടെസ്റ്റ്|ഹെൽത്ത്|ഷുഗർ|ബിപി)/.test(t)) return 'Health';
    if (/(news|broadcast|live|bulletin|studio|radio|show|program|ന്യൂസ്|ലൈവ്|ബുള്ളറ്റിൻ|പ്രോഗ്രാം|സ്റ്റുഡിയോ)/.test(t)) return 'Broadcast';
    if (/(meeting|call|zoom|client|interview|appointment|മീറ്റിംഗ്|കോൾ|ഇന്റർവ്യൂ|അപ്പോയിന്റ്മെന്റ്)/.test(t)) return 'Meeting';
    if (/(edit|video|render|backup|project|design|report|work|office|എഡിറ്റ്|വീഡിയോ|ഓഫീസ്|ജോലി|വർക്ക്|പ്രോജക്ട്)/.test(t)) return 'Work';
    return 'Personal';
  }

  function extractRepeat(text) {
    const t = text.toLowerCase();
    if (/(every\s*day|daily|ദിവസവും|എല്ലാ\s*ദിവസവും)/.test(t)) return 'daily';
    if (/(weekdays?|mon.*fri|തിങ്കൾ.*വെള്ളി|പ്രവർത്തി\s*ദിവസം)/.test(t)) return 'weekdays';
    if (/(every\s*week|weekly|ആഴ്ചതോറും|എല്ലാ\s*ആഴ്ചയും)/.test(t)) return 'weekly';
    if (/(every\s*month|monthly|മാസംതോറും|എല്ലാ\s*മാസവും)/.test(t)) return 'monthly';
    return 'none';
  }

  function extractLocationFromText(text) {
    const places = loadPlaces();
    const low = text.toLowerCase();

    // 1. Direct match against saved place names
    for (const p of places) {
      const n = String(p.name || '').trim();
      if (n.length >= 3 && low.includes(n.toLowerCase())) {
        return { location: p.address && p.address !== p.name ? `${p.name} (${p.address})` : p.name, lat: p.lat, lon: p.lon };
      }
    }

    // 2. Common Malayalam location cues
    const mlMap = [
      { re: /(സ്റ്റുഡിയോയിൽ|സ്റ്റുഡിയോ)/, loc: 'Studio' },
      { re: /(വീട്ടിൽ|വീട്)/, loc: 'Home' },
      { re: /(ഓഫീസിൽ|ഓഫീസ്)/, loc: 'Office' },
      { re: /(മെട്രോ\s*മലബാർ|ഹോസ്പിറ്റലിൽ|ആശുപത്രിയിൽ|ക്ലിനിക്കിൽ)/, loc: 'Metro Malabar Cardiac Centre, Manjeri' },
      { re: /(മഞ്ചേരിയിൽ|മഞ്ചേരി)/, loc: 'Manjeri' },
      { re: /(തിരൂരിൽ|തിരൂർ)/, loc: 'Tirur' },
      { re: /(കോഴിക്കോട്|കാലിക്കറ്റ്)/, loc: 'Kozhikode' },
      { re: /(കൊച്ചിയിൽ|കൊച്ചി)/, loc: 'Kochi' },
      { re: /(മലപ്പുറത്ത്|മലപ്പുറം)/, loc: 'Malappuram' },
      { re: /(ഷാർജയിൽ|ഷാർജ)/, loc: 'Sharjah, UAE' },
      { re: /(ദുബായിൽ|ദുബായ്)/, loc: 'Dubai, UAE' }
    ];
    for (const m of mlMap) {
      if (m.re.test(text)) return { location: m.loc, lat: null, lon: null };
    }

    // 3. Explicit English "@ Place" / "at Place" / "in Place" (avoid matching "at 5 pm" or "in 10 minutes")
    const atRe = /\b(?:at|@|location|place|venue)\s+([A-Za-z][A-Za-z0-9\s,.'-]{2,40}?)(?=\s+(?:at|on|tomorrow|today|tonight|in\s+\d|daily|weekly|high|low|priority|for|about|remind|with|note|$)|[.,!?]|$)/i;
    const mAt = text.match(atRe);
    if (mAt) {
      const cand = mAt[1].trim();
      if (!/^\d|^(morning|afternoon|evening|night|noon|midnight|today|tomorrow|home|office)$/i.test(cand)) {
        return { location: cand, lat: null, lon: null };
      }
      if (/^(home|office|studio|hospital)$/i.test(cand)) {
        return { location: cand[0].toUpperCase() + cand.slice(1).toLowerCase(), lat: null, lon: null };
      }
    }
    const inRe = /\bin\s+([A-Z][A-Za-z\s,.'-]{2,32}?)(?=\s+(?:at|on|tomorrow|today|daily|weekly|for|high|low|$)|[.,!?]|$)/;
    const mIn = text.match(inRe);
    if (mIn) {
      const cand = mIn[1].trim();
      if (!/^(morning|afternoon|evening|night|minute|minutes|hour|hours|the|my|a)\b/i.test(cand)) {
        return { location: cand, lat: null, lon: null };
      }
    }
    return null;
  }

  function extractDateTime(text) {
    const now = new Date();
    const d = new Date(now.getTime());
    let hasDate = false;
    let hasTime = false;
    const low = text.toLowerCase();

    // Relative minutes/hours (English + Malayalam)
    const relMin = text.match(/(?:in\s+)?(\d+)\s*(?:minutes?|mins?|മിനിറ്റ്|മിനിറ്റിനുള്ളിൽ|മിനിറ്റിന്|മിനിറ്റിൽ)/i);
    if (relMin && (/\bin\s+\d+\s*(?:min|minute)/i.test(text) || /(മിനിറ്റിനുള്ളിൽ|മിനിറ്റിന്|മിനിറ്റിൽ|after\s+\d+)/i.test(text) || /^\s*\d+\s*min/i.test(text))) {
      d.setMinutes(d.getMinutes() + Math.max(1, Number(relMin[1])));
      return { iso: toLocalInputIso(d), hasExplicit: true, matched: relMin[0] };
    }
    const relHr = text.match(/(?:in\s+)?(\d+)\s*(?:hours?|hrs?|മണിക്കൂർ|മണിക്കൂറിനുള്ളിൽ|മണിക്കൂറിന്|മണിക്കൂറിൽ)/i);
    if (relHr && (/\bin\s+\d+\s*(?:hr|hour)/i.test(text) || /(മണിക്കൂറിനുള്ളിൽ|മണിക്കൂറിന്|മണിക്കൂറിൽ|after\s+\d+)/i.test(text))) {
      d.setHours(d.getHours() + Math.max(1, Number(relHr[1])));
      return { iso: toLocalInputIso(d), hasExplicit: true, matched: relHr[0] };
    }

    // Half an hour
    if (/(half\s*an?\s*hour|അര\s*മണിക്കൂർ)/i.test(low)) {
      d.setMinutes(d.getMinutes() + 30);
      return { iso: toLocalInputIso(d), hasExplicit: true };
    }

    // Day offsets
    if (/(day after tomorrow|മറ്റന്നാൾ)/.test(low)) {
      d.setDate(d.getDate() + 2);
      hasDate = true;
    } else if (/(tomorrow|നാളെ)/.test(low)) {
      d.setDate(d.getDate() + 1);
      hasDate = true;
    } else if (/(today|tonight|ഇന്ന്|ഇന്നത്തെ)/.test(low)) {
      hasDate = true;
    } else {
      const wdays = [
        { idx: 0, re: /(sunday|ഞായർ)/ },
        { idx: 1, re: /(monday|തിങ്കൾ)/ },
        { idx: 2, re: /(tuesday|ചൊവ്വ)/ },
        { idx: 3, re: /(wednesday|ബുധൻ)/ },
        { idx: 4, re: /(thursday|വ്യാഴം)/ },
        { idx: 5, re: /(friday|വെള്ളി)/ },
        { idx: 6, re: /(saturday|ശനി)/ }
      ];
      for (const wd of wdays) {
        if (wd.re.test(low)) {
          let diff = (wd.idx - now.getDay() + 7) % 7;
          if (diff === 0) diff = 7;
          d.setDate(d.getDate() + diff);
          hasDate = true;
          break;
        }
      }
    }

    // Explicit time: "10:30 am", "5 pm", "17:00", "10 മണിക്ക്", "5 മണി"
    let hour = null;
    let min = 0;
    let period = null;

    if (/(morning|രാവിലെ)/.test(low)) period = 'am';
    else if (/(afternoon|ഉച്ചയ്ക്ക്|ഉച്ചക്ക്|ഉച്ച)/.test(low)) period = 'pm';
    else if (/(evening|വൈകിട്ട്|വൈകുന്നേരം|സന്ധ്യയ്ക്ക്)/.test(low)) period = 'pm';
    else if (/(night|tonight|രാത്രി)/.test(low)) period = 'pm';

    const tEn = low.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/);
    const t24 = low.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    const tMl = text.match(/(\d{1,2})(?::(\d{2}))?\s*(?:മണിക്ക്|മണി)/);
    const tAt = low.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/);

    if (tEn) {
      hour = Number(tEn[1]);
      min = Number(tEn[2] || 0);
      const ap = tEn[3].replace(/\./g, '').toLowerCase();
      if (ap === 'pm' && hour < 12) hour += 12;
      if (ap === 'am' && hour === 12) hour = 0;
      hasTime = true;
    } else if (tMl) {
      hour = Number(tMl[1]);
      min = Number(tMl[2] || 0);
      if (period === 'pm' && hour < 12) hour += 12;
      if (period === 'am' && hour === 12) hour = 0;
      hasTime = true;
    } else if (t24) {
      hour = Number(t24[1]);
      min = Number(t24[2] || 0);
      hasTime = true;
    } else if (tAt) {
      hour = Number(tAt[1]);
      min = Number(tAt[2] || 0);
      if (period === 'pm' && hour < 12) hour += 12;
      else if (period === 'am' && hour === 12) hour = 0;
      else if (!period && hour >= 1 && hour <= 7) hour += 12;
      hasTime = true;
    }

    if (hasTime && hour !== null) {
      d.setHours(Math.min(23, Math.max(0, hour)), Math.min(59, Math.max(0, min)), 0, 0);
      if (!hasDate && d.getTime() < now.getTime() - 60000) {
        d.setDate(d.getDate() + 1);
      }
    } else if (hasDate) {
      if (/(morning|രാവിലെ)/.test(low)) d.setHours(9, 0, 0, 0);
      else if (/(afternoon|ഉച്ച)/.test(low)) d.setHours(14, 0, 0, 0);
      else if (/(evening|വൈകിട്ട്|വൈകുന്നേരം)/.test(low)) d.setHours(18, 0, 0, 0);
      else if (/(night|രാത്രി)/.test(low)) d.setHours(20, 0, 0, 0);
      else d.setHours(9, 0, 0, 0);
    } else {
      d.setTime(now.getTime() + 60 * 60 * 1000);
      d.setSeconds(0, 0);
    }

    return { iso: toLocalInputIso(d), hasExplicit: hasDate || hasTime };
  }

  function cleanEventTitle(raw) {
    let t = String(raw || '').trim();
    t = t
      .replace(/^(?:please\s+)?(?:remind\s+me\s+(?:to\s+)?|schedule\s+(?:an?\s+)?(?:event|meeting|reminder)?\s*(?:for|to|about)?\s*|set\s+(?:a\s+)?reminder\s+(?:for|to)?\s*|add\s+(?:a\s+)?(?:reminder|event|schedule)\s+(?:for|to)?\s*)/i, '')
      .replace(/(ഓർമ്മിപ്പിക്കുക|ഓർമിപ്പിക്കുക|റിമൈൻഡർ\s*(?:ചേർക്കുക|സെറ്റ്\s*ചെയ്യുക|വെക്കുക)?|ഷെഡ്യൂൾ\s*(?:ചെയ്യുക|സെറ്റ്\s*ചെയ്യുക)?|ആഡ്\s*ചെയ്യുക|സെറ്റ്\s*ചെയ്യുക)$/g, '')
      .replace(/\b(?:tomorrow|today|tonight|day after tomorrow|daily|weekly|monthly|weekdays?)\b/gi, '')
      .replace(/\bin\s+\d+\s*(?:minutes?|mins?|hours?|hrs?)\b/gi, '')
      .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?\b/gi, '')
      .replace(/\b(high|low|medium)\s*priority\b/gi, '')
      .replace(/\b(?:morning|afternoon|evening|night)\b/gi, '')
      .replace(/(നാളെ|മറ്റന്നാൾ|ഇന്ന്|രാവിലെ|ഉച്ചയ്ക്ക്|വൈകിട്ട്|വൈകുന്നേരം|രാത്രി|ദിവസവും|ആഴ്ചതോറും|മാസംതോറും)/g, '')
      .replace(/\d+\s*(?:മിനിറ്റിനുള്ളിൽ|മിനിറ്റിന്|മിനിറ്റിൽ|മണിക്കൂറിനുള്ളിൽ|മണിക്കൂറിന്|മണിക്കൂറിൽ)/g, '')
      .replace(/\d{1,2}(?::\d{2})?\s*(?:മണിക്ക്|മണി)/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
      .trim();
    return t || String(raw || '').trim();
  }

  function cleanTaskTitle(raw) {
    return String(raw || '')
      .replace(/^(?:please\s+)?(?:add\s+(?:a\s+)?(?:new\s+)?(?:task|project|todo|to-do)\s*[:,-]?\s*|new\s+(?:task|project)\s*[:,-]?\s*|task\s*[:,-]?\s*)/i, '')
      .replace(/^(?:ടാസ്ക്|ജോലി|പ്രോജക്ട്)\s*[:,-]?\s*/i, '')
      .replace(/(ടാസ്ക്\s*(?:ചേർക്കുക|ആഡ്\s*ചെയ്യുക)|ആഡ്\s*ചെയ്യുക|ചേർക്കുക)$/i, '')
      .replace(/\b(high|low|medium)\s*priority\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function detectNavTarget(text) {
    const t = text.toLowerCase();
    if (!/(open|go to|show|switch to|തുറക്കുക|തുറക്കൂ|കാണിക്കുക|പോകുക)/.test(t)) return null;
    if (/(health|medical|tmt|echo|medicine|report|ഹെൽത്ത്|മെഡിക്കൽ|മരുന്ന്|റിപ്പോർട്ട്)/.test(t)) return { tab: 'tools', label: 'My Health' };
    if (/(reminder|schedule|task|calendar|റിമൈൻഡർ|ഷെഡ്യൂൾ|ടാസ്ക്|കലണ്ടർ)/.test(t)) return { tab: 'reminders', label: 'Reminders & Schedule' };
    if (/(assistant|chat|ai|അസിസ്റ്റന്റ്|ചാറ്റ്)/.test(t)) return { tab: 'assistant', label: 'AI Assistant' };
    if (/(camera|webcam|ക്യാമറ)/.test(t)) return { tab: 'camera', label: 'Camera' };
    if (/(ledger|expense|money|debit|credit|കണക്ക്|ചിലവ്|വരുമാനം)/.test(t)) return { tab: 'ledger', label: 'Debit / Credit' };
    if (/(vault|password|aadhaar|aadhar|pan|passport|licen[cs]e|personal\s*details|id\s*card|വാൾട്ട്|പാസ്വേഡ്|ആധാർ|പാൻ|പാസ്‌പോർട്ട്|ലൈസൻസ്|പേഴ്സണൽ)/.test(t)) return { tab: 'vault', label: 'Personal Details & ID Vault' };
    if (/(drive|ഡ്രൈവ്)/.test(t)) return { tab: 'drive', label: 'Google Drive' };
    if (/(mobilebox|pc|remote|മൊബൈൽബോക്സ്|കമ്പ്യൂട്ടർ)/.test(t)) return { tab: 'mobilebox', label: 'MobileBox' };
    if (/(home|dashboard|ഹോം|ഡാഷ്ബോർഡ്)/.test(t)) return { tab: 'dashboard', label: 'Dashboard' };
    return null;
  }

  function buildDailyBriefing() {
    const b = bridge();
    const rems = b ? b.getReminders() : [];
    const projs = b ? b.getProjects() : [];
    const loc = getActiveLocation();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const pending = rems.filter((r) => !r.done);
    const overdue = pending.filter((r) => new Date(r.datetime).getTime() < now.getTime());
    const todayItems = pending.filter((r) => String(r.datetime || '').slice(0, 10) === todayStr);
    const nextItem = pending.slice().sort((a, b2) => new Date(a.datetime) - new Date(b2.datetime))[0] || null;
    const openTasks = projs.filter((p) => (Number(p.pct) || 0) < 100);
    const highTasks = openTasks.filter((p) => p.pr === 'HIGH');
    const lang = lsGet(LANG_KEY, 'ml-IN');

    if (lang === 'ml-IN') {
      const parts = [];
      if (loc) parts.push(`നിലവിലെ ലൊക്കേഷൻ ${loc.name} ആണ്.`);
      parts.push(`ആകെ ${pending.length} പെൻഡിംഗ് ഷെഡ്യൂളുകളും ${openTasks.length} ടാസ്ക്കുകളും ഉണ്ട്.`);
      if (overdue.length) parts.push(`${overdue.length} എണ്ണം സമയം കഴിഞ്ഞതാണ്.`);
      if (todayItems.length) parts.push(`ഇന്ന് ${todayItems.length} ഇവന്റുകൾ ഉണ്ട്.`);
      if (nextItem) {
        const tm = new Date(nextItem.datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        parts.push(`അടുത്തത്: ${nextItem.title} (${tm}${nextItem.location ? ', ' + nextItem.location : ''}).`);
      }
      if (highTasks.length) parts.push(`പ്രധാന ടാസ്ക്: ${highTasks[0].name}.`);
      return parts.join(' ');
    }

    const parts = [];
    if (loc) parts.push(`You are currently at ${loc.name}.`);
    parts.push(`You have ${pending.length} pending schedules and ${openTasks.length} active tasks.`);
    if (overdue.length) parts.push(`${overdue.length} are overdue.`);
    if (todayItems.length) parts.push(`${todayItems.length} scheduled today.`);
    if (nextItem) {
      const tm = new Date(nextItem.datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      parts.push(`Next up: ${nextItem.title} at ${tm}${nextItem.location ? ' at ' + nextItem.location : ''}.`);
    }
    if (highTasks.length) parts.push(`Top priority task: ${highTasks[0].name}.`);
    return parts.join(' ');
  }

  function readBriefing() {
    const text = buildDailyBriefing();
    setSheetResult(text, 'info');
    speakFeedback(text);
    toast('Daily briefing ready', 'info');
  }

  // Undo last created item
  let lastUndo = null;
  function applyUndo() {
    if (!lastUndo) return;
    const b = bridge();
    if (!b) return;
    if (lastUndo.type === 'reminder') {
      b.removeReminderById(lastUndo.id);
      toast('Reminder undone', 'info');
    } else if (lastUndo.type === 'task') {
      b.removeProjectById(lastUndo.id);
      toast('Task undone', 'info');
    }
    lastUndo = null;
    renderRemindersHub();
    updateSheetUndo();
  }
  function updateSheetUndo() {
    const el = document.getElementById('pa-undo-btn');
    if (el) el.classList.toggle('hidden', !lastUndo);
  }

  async function executeVoiceCommand(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    const b = bridge();
    if (!b) {
      toast('App assistant bridge not ready yet', 'warn');
      return;
    }
    const low = text.toLowerCase();
    const isMl = /[ഀ-ൿ]/.test(text);

    // 1. Briefing / next schedule
    if (/(briefing|today'?s?\s*schedule|what'?s?\s*next|my\s*schedule|pending\s*reminders|ഇന്നത്തെ\s*ഷെഡ്യൂൾ|അടുത്ത\s*പ്രോഗ്രാം|ഇന്നത്തെ\s*കാര്യങ്ങൾ|ഷെഡ്യൂൾ\s*പറയൂ|ടാസ്ക്\s*പറയൂ)/.test(low)) {
      const msg = buildDailyBriefing();
      pushHistory(text, 'Daily briefing', true);
      setSheetResult(msg, 'ok');
      speakFeedback(msg);
      renderSheetHistory();
      return;
    }

    // 2. Location check / detect
    if (/(where\s+am\s+i|my\s+location|update\s+location|detect\s+location|gps|എന്റെ\s*ലൊക്കേഷൻ|ലൊക്കേഷൻ\s*അപ്ഡേറ്റ്|ലൊക്കേഷൻ\s*പറയൂ|ഇവിടെ\s*എവിടെയാണ്)/.test(low)) {
      setSheetResult(isMl ? 'ജിപിഎസ് ലൊക്കേഷൻ കണ്ടെത്തുന്നു...' : 'Detecting current GPS location...', 'info');
      const loc = await detectCurrentLocation(false);
      const msg = loc
        ? (isMl ? `നിങ്ങളുടെ നിലവിലെ ലൊക്കേഷൻ ${loc.name} ആണ്. ഇനിയുള്ള ഷെഡ്യൂളുകളിൽ ഇത് ചേർക്കും.` : `Current location set to ${loc.name}.`)
        : (isMl ? 'ലൊക്കേഷൻ കണ്ടെത്താനായില്ല.' : 'Could not detect GPS location.');
      pushHistory(text, msg, !!loc);
      setSheetResult(msg, loc ? 'ok' : 'warn');
      speakFeedback(msg);
      renderSheetHistory();
      return;
    }

    // 3. Set saved place as active scheduling location
    const setLocMatch = low.match(/(?:set\s+location|i\s*am\s*at|scheduling\s+from)\s+(.+)/i);
    if (setLocMatch) {
      const placeName = setLocMatch[1].trim();
      const places = loadPlaces();
      const found = places.find((p) => p.name.toLowerCase() === placeName.toLowerCase());
      const locObj = found
        ? { name: found.name, address: found.address, lat: found.lat, lon: found.lon, source: 'saved' }
        : { name: placeName, address: placeName, lat: null, lon: null, source: 'manual' };
      setActiveLocation(locObj);
      const msg = isMl ? `ലൊക്കേഷൻ ${locObj.name} ആയി സെറ്റ് ചെയ്തു.` : `Scheduling location set to ${locObj.name}.`;
      pushHistory(text, msg, true);
      setSheetResult(msg, 'ok');
      speakFeedback(msg);
      renderSheetHistory();
      return;
    }

    // 3b. Emergency Personal ID Card voice shortcut
    if (/(emergency\s*id|my\s*id\s*card|show\s*(?:my\s*)?id|id\s*card|ഐഡി\s*കാർഡ്|എമർജൻസി\s*ഐഡി)/i.test(text)) {
      b.switchTab('dashboard');
      if (window.EmergencyIdCard && typeof window.EmergencyIdCard.openFullScreen === 'function') {
        window.EmergencyIdCard.openFullScreen();
      }
      const msg = isMl ? 'എമർജൻസി ഐഡി കാർഡ് തുറന്നു.' : 'Opened Emergency Personal ID Card.';
      pushHistory(text, msg, true);
      setSheetResult(msg, 'ok');
      speakFeedback(msg);
      renderSheetHistory();
      return;
    }

    // 4. Navigation commands
    const nav = detectNavTarget(text);
    if (nav) {
      b.switchTab(nav.tab);
      const msg = isMl ? `${nav.label} തുറന്നു.` : `Opened ${nav.label}.`;
      pushHistory(text, msg, true);
      setSheetResult(msg, 'ok');
      speakFeedback(msg);
      renderSheetHistory();
      return;
    }

    // 5. Mark reminder complete
    const doneMatch = text.match(/^(?:mark\s+|complete\s+|done\s+|finish\s+|പൂർത്തിയായി\s+|ചെയ്തു\s+)(.+)/i);
    if (doneMatch) {
      const q = doneMatch[1].replace(/\b(done|complete|completed)\b/gi, '').trim().toLowerCase();
      const target = b.getReminders().find((r) => !r.done && String(r.title || '').toLowerCase().includes(q));
      if (target) {
        b.completeReminderById(target.id);
        const msg = isMl ? `"${target.title}" പൂർത്തിയായതായി രേഖപ്പെടുത്തി.` : `Marked "${target.title}" as completed.`;
        pushHistory(text, msg, true);
        setSheetResult(msg, 'ok');
        speakFeedback(msg);
        renderRemindersHub();
        renderSheetHistory();
        return;
      }
    }

    // 6. Quick Note
    if (/^(note\b|quick\s*note\b|write\s+down\b|കുറിപ്പ്\b)/i.test(text)) {
      const noteTxt = text.replace(/^(?:quick\s*note|note|write\s+down|കുറിപ്പ്)\s*[:,-]?\s*/i, '').trim();
      if (noteTxt) {
        b.appendQuickNote(noteTxt);
        const msg = isMl ? `കുറിപ്പ് സേവ് ചെയ്തു: ${noteTxt}` : `Saved quick note: ${noteTxt}`;
        pushHistory(text, msg, true);
        setSheetResult(msg, 'ok');
        speakFeedback(msg);
        renderSheetHistory();
        return;
      }
    }

    // 7. Add Task / Project (when explicitly says task/project and no explicit time)
    const dtParsed = extractDateTime(text);
    const isTaskCmd = /^(?:add\s+(?:a\s+)?(?:new\s+)?(?:task|project|todo)|new\s+(?:task|project)|task\s*[:,-]|ടാസ്ക്|ജോലി\s*ചേർക്കുക|പ്രോജക്ട്)/i.test(text) && !dtParsed.hasExplicit;
    if (isTaskCmd) {
      const title = cleanTaskTitle(text);
      const priority = extractPriority(text);
      const locInfo = extractLocationFromText(text);
      const activeLoc = getActiveLocation();
      const location = locInfo ? locInfo.location : (activeLoc ? activeLoc.name : '');
      const task = {
        id: 'p_' + Date.now(),
        name: title || text,
        pr: priority,
        pct: 0,
        location,
        scheduledFrom: activeLoc ? activeLoc.name : ''
      };
      b.addProject(task);
      lastUndo = { type: 'task', id: task.id };
      updateSheetUndo();
      const msg = isMl
        ? `ടാസ്ക് ചേർത്തു: ${task.name}${location ? ' (' + location + ')' : ''}`
        : `Task added: ${task.name}${location ? ' · ' + location : ''} (${priority})`;
      pushHistory(text, msg, true);
      setSheetResult(msg, 'ok');
      speakFeedback(msg);
      renderRemindersHub();
      renderSheetHistory();
      return;
    }

    // 8. Default: Schedule Reminder / Event with Time + Location + Priority + Category
    const locInfo = extractLocationFromText(text);
    const activeLoc = getActiveLocation();
    const title = cleanEventTitle(text);
    const category = extractCategory(text);
    const priority = extractPriority(text);
    const repeat = extractRepeat(text);
    const eventLocation = locInfo ? locInfo.location : '';
    const scheduledFrom = activeLoc ? activeLoc.name : '';

    const rem = {
      id: 'r_' + Date.now(),
      title: title || text,
      datetime: dtParsed.iso,
      category,
      priority,
      done: false,
      notified: false,
      location: eventLocation,
      locationLat: locInfo && locInfo.lat != null ? locInfo.lat : null,
      locationLon: locInfo && locInfo.lon != null ? locInfo.lon : null,
      scheduledFrom,
      fromLat: activeLoc && activeLoc.lat != null ? activeLoc.lat : null,
      fromLon: activeLoc && activeLoc.lon != null ? activeLoc.lon : null,
      voiceCreated: true
    };
    if (repeat !== 'none') rem.repeat = repeat;

    b.addReminder(rem);
    b.ensureNotifyPermission();
    lastUndo = { type: 'reminder', id: rem.id };
    updateSheetUndo();

    const dtLabel = new Date(rem.datetime).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const msg = isMl
      ? `ഷെഡ്യൂൾ ചെയ്തു: ${rem.title} — ${dtLabel}${eventLocation ? ' · സ്ഥലം: ' + eventLocation : ''}${scheduledFrom ? ' (From: ' + scheduledFrom + ')' : ''}.`
      : `Scheduled: ${rem.title} for ${dtLabel}${eventLocation ? ' at ' + eventLocation : ''}${scheduledFrom ? ' (from ' + scheduledFrom + ')' : ''}.`;
    pushHistory(text, msg, true);
    setSheetResult(msg, 'ok');
    speakFeedback(msg);
    renderRemindersHub();
    renderSheetHistory();
  }

  // --- Speech Recognition Helper ---
  let activeRec = null;
  let listeningTarget = null;

  function stopListening() {
    if (activeRec) {
      try { activeRec.stop(); } catch {}
      activeRec = null;
    }
    listeningTarget = null;
    updateMicUi(false);
  }

  function updateMicUi(on) {
    const fab = document.getElementById('pa-voice-fab');
    const sheetBtn = document.getElementById('pa-sheet-mic-btn');
    const status = document.getElementById('pa-sheet-status');
    if (fab) {
      fab.classList.toggle('ring-4', on);
      fab.classList.toggle('ring-rose-400/60', on);
      fab.classList.toggle('animate-pulse', on);
    }
    if (sheetBtn) {
      sheetBtn.className = on
        ? 'w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/40 ring-4 ring-rose-400/40 animate-pulse flex items-center justify-center shrink-0 transition'
        : 'w-14 h-14 rounded-full bg-gradient-to-br from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white shadow-lg shadow-cyan-500/30 flex items-center justify-center shrink-0 transition';
    }
    if (status && listeningTarget === 'sheet') {
      status.textContent = on ? 'Listening... Speak task, event, time & location' : 'Tap mic to speak (Malayalam or English)';
    }
  }

  function startListening(mode) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      const msg = 'Voice recognition is not supported in this browser — type your command below instead (Chrome/Edge recommended).';
      setSheetResult(msg, 'warn');
      toast('Use Chrome/Edge for voice input', 'warn');
      return;
    }
    if (activeRec) {
      stopListening();
      return;
    }
    const lang = lsGet(LANG_KEY, 'ml-IN') || 'ml-IN';
    try {
      const rec = new SR();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      activeRec = rec;
      listeningTarget = mode || 'sheet';
      updateMicUi(true);

      let finalTxt = '';
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const piece = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalTxt += piece;
          else interim += piece;
        }
        const preview = (finalTxt + interim).trim();
        const inp = document.getElementById('pa-sheet-input');
        if (inp && mode === 'sheet') inp.value = preview;
        const st = document.getElementById('pa-sheet-status');
        if (st && mode === 'sheet') st.textContent = preview || 'Listening...';
      };

      rec.onerror = (ev) => {
        const err = ev && ev.error ? ev.error : 'error';
        if (err === 'not-allowed') {
          setSheetResult('Microphone permission denied. Allow mic access in browser settings.', 'warn');
        } else if (err === 'no-speech') {
          setSheetResult('No speech detected. Tap the mic and try again.', 'info');
        } else {
          setSheetResult(`Voice error: ${err}. You can type the command below.`, 'warn');
        }
      };

      rec.onend = () => {
        const target = listeningTarget;
        activeRec = null;
        listeningTarget = null;
        updateMicUi(false);
        const text = finalTxt.trim();
        if (!text) return;
        if (target === 'rem-form') {
          fillReminderFormFromVoice(text);
        } else if (target === 'proj-form') {
          fillProjectFormFromVoice(text);
        } else {
          executeVoiceCommand(text);
        }
      };

      rec.start();
    } catch (err) {
      activeRec = null;
      listeningTarget = null;
      updateMicUi(false);
      setSheetResult(`Could not start mic: ${err && err.message ? err.message : 'unavailable'}`, 'warn');
    }
  }

  function fillReminderFormFromVoice(text) {
    const dt = extractDateTime(text);
    const locInfo = extractLocationFromText(text);
    const cat = extractCategory(text);
    const pr = extractPriority(text);
    const rep = extractRepeat(text);
    const title = cleanEventTitle(text);

    const tEl = document.getElementById('rem-title');
    const dEl = document.getElementById('rem-datetime');
    const cEl = document.getElementById('rem-cat');
    const pEl = document.getElementById('rem-priority');
    const rEl = document.getElementById('rem-repeat');
    const lEl = document.getElementById('rem-location');

    if (tEl) tEl.value = title;
    if (dEl) dEl.value = dt.iso;
    if (cEl) cEl.value = cat;
    if (pEl) pEl.value = pr;
    if (rEl) rEl.value = rep;
    if (lEl && locInfo) lEl.value = locInfo.location;

    toast(`Filled from voice: ${title}`, 'ok');
    speakFeedback(/[ഀ-ൿ]/.test(text) ? 'വിവരങ്ങൾ ഫോമിൽ ചേർത്തു. സേവ് ബട്ടൺ അമർത്താം.' : 'Reminder form filled. Tap Add Reminder to save.');
  }

  function fillProjectFormFromVoice(text) {
    const locInfo = extractLocationFromText(text);
    const pr = extractPriority(text);
    const name = cleanTaskTitle(text);
    const nEl = document.getElementById('proj-name');
    const pEl = document.getElementById('proj-priority');
    const lEl = document.getElementById('proj-location');
    if (nEl) nEl.value = name;
    if (pEl) pEl.value = pr;
    if (lEl && locInfo) lEl.value = locInfo.location;
    toast(`Task filled: ${name}`, 'ok');
  }

  // --- Floating Voice Assistant Sheet & FAB ---
  function setSheetResult(msg, tone) {
    const box = document.getElementById('pa-sheet-result');
    if (!box) return;
    const cls = tone === 'ok'
      ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-100'
      : tone === 'warn'
        ? 'border-amber-500/50 bg-amber-950/50 text-amber-100'
        : 'border-cyan-500/40 bg-slate-900/90 text-slate-200';
    box.className = `rounded-xl border p-3 text-xs leading-relaxed ${cls}`;
    box.textContent = msg;
    box.classList.remove('hidden');
  }

  function renderSheetHistory() {
    const el = document.getElementById('pa-sheet-history');
    if (!el) return;
    const h = loadHistory();
    if (!h.length) {
      el.innerHTML = '<div class="text-[11px] text-slate-500">No voice commands yet. Try tapping a suggestion above.</div>';
      return;
    }
    el.innerHTML = h.map((item) => `
      <div class="flex items-start justify-between gap-2 py-1.5 border-b border-slate-800/80 last:border-0 text-[11px]">
        <div class="min-w-0">
          <div class="font-semibold text-white truncate">“${esc(item.cmd)}”</div>
          <div class="text-slate-400 truncate">${esc(item.summary)}</div>
        </div>
        <span class="text-slate-500 shrink-0 tabular-nums">${esc(item.ts)}</span>
      </div>`).join('');
  }

  function buildFloatingUi() {
    if (document.getElementById('pa-voice-fab')) return;

    const fab = document.createElement('button');
    fab.id = 'pa-voice-fab';
    fab.type = 'button';
    fab.title = 'Voice Control Assistant (Alt+V)';
    fab.setAttribute('aria-label', 'Open Voice Control Assistant');
    fab.className = 'fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 h-12 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white shadow-xl shadow-cyan-500/25 border border-white/20 flex items-center gap-2 text-xs font-bold transition';
    fab.innerHTML = `<i data-lucide="mic" class="w-4 h-4 shrink-0"></i><span class="hidden sm:inline">Voice Control</span><span class="sm:hidden">Voice</span>`;
    fab.addEventListener('click', () => openSheet(false));
    document.body.appendChild(fab);

    const sheet = document.createElement('div');
    sheet.id = 'pa-voice-sheet';
    sheet.className = 'hidden fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Personal Assistant Voice Control');
    sheet.innerHTML = `
      <div class="bg-studio-card border border-cyan-500/35 rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h3 class="text-base font-bold text-white flex items-center gap-2">
              <i data-lucide="sparkles" class="w-4 h-4 text-cyan-400"></i>
              Personal Assistant — Voice Control
            </h3>
            <p class="text-[11px] text-slate-400 mt-0.5">ടാസ്ക്കുകൾ, ഇവന്റുകൾ, ലൊക്കേഷൻ എന്നിവ സംസാരിച്ച് സെറ്റ് ചെയ്യാം (Alt+V).</p>
          </div>
          <button type="button" id="pa-sheet-close" class="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="Close">✕</button>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <button type="button" id="pa-sheet-detect-loc" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400 text-cyan-200 transition">
            <span>📍</span>
            <span id="pa-sheet-loc-label">Location not detected yet</span>
            <span class="pa-gps-status text-amber-300"></span>
          </button>
          <div class="flex items-center gap-2">
            <select id="pa-sheet-lang" class="bg-slate-900 border border-slate-700 rounded-xl px-2 py-1 text-[11px] text-white">
              <option value="ml-IN">മലയാളം (ML)</option>
              <option value="en-US">English (EN)</option>
            </select>
            <label class="inline-flex items-center gap-1 text-slate-300 cursor-pointer">
              <input type="checkbox" id="pa-sheet-speak" class="accent-cyan-500" />
              <span>Voice Reply</span>
            </label>
          </div>
        </div>

        <div class="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-4 flex flex-col sm:flex-row items-center gap-4">
          <button type="button" id="pa-sheet-mic-btn" class="w-14 h-14 rounded-full bg-gradient-to-br from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white shadow-lg shadow-cyan-500/30 flex items-center justify-center shrink-0 transition" aria-label="Tap to speak">
            <i data-lucide="mic" class="w-6 h-6"></i>
          </button>
          <div class="flex-1 text-center sm:text-left min-w-0">
            <div id="pa-sheet-status" class="text-sm font-semibold text-white">Tap mic to speak (Malayalam or English)</div>
            <div class="text-[11px] text-slate-400 mt-1">Example: “നാളെ രാവിലെ 10 മണിക്ക് ഹോസ്പിറ്റലിൽ ചെക്കപ്പ്” or “Remind me tomorrow at 5 PM meeting at Studio”</div>
          </div>
        </div>

        <form id="pa-sheet-form" class="flex gap-2">
          <input id="pa-sheet-input" type="text" placeholder="Type or speak command..." class="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500" />
          <button type="submit" class="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shrink-0">Run</button>
        </form>

        <div id="pa-sheet-result" class="hidden"></div>
        <button type="button" id="pa-undo-btn" class="hidden text-xs font-semibold text-amber-300 hover:text-amber-200 underline">Undo last added item</button>

        <div class="flex flex-wrap gap-1.5">
          <button type="button" class="pa-chip px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200" data-cmd="ഇന്നത്തെ ഷെഡ്യൂൾ പറയൂ">ഇന്നത്തെ ഷെഡ്യൂൾ</button>
          <button type="button" class="pa-chip px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200" data-cmd="എന്റെ ലൊക്കേഷൻ പറയൂ">എന്റെ ലൊക്കേഷൻ</button>
          <button type="button" class="pa-chip px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200" data-cmd="നാളെ രാവിലെ 10 മണിക്ക് ഹോസ്പിറ്റലിൽ ചെക്കപ്പ്">നാളെ 10 AM ചെക്കപ്പ്</button>
          <button type="button" class="pa-chip px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200" data-cmd="Remind me in 30 minutes edit news at Studio">30m News Edit</button>
          <button type="button" class="pa-chip px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200" data-cmd="Add task review scripts high priority">Add Task</button>
          <button type="button" class="pa-chip px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200" data-cmd="Open health">Open Health</button>
        </div>

        <div class="border-t border-slate-800 pt-2.5 space-y-1.5">
          <div class="text-[11px] font-semibold text-slate-400">Recent Voice Commands</div>
          <div id="pa-sheet-history" class="max-h-32 overflow-y-auto"></div>
        </div>
      </div>`;
    document.body.appendChild(sheet);

    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) closeSheet();
    });
    sheet.querySelector('#pa-sheet-close')?.addEventListener('click', closeSheet);
    sheet.querySelector('#pa-sheet-mic-btn')?.addEventListener('click', () => startListening('sheet'));
    sheet.querySelector('#pa-sheet-detect-loc')?.addEventListener('click', () => detectCurrentLocation(false));
    sheet.querySelector('#pa-undo-btn')?.addEventListener('click', applyUndo);

    const langSel = sheet.querySelector('#pa-sheet-lang');
    if (langSel) {
      langSel.value = lsGet(LANG_KEY, 'ml-IN') || 'ml-IN';
      langSel.addEventListener('change', () => lsSet(LANG_KEY, langSel.value));
    }
    const speakChk = sheet.querySelector('#pa-sheet-speak');
    if (speakChk) {
      speakChk.checked = lsGet(SPEAK_KEY, true) !== false;
      speakChk.addEventListener('change', () => lsSet(SPEAK_KEY, speakChk.checked));
    }
    sheet.querySelector('#pa-sheet-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('pa-sheet-input');
      const val = inp ? inp.value.trim() : '';
      if (!val) return;
      executeVoiceCommand(val);
      if (inp) inp.value = '';
    });
    sheet.querySelectorAll('.pa-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const cmd = chip.getAttribute('data-cmd') || '';
        const inp = document.getElementById('pa-sheet-input');
        if (inp) inp.value = cmd;
        executeVoiceCommand(cmd);
      });
    });

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch {}
    }
    updateLocDisplays();
    renderSheetHistory();
  }

  function openSheet(autoListen) {
    buildFloatingUi();
    const sheet = document.getElementById('pa-voice-sheet');
    if (!sheet) return;
    sheet.classList.remove('hidden');
    updateLocDisplays();
    renderSheetHistory();
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch {}
    }
    if (autoListen) {
      setTimeout(() => startListening('sheet'), 120);
    }
  }

  function closeSheet() {
    stopListening();
    const sheet = document.getElementById('pa-voice-sheet');
    if (sheet) sheet.classList.add('hidden');
  }

  // --- Reminders & Schedule Hub (Briefing + Current Location + Saved Places) ---
  let placesManagerOpen = false;

  function renderRemindersHub() {
    const mount = document.getElementById('pa-reminders-hub');
    if (!mount) return;
    const b = bridge();
    const rems = b ? b.getReminders() : [];
    const projs = b ? b.getProjects() : [];
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const pending = rems.filter((r) => !r.done);
    const overdue = pending.filter((r) => new Date(r.datetime).getTime() < now.getTime()).length;
    const todayCount = pending.filter((r) => String(r.datetime || '').slice(0, 10) === todayStr).length;
    const highTasks = projs.filter((p) => (Number(p.pct) || 0) < 100 && p.pr === 'HIGH').length;
    const loc = getActiveLocation();
    const places = loadPlaces();

    mount.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div class="lg:col-span-2 rounded-2xl border border-cyan-500/35 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-cyan-950/35 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="text-sm font-bold text-white flex items-center gap-2">
                <i data-lucide="mic" class="w-4 h-4 text-cyan-400"></i>
                Personal Assistant Hub (വോയിസ് &amp; ബ്രീഫിംഗ്)
              </div>
              <p class="text-[11px] text-slate-400 mt-0.5">Speak to schedule reminders, tasks &amp; events with time and location.</p>
            </div>
            <div class="flex items-center gap-2 flex-wrap">
              <button type="button" id="pa-hub-brief-btn" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100">🔊 Briefing</button>
              <button type="button" id="pa-hub-voice-btn" class="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white text-xs font-bold">🎤 Voice Control</button>
            </div>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
            <div class="rounded-xl bg-slate-950/65 border border-slate-800 p-2.5">
              <div class="text-[10.5px] text-slate-400">Pending Events</div>
              <div class="text-lg font-bold text-white mt-0.5">${pending.length}</div>
            </div>
            <div class="rounded-xl bg-slate-950/65 border border-slate-800 p-2.5">
              <div class="text-[10.5px] text-slate-400">Today</div>
              <div class="text-lg font-bold text-cyan-300 mt-0.5">${todayCount}</div>
            </div>
            <div class="rounded-xl ${overdue ? 'bg-red-950/45 border-red-500/50' : 'bg-slate-950/65 border-slate-800'} border p-2.5">
              <div class="text-[10.5px] ${overdue ? 'text-red-300' : 'text-slate-400'}">Overdue</div>
              <div class="text-lg font-bold ${overdue ? 'text-red-200' : 'text-emerald-300'} mt-0.5">${overdue}</div>
            </div>
            <div class="rounded-xl bg-slate-950/65 border border-slate-800 p-2.5">
              <div class="text-[10.5px] text-slate-400">High Tasks</div>
              <div class="text-lg font-bold text-amber-300 mt-0.5">${highTasks}</div>
            </div>
          </div>
        </div>

        <div class="rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-4 flex flex-col justify-between gap-2.5">
          <div>
            <div class="flex items-center justify-between gap-2">
              <div class="text-xs font-bold text-emerald-300">📍 Scheduling From Location</div>
              <span class="pa-gps-status text-[10px] text-amber-300"></span>
            </div>
            <div class="text-sm font-bold text-white mt-1 truncate">${loc ? esc(loc.name) : 'Not set yet'}</div>
            <div class="text-[11px] text-slate-400 truncate mt-0.5">${loc ? esc(loc.address || '') : 'Detect GPS or choose a saved place below.'}</div>
            ${loc ? `<a href="${esc(mapUrlFor(loc.address || loc.name, loc.lat, loc.lon))}" target="_blank" rel="noopener noreferrer" class="inline-block text-[11px] text-cyan-300 hover:underline mt-1">Open in Maps ↗</a>` : ''}
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" id="pa-hub-gps-btn" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold">Detect GPS</button>
            ${loc ? `<button type="button" id="pa-hub-save-loc-btn" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold">Save Place</button>` : ''}
            <button type="button" id="pa-hub-places-toggle" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold">${placesManagerOpen ? 'Hide Places' : 'Manage Places'}</button>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap text-[11px]">
        <span class="text-slate-400 mr-1">Quick Places:</span>
        ${places.map((p) => {
          const isAct = loc && loc.name.toLowerCase() === String(p.name || '').toLowerCase();
          return `<button type="button" data-pa-place-id="${esc(p.id)}" class="pa-place-chip px-2.5 py-1 rounded-lg border transition ${isAct ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200 font-semibold' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400'}">${esc(p.icon || '📍')} ${esc(p.name)}</button>`;
        }).join('')}
      </div>

      ${placesManagerOpen ? `
        <div class="rounded-2xl border border-slate-700 bg-slate-950/75 p-4 space-y-3">
          <div class="text-xs font-bold text-white">Saved Places (സ്ഥിരം സ്ഥലങ്ങൾ)</div>
          <form id="pa-add-place-form" class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input id="pa-place-name" type="text" placeholder="Place name (e.g. Clinic, Studio)" required class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white" />
            <input id="pa-place-addr" type="text" placeholder="Address / area (e.g. Manjeri, Kerala)" class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white" />
            <button type="submit" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">+ Save Place</button>
          </form>
          <div class="divide-y divide-slate-800/80 text-xs">
            ${places.map((p) => `
              <div class="flex items-center justify-between gap-2 py-2">
                <div class="min-w-0">
                  <div class="font-semibold text-white truncate">${esc(p.icon || '📍')} ${esc(p.name)}</div>
                  <div class="text-[11px] text-slate-400 truncate">${esc(p.address || '')}${p.lat != null ? ` (${Number(p.lat).toFixed(4)}, ${Number(p.lon).toFixed(4)})` : ''}</div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <a href="${esc(mapUrlFor(p.address || p.name, p.lat, p.lon))}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-cyan-300 hover:underline">Map ↗</a>
                  <button type="button" class="pa-del-place text-[11px] text-slate-500 hover:text-rose-400" data-pa-del-id="${esc(p.id)}">Remove</button>
                </div>
              </div>`).join('')}
          </div>
        </div>` : ''}
    `;

    mount.querySelector('#pa-hub-brief-btn')?.addEventListener('click', readBriefing);
    mount.querySelector('#pa-hub-voice-btn')?.addEventListener('click', () => openSheet(true));
    mount.querySelector('#pa-hub-gps-btn')?.addEventListener('click', () => detectCurrentLocation(false));
    mount.querySelector('#pa-hub-save-loc-btn')?.addEventListener('click', () => {
      if (!loc) return;
      const list = loadPlaces();
      if (!list.some((p) => p.name.toLowerCase() === loc.name.toLowerCase())) {
        list.push({ id: 'pl_' + Date.now(), name: loc.name, address: loc.address || loc.name, lat: loc.lat, lon: loc.lon, icon: '📍' });
        savePlaces(list);
        toast(`Saved place: ${loc.name}`, 'ok');
      } else {
        toast('This place is already saved', 'info');
      }
    });
    mount.querySelector('#pa-hub-places-toggle')?.addEventListener('click', () => {
      placesManagerOpen = !placesManagerOpen;
      renderRemindersHub();
    });
    mount.querySelectorAll('.pa-place-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pa-place-id');
        const p = loadPlaces().find((x) => x.id === id);
        if (!p) return;
        setActiveLocation({ name: p.name, address: p.address || p.name, lat: p.lat, lon: p.lon, source: 'saved' });
        const remLoc = document.getElementById('rem-location');
        if (remLoc && !remLoc.value.trim()) remLoc.value = p.address && p.address !== p.name ? `${p.name} — ${p.address}` : p.name;
        toast(`📍 Scheduling from ${p.name}`, 'ok');
      });
    });
    mount.querySelector('#pa-add-place-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = (document.getElementById('pa-place-name')?.value || '').trim();
      const addr = (document.getElementById('pa-place-addr')?.value || '').trim();
      if (!name) return;
      const list = loadPlaces();
      list.push({ id: 'pl_' + Date.now(), name, address: addr || name, lat: null, lon: null, icon: '📍' });
      savePlaces(list);
      toast(`Added place: ${name}`, 'ok');
    });
    mount.querySelectorAll('.pa-del-place').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pa-del-id');
        savePlaces(loadPlaces().filter((p) => p.id !== id));
      });
    });

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch {}
    }
  }

  function wireFormHelpers() {
    document.getElementById('btn-rem-voice-fill')?.addEventListener('click', () => {
      toast('Speak reminder title, time & location...', 'info');
      startListening('rem-form');
    });
    document.getElementById('btn-rem-loc-gps')?.addEventListener('click', async () => {
      const loc = await detectCurrentLocation(false);
      const inp = document.getElementById('rem-location');
      if (loc && inp) inp.value = loc.name;
    });
    document.getElementById('btn-proj-voice-fill')?.addEventListener('click', () => {
      toast('Speak task name & priority...', 'info');
      startListening('proj-form');
    });
    document.getElementById('btn-proj-loc-gps')?.addEventListener('click', async () => {
      const loc = await detectCurrentLocation(false);
      const inp = document.getElementById('proj-location');
      if (loc && inp) inp.value = loc.name;
    });
    document.getElementById('btn-dash-voice-control')?.addEventListener('click', () => openSheet(true));
  }

  function init() {
    buildFloatingUi();
    syncPlacesDatalist();
    wireFormHelpers();
    renderRemindersHub();
    updateLocDisplays();

    window.addEventListener('studio-tab-changed', (ev) => {
      if (ev && ev.detail && ev.detail.tab === 'reminders') {
        renderRemindersHub();
        syncPlacesDatalist();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        openSheet(true);
      } else if (e.key === 'Escape') {
        const sheet = document.getElementById('pa-voice-sheet');
        if (sheet && !sheet.classList.contains('hidden')) closeSheet();
      }
    });
  }

  window.PersonalAssistant = {
    open: openSheet,
    close: closeSheet,
    runCommand: executeVoiceCommand,
    detectLocation: detectCurrentLocation,
    readBriefing,
    renderHub: renderRemindersHub,
    getActiveLocation,
    mapUrlFor
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
