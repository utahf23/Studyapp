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

const GEMINI_MODEL = 'gemini-helium';
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '12mb' }));

// Cached Google public JWKs for verifying Firebase ID tokens (no IAM required).
let jwkCache = { keys: null, expiresAt: 0 };
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

async function getFirebaseJwks() {
  const now = Date.now();
  if (jwkCache.keys && now < jwkCache.expiresAt) return jwkCache.keys;
  const res = await fetch(JWK_URL);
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

async function verifyFirebaseToken(req) {
  if (!firebaseProjectId) return null;
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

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
      typeof claims.exp !== 'number' ||
      claims.exp <= nowSec
    ) {
      return null;
    }

    const keys = await getFirebaseJwks();
    const jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) return null;

    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const data = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const valid = crypto.verify('RSA-SHA256', data, publicKey, sig);
    if (!valid) return null;

    return {
      uid: claims.sub,
      email: typeof claims.email === 'string' ? claims.email.toLowerCase() : '',
      emailVerified: Boolean(claims.email_verified),
    };
  } catch {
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

function buildInteractionInput(rawInput, rawImages) {
  let promptText = '';
  let isChat = false;

  if (typeof rawInput === 'string') {
    promptText = rawInput.slice(0, 120000);
  } else if (Array.isArray(rawInput)) {
    isChat = rawInput.length > 1;
    const cleaned = rawInput
      .filter(m => m && typeof m.content === 'string' && m.content.trim())
      .slice(-30)
      .map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content.slice(0, 60000),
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
      }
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

  const built = buildInteractionInput(req.body?.input, req.body?.images);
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
      res.flushHeaders?.();

      const stream = await ai.interactions.create({ ...params, stream: true });
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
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
  })
);

app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(404).end();
  }
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Study App running at http://${HOST}:${PORT}`);
});
