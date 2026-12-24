const express = require('express');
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

app.get(/^\/(?!manifest\.json$|favicon\.ico$|health$|api\/).*/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Maya Studio AI Hub listening on http://${HOST}:${PORT}`);
});
