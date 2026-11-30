'use strict';
/*
 * 不審メール対応シミュレーター サーバー(Cloud Run 用)
 * ------------------------------------------------------------
 * - public/ のアプリをそのまま配信
 * - 参加者の端末から送られた記録を保存(POST /api/sessions)
 * - 実験者用:一覧・詳細・削除・CSV/JSON書き出し(ADMIN_TOKEN が必要)
 * 分類(A/B/C × α/β)はアプリと同じ public/js/logger.js をサーバー側でも実行して付け直します。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const LOG = require('../public/js/logger.js');
const { createStore } = require('./store');
const pkg = require('../package.json');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();
const MAX_BODY = 2 * 1024 * 1024;
const MAX_EVENTS = 5000;
const END_REASONS = new Set(['time_up', 'finished', 'aborted', 'interrupted']);
const store = createStore();

/* ── 共通 ───────────────────────────────── */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  // 訓練用の偽ページを検索エンジンに載せない
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
};

function log(severity, message, extra) {
  // Cloud Logging が読める構造化ログ
  console.log(JSON.stringify(Object.assign({ severity, message }, extra || {})));
}

function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({}, SECURITY_HEADERS, headers || {}));
  res.end(body);
}
function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'データが大きすぎます')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function isAdmin(req) {
  if (!ADMIN_TOKEN) return false;
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return false;
  const a = crypto.createHash('sha256').update(m[1].trim()).digest();
  const b = crypto.createHash('sha256').update(ADMIN_TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}

/* ── 受け取った記録の検証と整形 ───────────────────── */
const isStr = (v, max) => typeof v === 'string' && v.length <= max;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function normalize(rec) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) throw new HttpError(400, 'JSON オブジェクトではありません');
  if (!isStr(rec.id, 64) || !/^[0-9A-Za-z-]{6,64}$/.test(rec.id)) throw new HttpError(400, 'id が不正です');
  const m = rec.meta;
  if (!m || typeof m !== 'object') throw new HttpError(400, 'meta がありません');
  if (!isStr(m.participantId, 64) || !m.participantId.trim()) throw new HttpError(400, '参加者IDが不正です');
  if (m.group != null && !isStr(m.group, 120)) throw new HttpError(400, 'グループが不正です');
  if (!Array.isArray(m.emails) || m.emails.length > 100) throw new HttpError(400, 'emails が不正です');
  if (!Array.isArray(rec.events) || rec.events.length > MAX_EVENTS) throw new HttpError(400, 'events が不正です');
  if (!isNum(rec.startedAt) || !isNum(rec.endedAt)) throw new HttpError(400, '開始・終了時刻が不正です');
  if (rec.t0 != null && !isNum(rec.t0)) throw new HttpError(400, 't0 が不正です');
  if (!END_REASONS.has(rec.endReason)) throw new HttpError(400, '終了理由が不正です');
  for (const ev of rec.events) {
    if (!ev || typeof ev !== 'object' || !isStr(ev.type, 40)) throw new HttpError(400, '操作ログに不正な行があります');
  }
  const clean = {
    id: rec.id,
    meta: {
      participantId: m.participantId.trim(),
      group: (m.group || '').trim(),
      appVersion: isStr(m.appVersion, 20) ? m.appVersion : '',
      settings: m.settings && typeof m.settings === 'object' ? m.settings : {},
      emails: m.emails.map((e) => ({ id: String(e.id).slice(0, 10), suspicious: !!e.suspicious, subject: String(e.subject || '').slice(0, 200), from: String(e.from || '').slice(0, 200) })),
      env: m.env && typeof m.env === 'object' ? m.env : {}
    },
    startedAt: rec.startedAt, t0: rec.t0 == null ? null : rec.t0, endedAt: rec.endedAt, endReason: rec.endReason,
    events: rec.events
  };
  const summary = LOG.summarize(clean);
  return Object.assign(clean, {
    summary,
    // 検索・並べ替え用に上の階層にも持たせる
    participantId: clean.meta.participantId, group: clean.meta.group,
    type: summary.type, touch: summary.touch, report: summary.report,
    receivedAt: Date.now()
  });
}

/* ── API ───────────────────────────────── */
async function api(req, res, url) {
  const p = url.pathname;
  const method = req.method;

  if (p === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, version: pkg.version, store: store.kind, admin: !!ADMIN_TOKEN });
  }

  if (p === '/api/sessions' && method === 'POST') {
    const text = await readBody(req);
    let rec;
    try { rec = JSON.parse(text); } catch (e) { throw new HttpError(400, 'JSON として読めません'); }
    const doc = normalize(rec);
    await store.save(doc);   // 同じ id で再送しても上書きされるだけ(重複しない)
    log('INFO', 'session saved', { id: doc.id, participantId: doc.participantId, type: doc.type, events: doc.events.length });
    return sendJson(res, 201, { ok: true, id: doc.id, type: doc.type });
  }

  // ここから実験者用
  if (!isAdmin(req)) {
    throw new HttpError(ADMIN_TOKEN ? 401 : 403, ADMIN_TOKEN ? '管理者トークンが違います' : 'サーバーに管理者トークンが設定されていません');
  }

  if (p === '/api/sessions' && method === 'GET') {
    return sendJson(res, 200, { sessions: await store.list(Number(url.searchParams.get('limit')) || 5000) });
  }
  const one = /^\/api\/sessions\/([0-9A-Za-z-]{6,64})$/.exec(p);
  if (one && method === 'GET') {
    const doc = await store.get(one[1]);
    if (!doc) throw new HttpError(404, '見つかりません');
    return sendJson(res, 200, doc);
  }
  if (one && method === 'DELETE') {
    await store.remove(one[1]);
    log('NOTICE', 'session deleted', { id: one[1] });
    return sendJson(res, 200, { ok: true });
  }
  const exp = /^\/api\/export\/(summary\.csv|events\.csv|all\.json)$/.exec(p);
  if (exp && method === 'GET') {
    const docs = await store.all();
    const stamp = new Date().toISOString().slice(0, 10);
    if (exp[1] === 'all.json') {
      return send(res, 200, JSON.stringify(docs, null, 2), {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="phishsim_all_${stamp}.json"`
      });
    }
    const csv = exp[1] === 'summary.csv' ? LOG.summaryCSV(docs) : LOG.eventsCSV(docs);
    return send(res, 200, csv, {
      'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="phishsim_${exp[1].replace('.csv', '')}_${stamp}.csv"`
    });
  }
  throw new HttpError(404, 'API が見つかりません');
}

/* ── アプリの配信 ───────────────────────────── */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json'
};
const gzCache = new Map();

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { return send(res, 400, 'Bad Request'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  let st;
  try { st = fs.statSync(file); } catch (e) { return send(res, 404, 'Not Found', { 'Content-Type': 'text/plain; charset=utf-8' }); }
  if (!st.isFile()) return send(res, 404, 'Not Found');
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  // 実験中に古い版が残らないよう、毎回サーバーに確認させる(変更がなければ 304)
  const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === etag) return send(res, 304, null, headers);
  let body = fs.readFileSync(file);
  if (/gzip/.test(req.headers['accept-encoding'] || '') && /^(text|application\/json)/.test(headers['Content-Type']) && body.length > 1024) {
    const key = file + etag;
    if (!gzCache.has(key)) gzCache.set(key, zlib.gzipSync(body));
    body = gzCache.get(key);
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  return send(res, 200, req.method === 'HEAD' ? null : body, headers);
}

/* ── 起動 ───────────────────────────────── */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(req, res, url.pathname);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) log('ERROR', 'request failed', { path: url.pathname, error: String(err && err.stack || err) });
    if (!res.headersSent) sendJson(res, status, { ok: false, error: status >= 500 ? 'サーバーで問題が発生しました' : err.message });
  }
});

server.listen(PORT, () => {
  log('INFO', 'server started', { port: PORT, store: store.kind, admin: !!ADMIN_TOKEN, version: pkg.version });
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));

module.exports = { server, normalize };
