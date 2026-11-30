/*
 * サーバー(Cloud Run)への送信
 * ------------------------------------------------------------
 * - 記録はまず端末内に保存し、そのあとサーバーへ送ります
 * - 送れなかった記録は「送信待ち」として残り、接続が戻ると自動で再送します
 * - 同じ記録を何度送ってもサーバー側で重複しません(記録IDで上書き)
 */
(function () {
  'use strict';
  var C = window.PHISH_SIM_CONFIG || {};
  var LOG = window.PhishLog;
  var cfg = C.server || {};
  var base = String(cfg.baseUrl || '').replace(/\/+$/, '');
  var RETRY_MS = 20000;

  var state = {
    status: 'checking',   // disabled | checking | online | unreachable
    info: null,           // /api/health の応答
    syncing: false,
    lastError: ''
  };
  var listeners = [];
  var timer = null;
  var noServer = false;   // 配信元に API がない(GitHub Pages などの静的サイト)

  function emit() { listeners.forEach(function (fn) { try { fn(state); } catch (e) { /* 画面側のエラーは無視 */ } }); }
  function set(patch) { for (var k in patch) state[k] = patch[k]; emit(); }

  function enabled() {
    if (cfg.enabled === false || noServer) return false;
    if (cfg.enabled === true) return true;
    return /^https?:$/.test(location.protocol);   // auto: Web で配信されているとき
  }

  function request(path, opts, timeoutMs) {
    opts = opts || {};
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 10000) : null;
    if (ctrl) opts.signal = ctrl.signal;
    opts.cache = 'no-store';
    return fetch(base + path, opts).then(function (res) { if (t) clearTimeout(t); return res; },
      function (err) { if (t) clearTimeout(t); throw err; });
  }

  function check() {
    if (!enabled()) { set({ status: 'disabled' }); return Promise.resolve(state); }
    return request('/api/health', {}, 6000)
      .then(function (res) {
        if (res.status === 404 && !base) {
          // 静的サイトで配信されている:サーバーなしで動かす(記録は端末内のみ)
          noServer = true;
          throw new Error('no-server');
        }
        return res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status));
      })
      .then(function (info) {
        if (!info || !info.ok) throw new Error('応答が不正です');
        set({ status: 'online', info: info, lastError: '' });
        return flush();
      })
      .catch(function (e) {
        if (noServer) { set({ status: 'disabled', lastError: '' }); return state; }
        set({ status: 'unreachable', lastError: String(e && e.message || e) }); schedule(); return state;
      });
  }

  function pending() {
    return LOG.Store.list().filter(function (r) { return !r.syncedAt && !r.syncRejected; });
  }

  function upload(rec) {
    var body = JSON.stringify(rec, function (k, v) { return k === 'syncedAt' || k === 'syncRejected' || k === '_submit' ? undefined : v; });
    return request('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: body.length < 60000 }, 15000)
      .then(function (res) {
        if (res.ok) { LOG.Store.update(rec.id, { syncedAt: Date.now() }); return true; }
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          // 内容の問題(再送しても通らない)。端末には残す
          return res.json().catch(function () { return {}; }).then(function (j) {
            LOG.Store.update(rec.id, { syncRejected: j.error || ('HTTP ' + res.status) });
            return false;
          });
        }
        throw new Error('HTTP ' + res.status);
      });
  }

  function flush() {
    if (!enabled() || state.syncing) return Promise.resolve(state);
    var list = pending();
    if (!list.length) return Promise.resolve(state);
    set({ syncing: true });
    var chain = Promise.resolve();
    var failed = false;
    list.forEach(function (rec) {
      chain = chain.then(function () { if (!failed) return upload(rec); })
        .catch(function (e) { failed = true; set({ lastError: String(e && e.message || e) }); });
    });
    return chain.then(function () {
      set({ syncing: false, status: failed ? 'unreachable' : 'online' });
      if (failed) schedule();
      return state;
    });
  }

  function schedule() {
    if (timer || !enabled()) return;
    timer = setTimeout(function () { timer = null; check(); }, RETRY_MS);
  }

  function recordStatus(rec) {
    if (!rec) return 'local';
    var fresh = LOG.Store.find(rec.id) || rec;
    if (fresh.syncedAt) return 'synced';
    if (fresh.syncRejected) return 'rejected';
    if (!enabled()) return 'local';
    return 'pending';
  }

  /* ── 実験者用 ── */
  function admin(path, token, opts) {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + token });
    return request(path, opts, 30000).then(function (res) {
      if (res.ok) return res;
      return res.json().catch(function () { return {}; }).then(function (j) {
        var err = new Error(j.error || ('HTTP ' + res.status));
        err.status = res.status;
        throw err;
      });
    });
  }

  window.addEventListener('online', function () { check(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && pending().length) check(); });

  window.PhishSync = {
    state: state,
    enabled: enabled,
    check: check,
    flush: function () { return state.status === 'online' ? flush() : check(); },
    pendingCount: function () { return enabled() ? pending().length : 0; },
    recordStatus: recordStatus,
    onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; },
    adminList: function (token) { return admin('/api/sessions', token).then(function (r) { return r.json(); }); },
    adminGet: function (token, id) { return admin('/api/sessions/' + encodeURIComponent(id), token).then(function (r) { return r.json(); }); },
    adminDelete: function (token, id) { return admin('/api/sessions/' + encodeURIComponent(id), token, { method: 'DELETE' }); },
    adminExport: function (token, name) { return admin('/api/export/' + name, token).then(function (r) { return r.blob(); }); }
  };
})();
