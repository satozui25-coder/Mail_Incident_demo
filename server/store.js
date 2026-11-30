'use strict';
/*
 * 記録の保存先
 *   firestore … 本番(Cloud Run)。Cloud Run 上では自動でこちらになります
 *   file      … 手元のPCで動かすとき(./data/sessions/*.json)
 *   memory    … テスト用
 * 環境変数 STORE で明示的に選べます。
 */
const fs = require('node:fs/promises');
const path = require('node:path');

// 一覧表示に必要な項目だけ(操作ログ本体は含めない)
const LIST_FIELDS = ['id', 'participantId', 'group', 'type', 'touch', 'report', 'startedAt', 'endedAt', 'endReason',
  'receivedAt', 'summary', 'meta.settings', 'meta.env', 'meta.appVersion'];

function pickListFields(doc) {
  return {
    id: doc.id, participantId: doc.participantId, group: doc.group, type: doc.type, touch: doc.touch, report: doc.report,
    startedAt: doc.startedAt, endedAt: doc.endedAt, endReason: doc.endReason, receivedAt: doc.receivedAt, summary: doc.summary,
    meta: { settings: doc.meta && doc.meta.settings, env: doc.meta && doc.meta.env, appVersion: doc.meta && doc.meta.appVersion }
  };
}
const byStartDesc = (a, b) => (b.startedAt || 0) - (a.startedAt || 0);

function firestoreStore() {
  const { Firestore } = require('@google-cloud/firestore');
  const db = new Firestore({
    databaseId: process.env.FIRESTORE_DATABASE || '(default)',
    ignoreUndefinedProperties: true
  });
  const col = db.collection(process.env.FIRESTORE_COLLECTION || 'sessions');
  return {
    kind: 'firestore',
    async save(doc) { await col.doc(doc.id).set(doc); },
    async list(limit) {
      const snap = await col.orderBy('startedAt', 'desc').select(...LIST_FIELDS).limit(limit || 5000).get();
      return snap.docs.map((d) => pickListFields(d.data()));
    },
    async get(id) { const d = await col.doc(id).get(); return d.exists ? d.data() : null; },
    async remove(id) { await col.doc(id).delete(); },
    async all(limit) {
      const snap = await col.orderBy('startedAt', 'desc').limit(limit || 5000).get();
      return snap.docs.map((d) => d.data());
    },
    async ping() { await col.limit(1).get(); }
  };
}

function fileStore() {
  const dir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data', 'sessions'));
  const file = (id) => path.join(dir, id.replace(/[^0-9A-Za-z-]/g, '_') + '.json');
  async function readAll() {
    await fs.mkdir(dir, { recursive: true });
    const names = (await fs.readdir(dir)).filter((n) => n.endsWith('.json'));
    const docs = await Promise.all(names.map(async (n) => JSON.parse(await fs.readFile(path.join(dir, n), 'utf8'))));
    return docs.sort(byStartDesc);
  }
  return {
    kind: 'file',
    async save(doc) {
      await fs.mkdir(dir, { recursive: true });
      const tmp = file(doc.id) + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(doc));
      await fs.rename(tmp, file(doc.id));
    },
    async list(limit) { return (await readAll()).slice(0, limit || 5000).map(pickListFields); },
    async get(id) { try { return JSON.parse(await fs.readFile(file(id), 'utf8')); } catch (e) { return null; } },
    async remove(id) { await fs.rm(file(id), { force: true }); },
    async all(limit) { return (await readAll()).slice(0, limit || 5000); },
    async ping() { await fs.mkdir(dir, { recursive: true }); }
  };
}

function memoryStore() {
  const m = new Map();
  return {
    kind: 'memory',
    async save(doc) { m.set(doc.id, JSON.parse(JSON.stringify(doc))); },
    async list(limit) { return Array.from(m.values()).sort(byStartDesc).slice(0, limit || 5000).map(pickListFields); },
    async get(id) { return m.get(id) || null; },
    async remove(id) { m.delete(id); },
    async all(limit) { return Array.from(m.values()).sort(byStartDesc).slice(0, limit || 5000); },
    async ping() {}
  };
}

function createStore() {
  const kind = process.env.STORE || (process.env.K_SERVICE ? 'firestore' : 'file');
  if (kind === 'firestore') return firestoreStore();
  if (kind === 'memory') return memoryStore();
  return fileStore();
}

module.exports = { createStore };
