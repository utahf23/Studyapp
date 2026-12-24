import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase client config to obtain projectId for verifying ID tokens.
let firebaseProjectId = '';
try {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  firebaseProjectId = String(cfg.projectId || '');
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err.message);
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 60000,
      },
    })
  : null;

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '12mb' }));

// Cached Google public JWKs for verifying Firebase ID tokens (no IAM required).
let jwkCache = { keys: null, expiresAt: 0 };
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

async function getFirebaseJwks(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && jwkCache.keys && now < jwkCache.expiresAt) return jwkCache.keys;
  const res = await fetch(JWK_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('Failed to fetch Firebase signing keys.');
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const data = await res.json();
  jwkCache = { keys: data.keys || [], expiresAt: now + Math.max(60000, ttlMs) };
  return jwkCache.keys;
}

function base64UrlToBuffer(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64');
}

function extractFirebaseToken(req) {
  const customHeader = req.headers['x-firebase-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

async function verifyFirebaseToken(req) {
  if (!firebaseProjectId) {
    console.warn('Auth check skipped: missing firebaseProjectId');
    return null;
  }
  const token = extractFirebaseToken(req);
  if (!token) {
    console.warn('Auth check failed: missing token header');
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    console.warn('Auth check failed: malformed token');
    return null;
  }

  try {
    const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8'));
    const claims = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8'));
    const sig = base64UrlToBuffer(parts[2]);
    const nowSec = Math.floor(Date.now() / 1000);

    if (
      header.alg !== 'RS256' ||
      !header.kid ||
      claims.aud !== firebaseProjectId ||
      claims.iss !== `https://securetoken.google.com/${firebaseProjectId}` ||
      !claims.sub ||
      typeof claims.sub !== 'string' ||
      typeof claims.exp !== 'number'
    ) {
      console.warn('Auth check failed: invalid claims', {
        alg: header.alg,
        audMatch: claims.aud === firebaseProjectId,
        issMatch: claims.iss === `https://securetoken.google.com/${firebaseProjectId}`,
        hasSub: Boolean(claims.sub),
      });
      return null;
    }
    if (claims.exp <= nowSec) {
      console.warn('Auth check failed: token expired');
      return null;
    }

    let keys = await getFirebaseJwks(false);
    let jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) {
      keys = await getFirebaseJwks(true);
      jwk = keys.find(k => k.kid === header.kid);
    }
    if (!jwk) {
      console.warn('Auth check failed: signing key not found');
      return null;
    }

    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const data = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const valid = crypto.verify('RSA-SHA256', data, publicKey, sig);
    if (!valid) {
      console.warn('Auth check failed: invalid signature');
      return null;
    }

    return {
      uid: claims.sub,
      email: typeof claims.email === 'string' ? claims.email.toLowerCase() : '',
      emailVerified: Boolean(claims.email_verified),
    };
  } catch (err) {
    console.warn('Auth check error:', err?.message || err);
    return null;
  }
}

function formatErrorResponse(err) {
  const msg = String(err?.message || err || '');
  const status = err?.status || err?.statusCode || 500;
  if (/API_KEY_INVALID|API key not valid/i.test(msg)) {
    return { status: 400, code: 'config', error: 'Invalid Gemini API key. Check Settings > Secrets.' };
  }
  if (/PERMISSION_DENIED|403/i.test(msg)) {
    return { status: 403, code: 'config', error: 'Gemini API access denied. Check your API key in Settings > Secrets.' };
  }
  if (/RESOURCE_EXHAUSTED|429|quota|rate/i.test(msg)) {
    return { status: 429, code: 'rate_limited', error: 'Too many requests right now. Please wait a moment and try again.' };
  }
  if (/NOT_FOUND|404/i.test(msg)) {
    return { status: 404, code: 'error', error: 'Requested AI model was not found.' };
  }
  return { status: status >= 400 && status < 600 ? status : 500, code: 'error', error: 'AI request failed. Please try again.' };
}

function buildInteractionInput(rawInput, rawImages, chatMode) {
  let promptText = '';
  let isChat = false;

  if (typeof rawInput === 'string') {
    promptText = rawInput.slice(0, 180000);
  } else if (Array.isArray(rawInput)) {
    isChat = Boolean(chatMode) && rawInput.length > 0;
    const cleaned = rawInput
      .filter(m => m && typeof m.content === 'string' && m.content.trim())
      .slice(-30)
      .map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content.slice(0, 100000),
      }));

    if (cleaned.length === 1) {
      promptText = cleaned[0].content;
    } else if (cleaned.length > 1) {
      const history = cleaned
        .slice(0, -1)
        .map(m => `${m.role === 'assistant' ? 'Tutor' : 'Student'}: ${m.content}`)
        .join('\n\n');
      const latest = cleaned[cleaned.length - 1].content;
      promptText = `Conversation history:\n${history}\n\nLatest student message:\n${latest}`;
    }
  }

  if (!promptText.trim()) return { error: 'Prompt text is required.' };

  if (isChat) {
    promptText += '\n\nReply style: answer directly in under 120 words, in plain text with no Markdown symbols. Go longer only if the student asks for detail.';
  }

  const validImages = [];
  let rejectedImages = 0;
  if (Array.isArray(rawImages)) {
    for (const img of rawImages.slice(0, 5)) {
      if (
        img &&
        typeof img.data === 'string' &&
        img.data.length > 0 &&
        img.data.length <= 8_000_000 &&
        typeof img.mimeType === 'string' &&
        /^image\/(jpeg|jpg|png|webp|gif)$/i.test(img.mimeType)
      ) {
        validImages.push({
          type: 'image',
          mime_type: img.mimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : img.mimeType.toLowerCase(),
          data: img.data,
        });
      } else if (img) {
        rejectedImages++;
      }
    }
    if (rawImages.length > 0 && validImages.length === 0 && rejectedImages > 0) {
      return { error: 'Unsupported or oversized image. Try a smaller JPG, PNG, or WebP photo.' };
    }
  }

  if (validImages.length === 0) {
    return { input: promptText };
  }

  return {
    input: [...validImages, { type: 'text', text: promptText }],
  };
}

// Health check (exposes no secrets)
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json({
    ok: true,
    aiConfigured: Boolean(ai),
    projectId: firebaseProjectId,
  });
});

// Server-side Gemini endpoint protected by Firebase ID token verification
app.post('/api/ai', async (req, res) => {
  const user = await verifyFirebaseToken(req);
  if (!user) {
    return res.status(401).json({ code: 'auth', error: 'Please log in to use AI features.' });
  }

  if (!ai) {
    return res.status(503).json({
      code: 'config',
      error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const built = buildInteractionInput(body.input, body.images, body.chatMode);
  if (built.error) {
    return res.status(400).json({ code: 'error', error: built.error });
  }

  const wantJson = Boolean(req.body?.json);
  const wantStream = Boolean(req.body?.stream) && !wantJson;
  const systemInstruction = typeof req.body?.systemInstruction === 'string'
    ? req.body.systemInstruction.slice(0, 8000)
    : undefined;

  const params = {
    model: GEMINI_MODEL,
    input: built.input,
    store: false,
  };
  if (systemInstruction) {
    params.system_instruction = systemInstruction;
  }
  if (wantJson) {
    params.response_format = { type: 'text', mime_type: 'application/json' };
  }

  try {
    if (wantStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      res.write(': ok\n\n');

      const stream = await ai.interactions.create({ ...params, stream: true });
      let emitted = 0;
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          emitted++;
          res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
        }
      }
      if (!emitted) {
        // Fallback once to non-streaming if stream produced no text deltas
        const retry = await ai.interactions.create(params);
        if (retry.output_text) {
          res.write(`data: ${JSON.stringify({ text: retry.output_text })}\n\n`);
        }
      }
      res.write('data: [DONE]\n\n');
      return res.end();
    }

    const interaction = await ai.interactions.create(params);
    return res.json({ text: interaction.output_text || '' });
  } catch (err) {
    console.error('Gemini API error:', err?.message || err);
    const formatted = formatErrorResponse(err);
    if (wantStream && res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: formatted.error, code: formatted.code })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    return res.status(formatted.status).json({ code: formatted.code, error: formatted.error });
  }
});

// In-memory cache for YouTube search results (polite to YouTube, fast for users)
const ytCache = new Map();
const YT_CACHE_TTL_MS = 6 * 3600 * 1000;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function getCachedYt(key) {
  const hit = ytCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    ytCache.delete(key);
    return null;
  }
  return hit.data;
}

function setCachedYt(key, data) {
  if (ytCache.size >= 250) {
    const oldest = ytCache.keys().next().value;
    ytCache.delete(oldest);
  }
  ytCache.set(key, { data, expiresAt: Date.now() + YT_CACHE_TTL_MS });
}

async function fetchYouTubeOembed(id) {
  if (!YT_ID_RE.test(id)) return null;
  const cached = getCachedYt('oe:' + id);
  if (cached !== null) return cached;
  try {
    const url = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) {
      setCachedYt('oe:' + id, false);
      return false;
    }
    const j = await r.json();
    const info = {
      id,
      title: String(j.title || ''),
      channel: String(j.author_name || 'YouTube'),
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    };
    setCachedYt('oe:' + id, info);
    return info;
  } catch {
    return null;
  }
}

function extractYouTubeIdsFromHtml(html) {
  const seen = new Set();
  const results = [];

  // Prefer structured ytInitialData videoRenderer entries when available
  const initMatch = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s);
  if (initMatch) {
    try {
      const data = JSON.parse(initMatch[1]);
      const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
      for (const sec of sections) {
        const items = sec?.itemSectionRenderer?.contents || [];
        for (const item of items) {
          const vr = item?.videoRenderer;
          if (!vr || !YT_ID_RE.test(vr.videoId) || seen.has(vr.videoId)) continue;
          // Skip active/upcoming livestreams without a normal duration
          const title = vr.title?.runs?.map(x => x.text).join('') || vr.title?.simpleText || '';
          const channel = vr.ownerText?.runs?.[0]?.text || vr.longBylineText?.runs?.[0]?.text || 'YouTube';
          seen.add(vr.videoId);
          results.push({ id: vr.videoId, title, channel });
          if (results.length >= 12) return results;
        }
      }
    } catch {}
  }

  // Fallback regex scan for videoId strings
  for (const m of html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({ id, title: '', channel: '' });
    if (results.length >= 10) break;
  }
  return results;
}

app.get('/api/youtube/search', async (req, res) => {
  const user = await verifyFirebaseToken(req);
  if (!user) {
    return res.status(401).json({ error: 'Please log in to search lecture videos.' });
  }

  const q = String(req.query.q || '').trim().slice(0, 200);
  if (!q) return res.json([]);

  const cacheKey = 'q:' + q.toLowerCase();
  const cached = getCachedYt(cacheKey);
  if (cached) return res.json(cached);

  try {
    const ytApiKey = process.env.YOUTUBE_API_KEY;
    if (ytApiKey) {
      const apiUrl =
        'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=strict&maxResults=6&q=' +
        encodeURIComponent(q) +
        '&key=' +
        encodeURIComponent(ytApiKey);
      const r = await fetch(apiUrl, { signal: AbortSignal.timeout(7000) });
      if (r.ok) {
        const j = await r.json();
        const items = (j.items || [])
          .filter(x => x?.id?.videoId && YT_ID_RE.test(x.id.videoId))
          .map(x => ({
            id: x.id.videoId,
            title: String(x.snippet?.title || ''),
            channel: String(x.snippet?.channelTitle || 'YouTube'),
            thumbnail: x.snippet?.thumbnails?.high?.url || `https://i.ytimg.com/vi/${x.id.videoId}/hqdefault.jpg`,
            verified: true,
          }));
        if (items.length) {
          setCachedYt(cacheKey, items);
          return res.json(items);
        }
      }
    }

    // Zero-key real YouTube video search + oEmbed embeddability verification
    const searchUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&sp=EgIQAQ%3D%3D';
    const r = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.json([]);
    const html = await r.text();
    const candidates = extractYouTubeIdsFromHtml(html);

    const verified = [];
    for (const c of candidates.slice(0, 8)) {
      const oe = await fetchYouTubeOembed(c.id);
      if (oe && oe !== false) {
        verified.push({
          id: oe.id,
          title: oe.title || c.title,
          channel: oe.channel || c.channel || 'YouTube',
          thumbnail: oe.thumbnail,
          verified: true,
        });
        if (verified.length >= 5) break;
      }
    }
    setCachedYt(cacheKey, verified);
    return res.json(verified);
  } catch (err) {
    console.warn('YouTube search error:', err?.message || err);
    return res.json([]);
  }
});

app.get('/api/youtube/oembed', async (req, res) => {
  const user = await verifyFirebaseToken(req);
  if (!user) {
    return res.status(401).json({ error: 'Please log in first.' });
  }
  const id = String(req.query.id || '').trim();
  if (!YT_ID_RE.test(id)) return res.status(400).json({ error: 'Invalid video ID.' });
  const oe = await fetchYouTubeOembed(id);
  if (oe === false) return res.status(404).json({ error: 'Video unavailable or cannot be embedded.' });
  if (!oe) return res.status(502).json({ error: 'Could not verify video right now.' });
  return res.json({ title: oe.title, author: oe.channel, thumbnail: oe.thumbnail });
});

// Do not expose server source, rules, configs, package metadata, or dotfiles over HTTP.
const BLOCKED_PREFIXES = [
  '/server',
  '/node_modules',
  '/.env',
  '/.git',
  '/package',
  '/metadata.json',
  '/eslint.config',
  '/firestore.rules',
  '/firebase-blueprint.json',
  '/security_spec.md',
  '/bun.lock',
];

app.use((req, res, next) => {
  const reqPath = req.path.toLowerCase();
  if (
    BLOCKED_PREFIXES.some(
      prefix => reqPath === prefix || reqPath.startsWith(prefix + '/') || reqPath.startsWith(prefix + '.')
    )
  ) {
    return res.status(404).end();
  }
  next();
});

app.use(
  express.static(__dirname, {
    extensions: ['html'],
    dotfiles: 'ignore',
    setHeaders: (res, filePath) => {
      if (
        filePath.endsWith('app.js') ||
        filePath.endsWith('sw.js') ||
        filePath.endsWith('index.html') ||
        filePath.endsWith('firebase-applet-config.json')
      ) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
      }
    },
  })
);

// Return JSON (never index.html) for unknown/unsupported /api/* requests.
app.use('/api', (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.path === '/ai' && req.method !== 'POST') {
    return res.status(405).json({ code: 'error', error: 'Use POST /api/ai.' });
  }
  return res.status(404).json({ code: 'error', error: 'API endpoint not found.' });
});

app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(404).end();
  }
  res.sendFile(path.join(__dirname, 'index.html'));
});

// JSON error handler for body-parser / unexpected Express errors on /api/*
app.use((err, req, res, _next) => {
  console.error('Express error:', err?.type || err?.message || err);
  if (req.path.startsWith('/api/')) {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ code: 'error', error: 'Request is too large. Try a smaller image or shorter text.' });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ code: 'error', error: 'Invalid request format.' });
    }
    return res.status(500).json({ code: 'error', error: 'AI server error. Please try again.' });
  }
  return res.status(500).send('Server error');
});

app.listen(PORT, HOST, () => {
  console.log(`Study App running at http://${HOST}:${PORT}`);
});
