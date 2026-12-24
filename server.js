const express = require('express');
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    return (
      low === '::' ||
      low === '::1' ||
      low.startsWith('fc') ||
      low.startsWith('fd') ||
      low.startsWith('fe80:') ||
      low.startsWith('ff') ||
      low.startsWith('::ffff:127.') ||
      low.startsWith('::ffff:10.') ||
      low.startsWith('::ffff:192.168.') ||
      /^::ffff:172\.(1[6-9]|2\d|3[0-1])\./.test(low)
    );
  }
  return true;
}

async function validatePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http/https URLs are allowed');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked host');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked private IP');
  } else {
    const results = await dns.lookup(host, { all: true });
    if (!results.length || results.some((r) => isPrivateIp(r.address))) {
      throw new Error('Blocked non-public address');
    }
  }
  return parsed;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function extractPageContent(html) {
  const raw = String(html || '');
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const headlines = [];
  const seen = new Set();
  const pushHeadline = (txt) => {
    const clean = decodeHtmlEntities(String(txt || '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length < 18 || clean.length > 220) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    headlines.push(clean);
  };

  // Support RSS/Atom feeds as well as HTML news pages
  if (/<rss|<feed|<channel/i.test(raw)) {
    for (const m of raw.matchAll(/<item[\s\S]*?<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)) {
      pushHeadline(m[1]);
      if (headlines.length >= 12) break;
    }
    if (!headlines.length) {
      for (const m of raw.matchAll(/<entry[\s\S]*?<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)) {
        pushHeadline(m[1]);
        if (headlines.length >= 12) break;
      }
    }
  }

  const stripped = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|header|footer|nav|aside)[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  if (!headlines.length) {
    for (const m of stripped.matchAll(/<(h1|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi)) {
      pushHeadline(m[2]);
      if (headlines.length >= 14) break;
    }
  }

  const text = decodeHtmlEntities(stripped.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12000);

  return { title, headlines, text };
}

async function safeFetchPublicText(rawUrl) {
  let current = await validatePublicUrl(rawUrl);
  for (let hop = 0; hop < 4; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(current.href, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; StudioAIHub/4.6; +https://example.com)',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8'
        }
      });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) throw new Error('Redirect without location');
        current = await validatePublicUrl(new URL(loc, current.href).href);
        continue;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const ctype = (resp.headers.get('content-type') || '').toLowerCase();
      if (ctype && !/(text\/|xml|json|rss|atom)/.test(ctype)) {
        throw new Error('Unsupported content type');
      }
      const reader = resp.body && resp.body.getReader ? resp.body.getReader() : null;
      let body = '';
      if (reader) {
        const dec = new TextDecoder('utf-8', { fatal: false });
        let bytes = 0;
        const MAX_BYTES = 1500000;
        while (bytes < MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          body += dec.decode(value, { stream: true });
        }
        try { await reader.cancel(); } catch {}
      } else {
        body = (await resp.text()).slice(0, 1500000);
      }
      return { finalUrl: current.href, body };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects');
}

app.get('/api/fetch-page', async (req, res) => {
  try {
    const rawUrl = req.query.url;
    if (!rawUrl || typeof rawUrl !== 'string') {
      return res.status(400).json({ ok: false, error: 'Missing url parameter' });
    }
    const { finalUrl, body } = await safeFetchPublicText(rawUrl);
    const extracted = extractPageContent(body);
    return res.json({ ok: true, url: finalUrl, ...extracted });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err && err.message ? err.message : 'Fetch failed' });
  }
});

app.get('/api/tts', async (req, res) => {
  try {
    const allowedLangs = new Set(['ml', 'en', 'hi', 'ta']);
    const rawLang = String(req.query.tl || 'ml').toLowerCase().split('-')[0];
    const tl = allowedLangs.has(rawLang) ? rawLang : 'ml';
    const q = String(req.query.q || '').replace(/\s+/g, ' ').trim();
    if (!q) return res.status(400).json({ ok: false, error: 'Missing q parameter' });
    const clipped = q.slice(0, 200);
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(clipped)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(ttsUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
          'Referer': 'https://translate.google.com/'
        }
      });
      if (!resp.ok) {
        return res.status(502).json({ ok: false, error: `TTS HTTP ${resp.status}` });
      }
      const arrBuf = await resp.arrayBuffer();
      const buf = Buffer.from(arrBuf);
      if (!buf.length) return res.status(502).json({ ok: false, error: 'Empty TTS audio' });
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Length', String(buf.length));
      return res.send(buf);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return res.status(502).json({ ok: false, error: err && err.message ? err.message : 'TTS failed' });
  }
});

let gnewsMlCache = { ts: 0, items: [], updatedAt: null };

app.get('/api/google-news-ml', async (req, res) => {
  try {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const now = Date.now();
    if (!force && gnewsMlCache.items.length && (now - gnewsMlCache.ts) < 5 * 60 * 1000) {
      return res.json({ ok: true, cached: true, updatedAt: gnewsMlCache.updatedAt, items: gnewsMlCache.items });
    }
    const rssUrl = 'https://news.google.com/rss?hl=ml&gl=IN&ceid=IN:ml';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(rssUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; MayaStudioAIHub/4.7)',
          'Accept': 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
        }
      });
      if (!resp.ok) throw new Error(`RSS HTTP ${resp.status}`);
      const xml = await resp.text();
      const items = [];
      const seen = new Set();
      for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
        const block = m[1];
        const titleRaw = (block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i) || [])[1] || '';
        const linkRaw = (block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '';
        const pubRaw = (block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
        const sourceRaw = (block.match(/<source[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/source>/i) || [])[1] || '';
        let title = decodeHtmlEntities(titleRaw).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        const source = decodeHtmlEntities(sourceRaw).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        if (source && title.endsWith(` - ${source}`)) {
          title = title.slice(0, -(source.length + 3)).trim();
        }
        const link = decodeHtmlEntities(linkRaw).trim();
        const pubDate = decodeHtmlEntities(pubRaw).trim();
        if (!title || title.length < 10) continue;
        const key = title.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          title,
          source: source || 'Google News',
          link: /^https?:\/\//i.test(link) ? link : 'https://news.google.com/?hl=ml&gl=IN&ceid=IN:ml',
          pubDate
        });
        if (items.length >= 15) break;
      }
      if (!items.length) throw new Error('No headlines parsed');
      gnewsMlCache = { ts: now, items, updatedAt: new Date(now).toISOString() };
      res.setHeader('Cache-Control', 'no-cache');
      return res.json({ ok: true, cached: false, updatedAt: gnewsMlCache.updatedAt, items });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    if (gnewsMlCache.items.length) {
      return res.json({ ok: true, cached: true, stale: true, updatedAt: gnewsMlCache.updatedAt, items: gnewsMlCache.items });
    }
    return res.status(502).json({ ok: false, error: err && err.message ? err.message : 'News fetch failed', items: [] });
  }
});

app.get('/version.json', (_req, res) => {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'version.json'), 'utf8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(raw);
  } catch {
    return res.status(404).json({ version: '4.7.0', build: 107 });
  }
});

app.get('/google-drive.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'google-drive.js'));
});

app.get('/mobilebox.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'mobilebox.js'));
});

app.get('/health-dashboard.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'health-dashboard.js'));
});

app.get('/personal-assistant.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'personal-assistant.js'));
});

app.get('/personal-vault.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'personal-vault.js'));
});

app.get('/emergency-id.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'emergency-id.js'));
});

// Reverse geocode proxy (GPS coords -> readable place name) for location-tagged scheduling
const geoCache = new Map();
app.get('/api/reverse-geocode', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Invalid coordinates' });
  }
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = geoCache.get(key);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
    return res.json(cached.data);
  }
  const fallback = {
    label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    city: '',
    area: '',
    fullAddress: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    lat,
    lon
  };
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=16&addressdetails=1`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'StudioAIHubPersonalAssistant/1.0',
        'Accept-Language': 'en'
      },
      signal: AbortSignal.timeout(6000)
    });
    if (!r.ok) return res.json(fallback);
    const data = await r.json();
    const addr = data && data.address ? data.address : {};
    const area = addr.suburb || addr.neighbourhood || addr.village || addr.town || addr.locality || addr.hamlet || '';
    const city = addr.city || addr.town || addr.county || addr.state_district || addr.state || '';
    const label = [area, city && city !== area ? city : ''].filter(Boolean).join(', ') || (data.name || fallback.label);
    const out = {
      label,
      city,
      area,
      fullAddress: data.display_name || label,
      lat,
      lon
    };
    if (geoCache.size > 200) geoCache.clear();
    geoCache.set(key, { ts: Date.now(), data: out });
    return res.json(out);
  } catch {
    return res.json(fallback);
  }
});

// Serve static assets (including uploaded medical report scans in /public/assets)
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), {
  maxAge: '7d',
  fallthrough: true
}));

// Optional Apple Health webhook endpoint (works with iOS "Health Auto Export" app & Shortcuts)
let latestAppleHealth = null;
const AH_BOUNDS = {
  rhr: [25, 220],
  hrv: [1, 400],
  spo2: [50, 100],
  respiratoryRate: [4, 60],
  hr: [25, 250],
  sleepHours: [0, 24],
  sleep: [0, 100],
  skinTemp: [-10, 45],
  steps: [0, 250000],
  activeKcal: [0, 25000],
  weightKilogram: [10, 400],
  heightMeter: [0.4, 2.8]
};

function sanitizeAppleHealthPayload(body) {
  const out = {};
  if (!body || typeof body !== 'object') return out;
  const setNum = (k, v) => {
    const n = Number(v);
    const b = AH_BOUNDS[k];
    if (Number.isFinite(n) && b && n >= b[0] && n <= b[1]) out[k] = n;
  };
  const metrics = body.data && Array.isArray(body.data.metrics) ? body.data.metrics : (Array.isArray(body.metrics) ? body.metrics : null);
  if (metrics) {
    for (const item of metrics) {
      const name = String(item && item.name || '').toLowerCase();
      const arr = Array.isArray(item && item.data) ? item.data : [];
      if (!arr.length) continue;
      const last = arr[arr.length - 1];
      const qty = last && (last.qty ?? last.Avg ?? last.value ?? last.totalSleep);
      const n = Number(qty);
      if (!Number.isFinite(n)) continue;
      if (/resting.*heart/.test(name)) setNum('rhr', n);
      else if (/variability|hrv/.test(name)) setNum('hrv', n);
      else if (/oxygen|spo2/.test(name)) setNum('spo2', n <= 1 ? n * 100 : n);
      else if (/respiratory/.test(name)) setNum('respiratoryRate', n);
      else if (/heart_rate|^heart rate$/.test(name)) setNum('hr', n);
      else if (/sleep/.test(name)) setNum('sleepHours', n > 24 ? Number((n / 60).toFixed(1)) : n);
      else if (/step/.test(name)) setNum('steps', Math.round(arr.reduce((s, x) => s + (Number(x && (x.qty ?? x.value)) || 0), 0)));
      else if (/active_energy|active energy|calories/.test(name)) setNum('activeKcal', Math.round(arr.reduce((s, x) => s + (Number(x && (x.qty ?? x.value)) || 0), 0)));
      else if (/weight|body_mass|body mass/.test(name)) setNum('weightKilogram', n);
      else if (/height/.test(name)) setNum('heightMeter', n > 3 ? n / 100 : n);
      else if (/wrist.*temp|skin.*temp/.test(name)) setNum('skinTemp', n);
    }
  }
  const aliases = {
    rhr: ['rhr', 'restingHeartRate', 'resting_heart_rate'],
    hrv: ['hrv', 'heartRateVariability', 'hrv_rmssd_milli'],
    spo2: ['spo2', 'bloodOxygen', 'oxygenSaturation'],
    respiratoryRate: ['respiratoryRate', 'resp', 'respiratory_rate'],
    hr: ['hr', 'heartRate', 'bpm'],
    sleepHours: ['sleepHours', 'sleep_hours', 'sleepHrs'],
    sleep: ['sleep', 'sleepScore'],
    skinTemp: ['skinTemp', 'wristTemp'],
    steps: ['steps', 'stepCount'],
    activeKcal: ['activeKcal', 'activeEnergy', 'calories', 'kcal'],
    weightKilogram: ['weightKilogram', 'weightKg', 'weight'],
    heightMeter: ['heightMeter', 'heightM', 'height']
  };
  for (const [key, list] of Object.entries(aliases)) {
    for (const k of list) {
      if (body[k] !== undefined && body[k] !== null && body[k] !== '') {
        const n = Number(body[k]);
        if (Number.isFinite(n)) {
          setNum(key, key === 'spo2' && n <= 1 ? n * 100 : n);
          break;
        }
      }
    }
  }
  return out;
}

app.post('/api/apple-health', express.json({ limit: '4mb' }), (req, res) => {
  const requiredToken = process.env.APPLE_HEALTH_TOKEN || '';
  if (requiredToken) {
    const hdr = String(req.headers['x-apple-health-token'] || '');
    const auth = String(req.headers.authorization || '');
    const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
    if (hdr !== requiredToken && bearer !== requiredToken) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }
  const parsed = sanitizeAppleHealthPayload(req.body);
  if (!Object.keys(parsed).length) {
    return res.status(400).json({ ok: false, error: 'No recognized Apple Health metrics in payload' });
  }
  latestAppleHealth = { ...(latestAppleHealth || {}), ...parsed, syncedAt: new Date().toISOString() };
  return res.json({ ok: true, data: latestAppleHealth });
});

app.get('/api/apple-health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true, data: latestAppleHealth });
});

app.get('/firebase-applet-config.json', (_req, res) => {
  try {
    const raw = require('./firebase-applet-config.json');
    res.setHeader('Cache-Control', 'no-cache');
    return res.json({
      projectId: raw.projectId,
      appId: raw.appId,
      apiKey: raw.apiKey,
      authDomain: raw.authDomain,
      storageBucket: raw.storageBucket,
      messagingSenderId: raw.messagingSenderId,
    });
  } catch {
    return res.status(404).json({ error: 'Firebase config not found' });
  }
});

app.get('/manifest.json', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.json'));
});

app.get('/favicon.ico', (_req, res) => {
  res.status(204).end();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get(/^\/(?!manifest\.json$|version\.json$|google-drive\.js$|mobilebox\.js$|health-dashboard\.js$|personal-assistant\.js$|personal-vault\.js$|emergency-id\.js$|assets\/|firebase-applet-config\.json$|favicon\.ico$|health$|api\/).*/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Maya Studio AI Hub listening on http://${HOST}:${PORT}`);
});
