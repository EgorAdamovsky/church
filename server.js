// Алтарь: Node.js-бэкенд без внешних зависимостей.
// Хранилище: Supabase REST (если заданы SUPABASE_URL и SUPABASE_KEY), иначе локальный JSON.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LEN = 280;
const DATA_FILE = path.join(__dirname, 'data', 'notes.json');

const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_KEY || '';
const useSupabase = !!(SB_URL && SB_KEY);

fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });

// --- локальный режим (разработка) ---
function localRead() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function localWrite(notes) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(notes, null, 2), 'utf8');
  try { fs.rmSync(DATA_FILE, { force: true }); } catch (_) {}
  fs.renameSync(tmp, DATA_FILE);
}

// --- Supabase REST ---
async function sb(pathname, options = {}) {
  const r = await fetch(SB_URL + '/rest/v1/' + pathname, {
    method: options.method || 'GET',
    headers: {
      apikey: SB_KEY,
      Authorization: 'Bearer ' + SB_KEY,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

const cutoff = () => new Date(Date.now() - TTL_MS).toISOString();

async function readNotes() {
  if (!useSupabase) return localRead().filter(n => Date.now() - Date.parse(n.createdAt) < TTL_MS);
  const rows = await sb(`notes?select=id,text,created_at&created_at=gte.${encodeURIComponent(cutoff())}&order=created_at.asc`);
  return (rows || []).map(r => ({ id: r.id, text: r.text, createdAt: r.created_at }));
}

async function prune() {
  if (!useSupabase) {
    const notes = localRead();
    const kept = notes.filter(n => Date.now() - Date.parse(n.createdAt) < TTL_MS);
    if (kept.length !== notes.length) localWrite(kept);
    return;
  }
  await sb(`notes?created_at=lt.${encodeURIComponent(cutoff())}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
}

async function addNote(note) {
  if (!useSupabase) {
    const notes = localRead();
    notes.push(note);
    localWrite(notes);
    return;
  }
  await sb('notes', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ id: note.id, text: note.text, created_at: note.createdAt })
  });
}

// --- HTTP ---
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req, limit = 16 * 1024) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) return null;
  }
  return raw;
}

const lastPost = new Map();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/api/notes' && req.method === 'GET') {
      return send(res, 200, { ttlDays: 7, notes: await readNotes() });
    }

    if (url.pathname === '/api/notes' && req.method === 'POST') {
      const ip = req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      if (now - (lastPost.get(ip) || 0) < 2000) {
        return send(res, 429, { error: 'Слишком быстро. Подожди пару секунд.' });
      }
      if (lastPost.size > 1000) lastPost.clear();

      const raw = await readBody(req);
      if (raw === null) return send(res, 413, { error: 'Слишком большой запрос.' });

      let payload;
      try { payload = JSON.parse(raw); } catch { return send(res, 400, { error: 'Некорректный JSON.' }); }

      const text = typeof payload.text === 'string'
        ? payload.text.replace(/\r/g, '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').trim()
        : '';
      if (!text) return send(res, 400, { error: 'Записка пустая.' });
      if (text.length > MAX_LEN) return send(res, 400, { error: `Максимум ${MAX_LEN} символов.` });

      await prune();
      const note = { id: crypto.randomBytes(6).toString('hex'), text, createdAt: new Date(now).toISOString() };
      await addNote(note);
      lastPost.set(ip, now);
      return send(res, 201, { ok: true, note });
    }

    const staticFiles = {
      '/': ['index.html', 'text/html; charset=utf-8'],
      '/index.html': ['index.html', 'text/html; charset=utf-8'],
      '/vendor/three.min.js': ['vendor/three.min.js', 'application/javascript; charset=utf-8']
    };
    if (req.method === 'GET' && staticFiles[url.pathname]) {
      const [file, type] = staticFiles[url.pathname];
      try {
        return send(res, 200, fs.readFileSync(path.join(__dirname, file)), type);
      } catch {
        return send(res, 500, `${file} not found`, 'text/plain; charset=utf-8');
      }
    }
    if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }

    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Ошибка сервера (проверь Supabase)' });
  }
});

server.listen(PORT, () => {
  console.log(`Алтарь запущен: http://localhost:${PORT}`);
  console.log(`Хранилище: ${useSupabase ? 'Supabase REST' : DATA_FILE} | TTL: ${TTL_MS / 86400000} дней`);
});
