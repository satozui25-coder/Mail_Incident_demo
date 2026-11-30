/*
 * 記録・分類・保存・書き出し
 * ------------------------------------------------------------
 * 分類(論文の定義)
 *   接触の軸  A … 不審メールを一度も開かなかった
 *             B … 不審メールを開いた(リンク・添付をタップしてもダウンロードはしていない)
 *             C … 不審メールを開き、ファイルをダウンロードした(=発火)
 *   報告の軸  α … 制限時間内に不審メールを報告した
 *             β … 報告しなかった
 * 時間はすべて「メールアプリを起動した瞬間」を 0 秒とした経過時間です。
 */
(function () {
  'use strict';

  var KEY = {
    sessions: 'phishsim.v1.sessions',
    current: 'phishsim.v1.current',
    settings: 'phishsim.v1.settings'
  };

  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { window.localStorage.removeItem(k); } catch (e) { /* 保存できない環境 */ } }
  };

  function readJSON(k, fallback) {
    var raw = store.get(k);
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }

  function uid() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) +
      '-' + Math.random().toString(36).slice(2, 6);
  }

  /* ── セッション ─────────────────────────────── */
  function Session(meta) {
    this.id = uid();
    this.meta = meta;            // participantId, group, settings, emails(id/suspicious/subject), env
    this.startedAt = Date.now();
    this.t0 = null;              // メールアプリ起動時刻
    this.endedAt = null;
    this.endReason = null;
    this.events = [];
    this.log('session_start', {});
  }

  Session.prototype.log = function (type, data) {
    var now = Date.now();
    var ev = { seq: this.events.length + 1, type: type, at: new Date(now).toISOString(), t: this.t0 == null ? null : now - this.t0 };
    if (data) for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) ev[k] = data[k];
    this.events.push(ev);
    this.persist();
    return ev;
  };

  Session.prototype.startClock = function () {
    if (this.t0 != null) return false;
    this.t0 = Date.now();
    this.log('mail_app_launch', {});
    return true;
  };

  Session.prototype.raw = function () {
    return { id: this.id, meta: this.meta, startedAt: this.startedAt, t0: this.t0, endedAt: this.endedAt, endReason: this.endReason, events: this.events };
  };

  Session.prototype.persist = function () { store.set(KEY.current, JSON.stringify(this.raw())); };

  Session.prototype.finish = function (reason) {
    if (this.endedAt) return Store.find(this.id);
    this.log('session_end', { reason: reason });
    this.endedAt = Date.now();
    this.endReason = reason;
    var rec = finalize(this.raw());
    Store.add(rec);
    store.del(KEY.current);
    return rec;
  };

  function finalize(raw) {
    raw.summary = summarize(raw);
    return raw;
  }

  /* ── 集計と分類 ─────────────────────────────── */
  function sec(ms) { return ms == null ? null : Math.round(ms / 100) / 10; }

  function summarize(rec) {
    var emails = (rec.meta && rec.meta.emails) || [];
    var rule = (rec.meta && rec.meta.settings && rec.meta.settings.alphaRule) || 'any';
    var per = {};
    emails.forEach(function (e) {
      per[e.id] = { id: e.id, suspicious: !!e.suspicious, subject: e.subject, opened: 0, firstOpen: null, openCount: 0, viewMs: 0,
        lureClicked: 0, firstLureClick: null, downloaded: 0, firstDownload: null, reported: 0, reportAt: null, reportVia: '',
        trashed: 0, senderChecked: 0, linkInspected: 0 };
    });
    var s = {
      normalOpened: 0, suspiciousOpened: 0, firstSuspiciousOpen: null,
      lureClicked: 0, firstLureClick: null, downloads: 0, firstDownload: null,
      suspiciousReported: 0, firstReport: null, falseReports: 0,
      senderChecked: 0, linkInspected: 0, urlInspected: 0, trashedSuspicious: 0, trashedNormal: 0,
      replyAttempts: 0, portalChecked: 0, downloadCancels: 0
    };
    function minT(a, b) { return a == null ? b : (b == null ? a : Math.min(a, b)); }

    (rec.events || []).forEach(function (ev) {
      var p = ev.emailId ? per[ev.emailId] : null;
      switch (ev.type) {
        case 'email_open':
          if (!p) break;
          p.openCount++;
          if (!p.opened) { p.opened = 1; p.firstOpen = ev.t; }
          break;
        case 'email_close':
          if (p && ev.viewMs) p.viewMs += ev.viewMs;
          break;
        case 'link_open':
          if (p && ev.lure) { p.lureClicked = 1; p.firstLureClick = minT(p.firstLureClick, ev.t); }
          if (ev.page === 'portal' || ev.page === 'school') s.portalChecked++;
          break;
        case 'attachment_open':
          if (p && ev.lure) { p.lureClicked = 1; p.firstLureClick = minT(p.firstLureClick, ev.t); }
          break;
        case 'download':
          if (p) { p.downloaded = 1; p.firstDownload = minT(p.firstDownload, ev.t); }
          break;
        case 'download_cancel':
          s.downloadCancels++;
          break;
        case 'report':
          if (p && !p.reported) { p.reported = 1; p.reportAt = ev.t; p.reportVia = ev.via || ''; }
          break;
        case 'trash':
          if (p) p.trashed = 1;
          break;
        case 'sender_details':
          if (p) p.senderChecked = 1;
          s.senderChecked++;
          break;
        case 'link_inspect':
          if (p) p.linkInspected = 1;
          s.linkInspected++;
          break;
        case 'url_inspect':
          s.urlInspected++;
          break;
        case 'reply_attempt':
          s.replyAttempts++;
          break;
        case 'app_tap':
          if (ev.app === 'portal') s.portalChecked++;
          break;
      }
    });

    var suspiciousIds = [];
    Object.keys(per).forEach(function (id) {
      var p = per[id];
      if (p.suspicious) {
        suspiciousIds.push(id);
        if (p.opened) { s.suspiciousOpened++; s.firstSuspiciousOpen = minT(s.firstSuspiciousOpen, p.firstOpen); }
        if (p.lureClicked) { s.lureClicked++; s.firstLureClick = minT(s.firstLureClick, p.firstLureClick); }
        if (p.downloaded) { s.downloads++; s.firstDownload = minT(s.firstDownload, p.firstDownload); }
        if (p.reported) { s.suspiciousReported++; s.firstReport = minT(s.firstReport, p.reportAt); }
        if (p.trashed) s.trashedSuspicious++;
      } else {
        if (p.opened) s.normalOpened++;
        if (p.reported) s.falseReports++;
        if (p.trashed) s.trashedNormal++;
      }
    });

    var touch = s.downloads > 0 ? 'C' : (s.suspiciousOpened > 0 ? 'B' : 'A');
    var need = rule === 'all' ? suspiciousIds.length : 1;
    var report = s.suspiciousReported >= need && s.suspiciousReported > 0 ? 'α' : 'β';
    var launched = rec.t0 != null;

    return {
      touch: touch, report: report, type: touch + report, alphaRule: rule,
      mailAppLaunched: launched,
      reportedWithoutOpening: suspiciousIds.filter(function (id) { return per[id].reported && !per[id].opened; }).length,
      counts: s,
      perEmail: per,
      suspiciousTotal: suspiciousIds.length,
      normalTotal: emails.length - suspiciousIds.length,
      durationSec: sec(rec.endedAt && rec.t0 ? rec.endedAt - rec.t0 : null)
    };
  }

  var TYPE_TEXT = {
    A: '不審メールを一度も開かなかった',
    B: '不審メールを開いた(ダウンロードはしていない)',
    C: '不審メールを開き、ファイルをダウンロードした(発火)',
    'α': '制限時間内に不審メールを報告した',
    'β': '不審メールを報告しなかった'
  };

  /* ── 保存 ─────────────────────────────── */
  var Store = {
    list: function () { return readJSON(KEY.sessions, []); },
    add: function (rec) {
      var all = Store.list().filter(function (r) { return r.id !== rec.id; });
      all.push(rec);
      return store.set(KEY.sessions, JSON.stringify(all));
    },
    find: function (id) { return Store.list().filter(function (r) { return r.id === id; })[0] || null; },
    update: function (id, patch) {
      var all = Store.list();
      all.forEach(function (r) { if (r.id === id) for (var k in patch) r[k] = patch[k]; });
      return store.set(KEY.sessions, JSON.stringify(all));
    },
    remove: function (id) { store.set(KEY.sessions, JSON.stringify(Store.list().filter(function (r) { return r.id !== id; }))); },
    clear: function () { store.del(KEY.sessions); },
    /* ページの再読み込みなどで途中終了したセッションを「中断」として保存 */
    recover: function () {
      var raw = readJSON(KEY.current, null);
      if (!raw || !raw.id) return null;
      store.del(KEY.current);
      if (raw.endedAt) return null;
      var last = raw.events && raw.events.length ? Date.parse(raw.events[raw.events.length - 1].at) : raw.startedAt;
      raw.endedAt = last || Date.now();
      raw.endReason = 'interrupted';
      var rec = finalize(raw);
      Store.add(rec);
      return rec;
    },
    loadSettings: function () { return readJSON(KEY.settings, {}); },
    saveSettings: function (o) { store.set(KEY.settings, JSON.stringify(o)); },
    available: function () {
      try { var k = '__phishsim_probe'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k); return true; } catch (e) { return false; }
    }
  };

  /* ── 書き出し ─────────────────────────────── */
  function csvCell(v) {
    if (v == null) return '';
    var s = String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }

  function localTime(ms) {
    if (!ms) return '';
    var d = new Date(ms), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function summaryCSV(records) {
    var ids = [];
    records.forEach(function (r) { (r.meta.emails || []).forEach(function (e) { if (ids.indexOf(e.id) < 0) ids.push(e.id); }); });
    ids.sort(function (a, b) { return (a[0] === b[0] ? 0 : (a[0] === 'S' ? -1 : 1)) || a.localeCompare(b, 'en', { numeric: true }); });
    var head = ['session_id', 'participant_id', 'group', 'started_at', 'ended_at', 'end_reason', 'time_limit_sec', 'fire_effect', 'alpha_rule',
      'type', 'touch', 'report', 'mail_app_launched', 'duration_sec',
      'suspicious_opened', 'first_suspicious_open_sec', 'lure_clicked', 'first_lure_click_sec', 'downloaded', 'first_download_sec',
      'suspicious_reported', 'first_report_sec', 'reported_without_opening', 'false_reports', 'normal_opened',
      'sender_checked', 'link_inspected', 'url_inspected', 'portal_checked', 'download_cancels', 'trashed_suspicious', 'reply_attempts', 'events'];
    ids.forEach(function (id) {
      head.push(id + '_opened', id + '_open_sec', id + '_view_sec');
      if (id[0] === 'S') head.push(id + '_lure_clicked', id + '_downloaded', id + '_download_sec');
      head.push(id + '_reported', id + '_report_sec', id + '_report_via', id + '_trashed');
    });
    var rows = [head];
    records.forEach(function (r) {
      var s = r.summary || summarize(r), c = s.counts, st = r.meta.settings || {};
      var row = [r.id, r.meta.participantId, r.meta.group, localTime(r.startedAt), localTime(r.endedAt), r.endReason, st.timeLimitSec, st.fireEffect, s.alphaRule,
        s.type, s.touch, s.report, s.mailAppLaunched ? 1 : 0, s.durationSec,
        c.suspiciousOpened, sec(c.firstSuspiciousOpen), c.lureClicked, sec(c.firstLureClick), c.downloads, sec(c.firstDownload),
        c.suspiciousReported, sec(c.firstReport), s.reportedWithoutOpening, c.falseReports, c.normalOpened,
        c.senderChecked, c.linkInspected, c.urlInspected, c.portalChecked, c.downloadCancels, c.trashedSuspicious, c.replyAttempts, (r.events || []).length];
      ids.forEach(function (id) {
        var p = s.perEmail[id];
        if (!p) { row.push('', '', ''); if (id[0] === 'S') row.push('', '', ''); row.push('', '', '', ''); return; }
        row.push(p.opened, sec(p.firstOpen), sec(p.viewMs));
        if (id[0] === 'S') row.push(p.lureClicked, p.downloaded, sec(p.firstDownload));
        row.push(p.reported, sec(p.reportAt), p.reportVia, p.trashed);
      });
      rows.push(row);
    });
    return toCSV(rows);
  }

  var CORE = { seq: 1, type: 1, at: 1, t: 1, emailId: 1, suspicious: 1 };
  function eventsCSV(records) {
    var rows = [['session_id', 'participant_id', 'group', 'seq', 'type', 't_sec', 'at', 'email_id', 'suspicious', 'description', 'detail_json']];
    records.forEach(function (r) {
      (r.events || []).forEach(function (ev) {
        var extra = {};
        Object.keys(ev).forEach(function (k) { if (!CORE[k]) extra[k] = ev[k]; });
        rows.push([r.id, r.meta.participantId, r.meta.group, ev.seq, ev.type, sec(ev.t), ev.at, ev.emailId || '',
          ev.suspicious == null ? '' : (ev.suspicious ? 1 : 0), describe(ev, r.meta), Object.keys(extra).length ? JSON.stringify(extra) : '']);
      });
    });
    return toCSV(rows);
  }

  /* ── 出来事の日本語説明 ─────────────────────── */
  var VIA = { detail: 'メール画面のボタン', swipe: '一覧でスワイプ', edit: '一覧で選択', longpress: '長押しメニュー', tap: 'タップ' };
  var APPS = { mail: 'メール', browser: 'ブラウザ', portal: '学習ポータル' };
  function describe(ev, meta) {
    var e = ev.emailId ? ((meta.emails || []).filter(function (m) { return m.id === ev.emailId; })[0]) : null;
    var tag = e ? ev.emailId + (e.suspicious ? '〔不審〕' : '') : '';
    switch (ev.type) {
      case 'session_start': return 'セッション開始';
      case 'briefing_accept': return '説明を確認して開始';
      case 'app_tap': return 'ホーム画面で「' + (ev.label || APPS[ev.app] || ev.app) + '」をタップ';
      case 'mail_app_launch': return 'メールアプリを起動(計測開始)';
      case 'mail_app_open': return 'メールアプリに戻る';
      case 'go_home': return 'ホーム画面に戻る';
      case 'mailbox_view': return 'メールボックス「' + ev.box + '」を表示';
      case 'email_open': return tag + ' を開封「' + (e ? e.subject : '') + '」';
      case 'email_close': return tag + ' を閉じる(表示 ' + sec(ev.viewMs) + ' 秒)';
      case 'sender_details': return tag + ' の差出人アドレスを表示';
      case 'link_inspect': return tag + ' のリンク先URLを確認(' + (ev.method === 'hover' ? 'マウスを重ねる' : '長押し') + ')';
      case 'link_open': return tag + ' のリンクを開く → ' + ev.url;
      case 'url_inspect': return 'ブラウザのURL欄を確認(' + ev.url + ')';
      case 'lure_item_tap': return '偽の共有ページでファイルをタップ';
      case 'download_prompt': return 'ダウンロードの確認画面を表示(' + ev.file + ')';
      case 'download_cancel': return 'ダウンロードを取りやめ(' + ev.file + ')';
      case 'download': return '★発火:' + tag + ' のファイル「' + ev.file + '」をダウンロード';
      case 'attachment_open': return tag + ' の添付「' + ev.file + '」をタップ';
      case 'report': return tag + ' を報告(' + (VIA[ev.via] || ev.via) + ')';
      case 'trash': return tag + ' をゴミ箱へ(' + (VIA[ev.via] || ev.via) + ')';
      case 'reply_attempt': return tag + ' で' + (ev.kind === 'forward' ? '転送' : '返信') + 'しようとした';
      case 'compose_attempt': return '新規メールを作成しようとした';
      case 'search': return 'メールを検索「' + ev.query + '」';
      case 'edit_mode': return ev.on ? '一覧の編集(選択)モードを開始' : '一覧の編集モードを終了';
      case 'browser_close': return 'ブラウザを閉じる';
      case 'unavailable_app': return '使えないアプリ「' + ev.label + '」をタップ';
      case 'finish_request': return '参加者が「終了」を押した';
      case 'time_up': return '制限時間に到達';
      case 'abort': return '実験者が中断';
      case 'session_end': return 'セッション終了(' + (END_REASON[ev.reason] || ev.reason) + ')';
      default: return ev.type;
    }
  }

  var END_REASON = { time_up: '時間切れ', finished: '参加者が終了', aborted: '実験者が中断', interrupted: '途中で中断(再読み込み等)' };

  var api = {
    Session: Session, Store: Store, summarize: summarize, describe: describe, summaryCSV: summaryCSV, eventsCSV: eventsCSV,
    TYPE_TEXT: TYPE_TEXT, END_REASON: END_REASON, sec: sec, localTime: localTime
  };
  // ブラウザでは window.PhishLog、サーバー(Node.js)では require() で同じ集計・分類ロジックを使う
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.PhishLog = api;
})();
