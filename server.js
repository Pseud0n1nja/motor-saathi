// Motor Saathi server: serves the web app and one optional API.
// Starts with no keys. If ANTHROPIC_API_KEY is set, /api/understand lets
// Claude read speech the on-device parser could not.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const API_KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const HAS_KEY = API_KEY.length > 0 && !API_KEY.startsWith('your-');
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// ---------- Claude fallback ----------

const INTENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'duration_min', 'stop_if', 'schedule_at', 'status_topic', 'lang', 'confidence'],
  properties: {
    intent: { type: 'string', enum: ['start', 'stop', 'yes', 'no', 'status', 'schedule', 'set_duration', 'set_condition', 'unknown'] },
    duration_min: { type: ['integer', 'null'] },
    stop_if: { type: 'array', items: { type: 'string', enum: ['well_low', 'tank_full'] } },
    schedule_at: { type: ['string', 'null'] },
    status_topic: { type: ['string', 'null'], enum: ['runtime', 'water', 'tank', 'motor', null] },
    lang: { type: 'string', enum: ['hi', 'mr', 'en', 'pa'] },
    confidence: { type: 'number' },
  },
};

const SYSTEM = `You understand short spoken commands from Indian farmers controlling an irrigation pump over a phone call.
Input is a speech-recognition transcript in Hindi, Marathi, Punjabi or English, often code-mixed, in Devanagari, Gurmukhi or Latin script, and may contain recognition errors.
Return the farmer's intent:
- start: run the motor now (duration_min if they said how long, in minutes)
- stop: stop the motor or cancel
- yes / no: answer to Saathi's last question
- status: a question (status_topic: runtime = how long it ran, water = well level, tank = tank level, motor = is it running)
- schedule: run it later (schedule_at as 24h "HH:MM")
- set_duration: only a duration
- set_condition: only a stop condition (stop_if: well_low when the water gets low, tank_full when the tank fills)
- unknown: you cannot tell what they want
Give confidence 0..1 for how sure you are. Never guess a start: if unsure, use unknown.`;

let client = null;
async function getClient() {
  if (!HAS_KEY) return null;
  if (!client) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = new Anthropic({ apiKey: API_KEY, timeout: 15000, maxRetries: 1 });
  }
  return client;
}

async function understandWithClaude({ text, lang, pending }) {
  const c = await getClient();
  if (!c) return { status: 501, body: { error: 'key not set' } };
  const params = {
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: INTENT_SCHEMA } },
    messages: [{
      role: 'user',
      content: `Expected language: ${lang || 'hi'}. Saathi is waiting for: ${pending || 'nothing (farmer called in)'}.\nTranscript: ${String(text).slice(0, 500)}`,
    }],
  };
  let msg;
  try {
    // Server-side fallback: if the model declines, the API retries on a fallback model.
    msg = await c.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (err) {
    if (err?.status === 400) msg = await c.messages.create(params);
    else throw err;
  }
  if (msg.stop_reason === 'refusal') return { status: 200, body: { intent: 'unknown', confidence: 0 } };
  const block = msg.content.find((b) => b.type === 'text');
  if (!block) return { status: 502, body: { error: 'no answer' } };
  const parsed = JSON.parse(block.text);
  return { status: 200, body: parsed };
}

// ---------- http ----------

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}

function readBody(req, limit = 10_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return send(res, 403, { error: 'forbidden' });
  try {
    const st = await stat(file);
    if (!st.isFile()) return send(res, 404, { error: 'not found' });
    const data = await readFile(file);
    return send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  } catch {
    return send(res, 404, { error: 'not found' });
  }
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/health') return send(res, 200, { ok: true });
    if (url.pathname === '/api/config') return send(res, 200, { llm: HAS_KEY, model: HAS_KEY ? MODEL : null });
    if (url.pathname === '/api/understand') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
      if (!HAS_KEY) return send(res, 501, { error: 'key not set' });
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.text) return send(res, 400, { error: 'text required' });
      const out = await understandWithClaude(body);
      return send(res, out.status, out.body);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    return serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error('request failed:', err?.message || err);
    return send(res, 500, { error: 'server error' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Motor Saathi running on http://localhost:${PORT}`);
    console.log(HAS_KEY ? `Claude fallback on (${MODEL})` : 'Claude fallback: key not set (on-device parser only)');
  });
}
