/*
 * 不審メール対応シミュレーター 本体
 * 画面: セットアップ → 端末(ホーム → メール/ブラウザ) → 終了 → 結果 / 解説 / 記録データ
 */
(function () {
  'use strict';

  const C = window.PHISH_SIM_CONFIG;
  const DATA = window.PhishData;
  const LOG = window.PhishLog;
  const SYNC = window.PhishSync;
  const icon = window.PhishIcons.icon;
  const root = document.getElementById('app');

  /* ════════════════ 小さな道具 ════════════════ */
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const pad2 = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const jDate = (d) => `${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`;
  const hm = (d) => `${d.getHours()}:${pad2(d.getMinutes())}`;
  const dayDiff = (a, b) => Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
  const fmtT = (ms) => {
    if (ms == null) return '—';
    const s = Math.max(0, ms / 1000);
    return `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;
  };
  const fmtRemain = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${pad2(s % 60)}`; };
  const hostOf = (url) => { const m = /^(https?):\/\/([^/?#]+)/.exec(url || ''); return m ? { name: m[2], secure: m[1] === 'https' } : { name: url, secure: false }; };

  /* ════════════════ 設定 ════════════════ */
  const DEFAULTS = {
    timeLimitSec: C.timeLimitSec, showTimer: C.showTimer, allowFinish: C.allowFinish, fireEffect: C.fireEffect,
    alphaRule: C.alphaRule, showSenderAddress: C.showSenderAddress, device: C.device, studentName: C.student.name
  };
  const settingsNow = () => Object.assign({}, DEFAULTS, LOG.Store.loadSettings());

  /* ════════════════ シナリオの組み立て ════════════════ */
  const TOKEN_ALIAS = { class: 'className' };

  function buildCtx(settings, start) {
    const sc = C.school;
    const name = settings.studentName || C.student.name;
    const dl = new Date(start.getTime() + 3 * 3600000);
    dl.setMinutes(0, 0, 0);
    return {
      school: sc.name, schoolShort: sc.short, domain: sc.domain, lookalike: sc.lookalikeDomain, freemail: sc.freemailDomain,
      className: C.student.className, student: name, studentAddr: C.student.address, studentId: C.student.address.split('@')[0],
      year: start.getFullYear(), minutes: Math.round((settings.timeLimitSec / 60) * 10) / 10,
      deadline: dayDiff(dl, start) === 0 ? `${dl.getHours()}:00` : '23:59',
      d: (n) => jDate(addDays(start, n)),
      dShort: (n) => { const x = addDays(start, n); return `${x.getMonth() + 1}/${x.getDate()}`; }
    };
  }

  function tpl(str, ctx) {
    return String(str).replace(/\{\{\s*(d[+-]\d+|\w+)\s*\}\}/g, (m, k) => {
      const dm = /^d([+-]\d+)$/.exec(k);
      if (dm) return ctx.d(parseInt(dm[1], 10));
      const v = ctx[TOKEN_ALIAS[k] || k];
      return v == null ? m : v;
    });
  }

  function bodyToHtml(text, links) {
    return text.split(/\n{2,}/).map((par) => {
      const html = par.split('\n').map(esc).join('<br>').replace(/\[\[([\w-]+)\]\]/g, (m, id) => {
        const l = links[id];
        if (!l) return '';
        return `<span class="mlink${l.style === 'button' ? ' mbtn' : ''}" role="link" tabindex="0" data-link="${id}">${esc(l.text || l.url)}</span>`;
      });
      return `<p>${html}</p>`;
    }).join('');
  }

  function receivedDate(r, start) {
    if (r.minutesAgo != null) return new Date(start.getTime() - r.minutesAgo * 60000);
    const d = addDays(start, r.dayOffset || 0);
    const [h, m] = String(r.time || '9:00').split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d;
  }

  function buildEmails(ctx, start) {
    const list = DATA.emails.map((src) => {
      const date = receivedDate(src.received || {}, start);
      const links = {};
      Object.keys(src.links || {}).forEach((k) => {
        const l = src.links[k];
        links[k] = Object.assign({}, l, { url: tpl(l.url, ctx), text: l.text ? tpl(l.text, ctx) : null });
      });
      const text = tpl(src.body, ctx);
      const dd = dayDiff(date, start);
      return {
        id: src.id, suspicious: !!src.suspicious, lure: src.lure || null,
        from: { name: tpl(src.from.name, ctx), address: tpl(src.from.address, ctx) },
        subject: tpl(src.subject, ctx), date, links,
        attachments: (src.attachments || []).map((a) => Object.assign({}, a, { name: tpl(a.name, ctx) })),
        cues: (src.cues || []).map((c) => tpl(c, ctx)),
        bodyHtml: bodyToHtml(text, links),
        preview: text.replace(/\[\[([\w-]+)\]\]/g, (m, id) => (links[id] ? links[id].text || links[id].url : '')).replace(/\s+/g, ' ').trim().slice(0, 110),
        listTime: dd === 0 ? hm(date) : dd === -1 ? '昨日' : dd >= -6 ? `${WD[date.getDay()]}曜日` : `${date.getMonth() + 1}/${date.getDate()}`,
        detailTime: dd === 0 ? `今日 ${hm(date)}` : dd === -1 ? `昨日 ${hm(date)}` : `${jDate(date)} ${hm(date)}`,
        fullDate: `${date.getFullYear()}年${jDate(date)} ${hm(date)}`,
        st: { read: false, box: 'inbox' }
      };
    });
    list.sort((a, b) => b.date - a.date);
    return list;
  }

  /* ════════════════ 実行時の状態 ════════════════ */
  let S = null;          // 進行中のセッション
  let notice = null;     // セットアップ画面に出す通知

  const BOXES = {
    inbox: { label: '受信', icon: 'inbox' },
    reported: { label: '報告済み', icon: 'report' },
    sent: { label: '送信済み', icon: 'sent' },
    trash: { label: 'ゴミ箱', icon: 'trash' }
  };

  const APPS = [
    { id: 'mail', label: 'メール', cls: 'ai-mail', g: 'mail' },
    { id: 'calendar', label: 'カレンダー', cls: 'ai-cal' },
    { id: 'photos', label: '写真', cls: 'ai-photos', g: 'photo' },
    { id: 'camera', label: 'カメラ', cls: 'ai-camera', g: 'camera' },
    { id: 'notes', label: 'メモ', cls: 'ai-notes', g: 'notes' },
    { id: 'clock', label: '時計', cls: 'ai-clock', g: 'clock' },
    { id: 'weather', label: '天気', cls: 'ai-weather', g: 'cloudsun' },
    { id: 'maps', label: 'マップ', cls: 'ai-maps', g: 'map' },
    { id: 'music', label: 'ミュージック', cls: 'ai-music', g: 'music' },
    { id: 'settings', label: '設定', cls: 'ai-settings', g: 'gear' },
    { id: 'portal', label: '学習ポータル', cls: 'ai-portal', g: 'school' },
    { id: 'browser', label: 'ブラウザ', cls: 'ai-browser', g: 'globe' },
    { id: 'messages', label: 'メッセージ', cls: 'ai-msg', g: 'chat' }
  ];
  const DOCK = ['mail', 'browser', 'portal', 'messages'];

  const log = (type, data) => (S && !S.ended ? S.session.log(type, data) : null);
  const byId = (id) => S.emails.find((e) => e.id === id);

  /* ════════════════ セットアップ画面 ════════════════ */
  function showSetup() {
    S = null;
    window.onbeforeunload = null;
    document.body.className = 'is-page';
    const st = settingsNow();
    const count = LOG.Store.list().length;
    const storageOk = LOG.Store.available();
    const ctx = buildCtx(st, new Date());
    const sample = buildEmails(ctx, new Date());
    root.innerHTML = `
    <div class="page">
      <header class="ph">
        <span class="ph-mark">${icon('report', '', 1.9)}</span>
        <div class="ph-title"><h1>不審メール対応シミュレーター</h1><p>研究用 計測アプリ ・ v${esc(C.appVersion)}</p></div>
        <button class="btn btn-ghost" data-go="data">記録データ <b>${count}</b> 件</button>
      </header>
      ${serverStatusHTML()}
      ${notice ? `<div class="banner">${notice}</div>` : ''}
      ${storageOk ? '' : '<div class="banner banner-warn">このブラウザでは記録を保存できません(プライベートモードなど)。終了後の結果画面で必ずCSVを保存してください。</div>'}
      <div class="setup-grid">
        <form class="card" id="setupForm" autocomplete="off">
          <h2>参加者</h2>
          <div class="field"><label for="f-pid">参加者ID <em>必須</em></label><input id="f-pid" required placeholder="例: P001" inputmode="latin"></div>
          <div class="field"><label for="f-group">グループ・条件</label><input id="f-group" placeholder="例: 研修直後 / 1か月後"></div>
          <h2>計測条件</h2>
          <div class="row2">
            <div class="field"><label for="f-time">制限時間(秒)</label><input id="f-time" type="number" min="10" step="1" value="${st.timeLimitSec}"></div>
            <div class="field"><label for="f-fire">ダウンロード時の演出</label>
              <select id="f-fire">
                <option value="subtle" ${st.fireEffect === 'subtle' ? 'selected' : ''}>ファイルが開けない(気づかせない)</option>
                <option value="alert" ${st.fireEffect === 'alert' ? 'selected' : ''}>赤い警告画面(訓練と明示)</option>
                <option value="none" ${st.fireEffect === 'none' ? 'selected' : ''}>「完了」とだけ表示</option>
              </select></div>
          </div>
          <details class="more">
            <summary>詳細設定</summary>
            <div class="row2">
              <div class="field"><label for="f-device">端末の表示</label>
                <select id="f-device">
                  ${[['auto', '自動(実機は全画面/PCはiPad枠)'], ['ipad-landscape', 'iPad 横向き'], ['ipad-portrait', 'iPad 縦向き'], ['iphone', 'iPhone'], ['full', '全画面(枠なし)']]
                    .map(([v, l]) => `<option value="${v}" ${st.device === v ? 'selected' : ''}>${l}</option>`).join('')}
                </select></div>
              <div class="field"><label for="f-alpha">α(報告)の判定</label>
                <select id="f-alpha">
                  <option value="any" ${st.alphaRule === 'any' ? 'selected' : ''}>不審メールを1件以上報告</option>
                  <option value="all" ${st.alphaRule === 'all' ? 'selected' : ''}>不審メールを2件とも報告</option>
                </select></div>
            </div>
            <div class="field"><label for="f-student">参加者が演じる生徒の名前</label><input id="f-student" value="${esc(st.studentName)}"></div>
            <label class="check"><input type="checkbox" id="f-timer" ${st.showTimer ? 'checked' : ''}> 残り時間を画面に表示する</label>
            <label class="check"><input type="checkbox" id="f-finish" ${st.allowFinish ? 'checked' : ''}> 参加者が自分で「終了」できるようにする</label>
            <label class="check"><input type="checkbox" id="f-addr" ${st.showSenderAddress ? 'checked' : ''}> 差出人のアドレスを最初から表示する</label>
          </details>
          <button class="btn btn-primary btn-wide" type="submit">参加者の画面を開始</button>
          <p class="hint">開始すると端末の画面に切り替わり、参加者への説明が表示されます。「メール」アプリを開いた時点から ${Math.round(st.timeLimitSec / 6) / 10} 分を計測します。<br>
          計測中に中断するときは、画面上部のバーを2秒長押ししてください。</p>
        </form>
        <aside class="card legend">
          <h2>分類の定義</h2>
          ${matrixHTML(null)}
          <dl class="defs">
            <dt>A</dt><dd>${LOG.TYPE_TEXT.A}</dd>
            <dt>B</dt><dd>${LOG.TYPE_TEXT.B}</dd>
            <dt>C</dt><dd>${LOG.TYPE_TEXT.C}</dd>
            <dt>α</dt><dd>${LOG.TYPE_TEXT['α']}</dd>
            <dt>β</dt><dd>${LOG.TYPE_TEXT['β']}</dd>
          </dl>
          <h2>受信メール(新しい順)</h2>
          <ol class="scenario">
            ${sample.map((e) => `<li class="${e.suspicious ? 'is-s' : ''}"><span class="tag ${e.suspicious ? 'tag-s' : 'tag-n'}">${e.id}</span><span class="sc-from">${esc(e.from.name)}</span><span class="sc-subj">${esc(e.subject)}</span></li>`).join('')}
          </ol>
        </aside>
      </div>
    </div>`;
    notice = null;
    $('[data-go="data"]').addEventListener('click', () => showData());
    $('#setupForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const pid = $('#f-pid').value.trim();
      if (!pid) { $('#f-pid').focus(); return; }
      const settings = {
        timeLimitSec: Math.max(10, parseInt($('#f-time').value, 10) || C.timeLimitSec),
        fireEffect: $('#f-fire').value,
        device: $('#f-device').value,
        alphaRule: $('#f-alpha').value,
        studentName: $('#f-student').value.trim() || C.student.name,
        showTimer: $('#f-timer').checked,
        allowFinish: $('#f-finish').checked,
        showSenderAddress: $('#f-addr').checked
      };
      LOG.Store.saveSettings(settings);
      const dup = LOG.Store.list().some((r) => r.meta.participantId === pid);
      if (dup) {
        pageConfirm('同じ参加者IDの記録があります', `「${pid}」の記録はすでに保存されています。このまま新しい記録として開始しますか?`, '開始する', () => startSession(pid, $('#f-group').value.trim(), settings));
        return;
      }
      startSession(pid, $('#f-group').value.trim(), settings);
    });
  }

  function matrixHTML(highlight, counts) {
    const rows = [['A', '触らなかった'], ['B', '開封した'], ['C', 'DLした']];
    const cols = [['α', '報告した'], ['β', '報告なし']];
    return `<div class="matrix" role="table">
      <div class="mx-corner"></div>${cols.map(([k, l]) => `<div class="mx-col"><b>${k}</b><span>${l}</span></div>`).join('')}
      ${rows.map(([r, rl]) => `<div class="mx-row"><b>${r}</b><span>${rl}</span></div>${cols.map(([k]) => {
        const t = r + k;
        const n = counts ? counts[t] || 0 : null;
        return `<div class="mx-cell mx-${r} ${highlight === t ? 'on' : ''}"><span class="mx-t">${t}</span>${n != null ? `<span class="mx-n">${n}</span>` : ''}</div>`;
      }).join('')}`).join('')}
    </div>`;
  }

  /* ════════════════ セッション開始 ════════════════ */
  function resolveMode(pref) {
    if (pref && pref !== 'auto') return pref;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse) return 'full';
    return window.innerWidth < 760 ? 'iphone' : 'ipad-landscape';
  }

  function startSession(pid, group, settings) {
    const start = new Date();
    const ctx = buildCtx(settings, start);
    const emails = buildEmails(ctx, start);
    const mode = resolveMode(settings.device);
    const session = new LOG.Session({
      participantId: pid, group: group, appVersion: C.appVersion,
      settings: Object.assign({}, settings),
      emails: emails.map((e) => ({ id: e.id, suspicious: e.suspicious, subject: e.subject, from: `${e.from.name} <${e.from.address}>` })),
      env: { userAgent: navigator.userAgent, viewport: `${window.innerWidth}x${window.innerHeight}`, deviceMode: mode, language: navigator.language }
    });
    S = {
      session, settings, ctx, emails, start, mode,
      layer: 'home', wide: false, ended: false, endAt: null, clockIv: null,
      mail: { view: 'list', box: 'inbox', openId: null, addrShown: false, editing: false, sel: new Set(), query: '' },
      browser: null, viewAcc: 0, openSince: null, lastMinute: -1
    };
    window.onbeforeunload = (e) => { if (S && !S.ended) { e.preventDefault(); e.returnValue = ''; } };
    renderDevice();
  }

  /* ════════════════ 端末 ════════════════ */
  const DIMS = { 'ipad-landscape': [1180, 820], 'ipad-portrait': [820, 1180], iphone: [390, 844] };

  function renderDevice() {
    document.body.className = 'is-device';
    root.innerHTML = `
    <div class="stage mode-${S.mode}" id="stage">
      <div class="device-wrap" id="deviceWrap">
        <div class="device ${S.mode === 'iphone' ? 'dev-phone' : 'dev-tablet'}" id="device">
          <div class="screen" id="screen">
            <div class="sb" id="statusbar"></div>
            <div class="layer layer-home" id="home"></div>
            <div class="layer layer-app" id="mailApp" hidden></div>
            <div class="layer layer-app" id="browserApp" hidden></div>
            <button class="homebar" data-act="home" aria-label="ホームに戻る"><span></span></button>
            <div class="ovl" id="ovl"></div>
            <div class="toasts" id="toasts"></div>
          </div>
        </div>
      </div>
    </div>`;
    $('#screen').dataset.layer = 'home';
    layoutDevice();
    bindScreen();
    renderStatusBar();
    renderHome();
    S.clockIv = setInterval(tick, 250);
    showBriefing();
  }

  function layoutDevice() {
    const wrap = $('#deviceWrap'), dev = $('#device'), screen = $('#screen');
    if (!wrap) return;
    if (S.mode === 'full') {
      wrap.style.width = wrap.style.height = '';
      dev.style.transform = '';
      S.wide = window.innerWidth >= 700;
    } else {
      const [w, h] = DIMS[S.mode];
      const bez = S.mode === 'iphone' ? 13 : 17;
      const W = w + bez * 2, H = h + bez * 2;
      const scale = Math.min((window.innerWidth - 32) / W, (window.innerHeight - 32) / H, 1);
      screen.style.width = w + 'px';
      screen.style.height = h + 'px';
      dev.style.transform = `scale(${scale})`;
      wrap.style.width = W * scale + 'px';
      wrap.style.height = H * scale + 'px';
      S.wide = w >= 700;
    }
    screen.classList.toggle('wide', S.wide);
    screen.classList.toggle('narrow', !S.wide);
  }

  let resizeT = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (!S || !$('#screen')) return;
      const was = S.wide;
      layoutDevice();
      if (was !== S.wide) { renderHome(); if (S.layer === 'mail') renderMail(); }
    }, 120);
  });

  /* ── ステータスバー ── */
  function renderStatusBar() {
    const sb = $('#statusbar');
    const now = new Date();
    const full = S.mode === 'full';
    const timerOn = S.endAt && S.settings.showTimer;
    const finishOn = S.endAt && S.settings.allowFinish;
    sb.className = 'sb' + (S.layer === 'home' ? ' sb-light' : '') + (full ? ' sb-full' : '');
    sb.innerHTML = `
      <span class="sb-time">${full ? '' : `${hm(now)}${S.wide ? `<span class="sb-date">${now.getMonth() + 1}月${now.getDate()}日(${WD[now.getDay()]})</span>` : ''}`}</span>
      <span class="sb-mid">
        ${timerOn ? `<span class="sb-timer" id="sbTimerWrap">残り <b id="sbTimer">${fmtRemain(S.endAt - Date.now())}</b></span>` : ''}
        ${finishOn ? '<button class="sb-finish" data-act="finish">終了</button>' : ''}
      </span>
      <span class="sb-right">${full ? '' : `${icon('wifi', 'ic-wifi', 2)}<span class="sb-pct">87%</span>${window.PhishIcons.battery(87)}`}</span>`;
    S.lastMinute = now.getMinutes();
  }

  function tick() {
    if (!S || S.ended) return;
    const now = new Date();
    if (now.getMinutes() !== S.lastMinute) renderStatusBar();
    if (!S.endAt) return;
    const rem = S.endAt - Date.now();
    const el = document.getElementById('sbTimer');
    if (el) {
      el.textContent = fmtRemain(Math.max(0, rem));
      el.parentElement.classList.toggle('low', rem <= 60000);
    }
    if (rem <= 0) { log('time_up', {}); endSession('time_up'); }
  }

  /* ── ホーム画面 ── */
  function unreadCount() { return S.emails.filter((e) => e.st.box === 'inbox' && !e.st.read).length; }

  function appIcon(a, inDock) {
    const n = a.id === 'mail' ? unreadCount() : 0;
    const glyph = a.id === 'calendar'
      ? `<span class="cal-g"><small>${WD[S.start.getDay()]}曜日</small><b>${S.start.getDate()}</b></span>`
      : icon(a.g, '', 1.7);
    return `<button class="app" data-act="app" data-app="${a.id}">
      <span class="app-ic ${a.cls}">${glyph}${n ? `<span class="badge">${n}</span>` : ''}</span>
      ${inDock ? '' : `<span class="app-label">${a.label}</span>`}</button>`;
  }

  function renderHome() {
    const t = addDays(S.start, 1);
    const grid = APPS.filter((a) => DOCK.indexOf(a.id) < 0);
    $('#home').innerHTML = `
      <div class="home-main">
        <div class="widgets">
          <div class="widget w-cal">
            <div class="w-cal-top"><span>${WD[S.start.getDay()]}曜日</span><b>${S.start.getDate()}</b></div>
            <ul class="w-ev">
              <li><i class="dot-g"></i><span>放課後<br><b>図書の返却</b></span></li>
              <li><i class="dot-b"></i><span>明日 ${t.getMonth() + 1}/${t.getDate()} 3限<br><b>情報I(第8回)</b></span></li>
            </ul>
          </div>
          <div class="widget w-weather">
            <span class="w-w-place">市内</span><b class="w-w-temp">12°</b>
            ${icon('cloudsun', 'w-w-ic', 1.6)}<span class="w-w-desc">晴れ時々くもり<br>最高 15° 最低 6°</span>
          </div>
        </div>
        <div class="app-grid">${grid.map((a) => appIcon(a)).join('')}</div>
      </div>
      <div class="dock">${DOCK.map((id) => appIcon(APPS.find((a) => a.id === id), true)).join('')}</div>`;
  }

  function showBriefing() {
    const b = C.briefing;
    const lines = b.lines.map((l) => `<p>${esc(tpl(l, S.ctx))}</p>`).join('');
    const el = document.createElement('div');
    el.className = 'brief-back';
    el.innerHTML = `<div class="brief"><span class="brief-ic">${icon('mail', '', 1.7)}</span><h3>${esc(b.title)}</h3>${lines}<button class="brief-btn">${esc(b.button)}</button></div>`;
    el.querySelector('.brief-btn').addEventListener('click', (ev) => {
      ev.stopPropagation();
      el.remove();
      log('briefing_accept', {});
      setTimeout(showNotification, 600);
    });
    $('#ovl').appendChild(el);
  }

  function showNotification() {
    if (!S || S.ended || S.session.t0 != null) return;
    const el = document.createElement('button');
    el.className = 'notif';
    el.innerHTML = `<span class="app-ic ai-mail notif-ic">${icon('mail', '', 1.7)}</span><span class="notif-text"><b>メール</b><span>新着メッセージが ${S.emails.length} 件あります</span></span><span class="notif-time">いま</span>`;
    el.addEventListener('click', (ev) => { ev.stopPropagation(); el.remove(); if (!S.ended) openMailApp('notification'); });
    $('#screen').appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 400); }, 5000);
  }

  /* ── レイヤー切り替え ── */
  function setLayer(name) {
    const prev = S.layer;
    if (prev === name) return;
    if (prev === 'mail' && S.openSince) { S.viewAcc += Date.now() - S.openSince; S.openSince = null; }
    S.layer = name;
    $('#screen').dataset.layer = name;
    $('#home').hidden = false;
    $('#mailApp').hidden = name !== 'mail';
    $('#browserApp').hidden = name !== 'browser';
    const el = name === 'mail' ? $('#mailApp') : name === 'browser' ? $('#browserApp') : null;
    if (name === 'mail') { renderMail(); if (S.mail.openId) S.openSince = Date.now(); }
    if (name === 'browser') renderBrowser();
    if (name === 'home') renderHome();
    if (el) { el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
    renderStatusBar();
  }

  function openMailApp(via) {
    log('app_tap', { app: 'mail', label: 'メール', via: via || 'icon' });
    const first = S.session.startClock();
    if (first) {
      S.endAt = Date.now() + S.settings.timeLimitSec * 1000;
      const n = $('.notif'); if (n) n.remove();
    } else {
      log('mail_app_open', {});
    }
    setLayer('mail');
  }

  /* ════════════════ メールアプリ ════════════════ */
  function visibleEmails() {
    const q = S.mail.query.trim().toLowerCase();
    return S.emails.filter((e) => e.st.box === S.mail.box).filter((e) => !q ||
      (e.subject + ' ' + e.from.name + ' ' + e.from.address + ' ' + e.preview).toLowerCase().indexOf(q) >= 0);
  }

  function renderMail() {
    const app = $('#mailApp');
    const m = S.mail;
    const prevList = $('#listScroll'), prevDetail = $('#detailScroll');
    const keepList = prevList ? prevList.scrollTop : 0;
    const keepDetail = prevDetail ? prevDetail.scrollTop : 0;
    const sameDetail = app.dataset.detail === (m.openId || '');
    const slide = !sameDetail && m.openId && !S.wide ? ' slide' : '';
    app.innerHTML = `<div class="mail ${m.openId ? 'show-detail' : ''}">
      <section class="pane pane-list">${m.view === 'boxes' ? boxesHTML() : listHTML()}</section>
      <section class="pane pane-detail${slide}">${detailHTML()}</section></div>`;
    app.dataset.detail = m.openId || '';
    const ls = $('#listScroll'); if (ls) ls.scrollTop = keepList;
    const ds = $('#detailScroll'); if (ds && sameDetail) ds.scrollTop = keepDetail;
    const search = $('#mailSearch');
    if (search) search.addEventListener('input', onSearch);
  }

  function boxesHTML() {
    return `<header class="nav"><span></span><span class="nav-title"></span><span></span></header>
      <div class="pane-scroll" id="listScroll"><h1 class="large-title">メールボックス</h1>
      <div class="boxes">${Object.keys(BOXES).map((k) => {
        const n = k === 'inbox' ? unreadCount() : S.emails.filter((e) => e.st.box === k).length;
        return `<button class="box-row" data-act="box" data-box="${k}">${icon(BOXES[k].icon, 'box-ic')}<span class="box-name">${BOXES[k].label}</span><span class="box-n">${n || ''}</span>${icon('chevR', 'box-chev', 2)}</button>`;
      }).join('')}</div></div>
      <footer class="tb"><span></span><span class="tb-status"></span><button class="tb-btn" data-act="compose" aria-label="新規メール">${icon('compose')}</button></footer>`;
  }

  function listHTML() {
    const m = S.mail;
    const rows = visibleEmails();
    const unread = rows.filter((e) => !e.st.read).length;
    const n = m.sel.size;
    return `<header class="nav">
        <button class="nav-back" data-act="boxes">${icon('chevL', 'ic-nav', 2.3)}<span>メールボックス</span></button>
        <span class="nav-title"></span>
        <button class="nav-btn" data-act="edit">${m.editing ? '完了' : '編集'}</button>
      </header>
      <div class="pane-scroll" id="listScroll">
        <h1 class="large-title">${BOXES[m.box].label}</h1>
        <label class="search">${icon('search')}<input id="mailSearch" type="search" placeholder="検索" value="${esc(m.query)}" autocomplete="off" enterkeyhint="search"></label>
        <div class="mlist ${m.editing ? 'editing' : ''}" id="mlist">${rows.length ? rows.map(rowHTML).join('') : '<div class="empty">メールはありません</div>'}</div>
      </div>
      <footer class="tb">${m.editing
        ? `<button class="tb-text" data-act="sel-report" ${n ? '' : 'disabled'}>報告${n ? `(${n})` : ''}</button><span class="tb-status">${n ? `${n}件を選択中` : 'メールを選択'}</span><button class="tb-text" data-act="sel-trash" ${n ? '' : 'disabled'}>ゴミ箱へ${n ? `(${n})` : ''}</button>`
        : `<span></span><span class="tb-status">たった今更新<small>${unread ? `未開封 ${unread}件` : ''}</small></span><button class="tb-btn" data-act="compose" aria-label="新規メール">${icon('compose')}</button>`}
      </footer>`;
  }

  function rowHTML(e) {
    const m = S.mail;
    const swipe = m.box === 'inbox' && !m.editing;
    return `<div class="mrow ${e.st.read ? '' : 'unread'} ${m.sel.has(e.id) ? 'selected' : ''} ${m.openId === e.id && S.wide ? 'current' : ''}" data-id="${e.id}">
      ${swipe ? `<div class="mrow-acts"><button class="sw-report" data-act="row-report" data-id="${e.id}">${icon('report')}<span>報告</span></button><button class="sw-trash" data-act="row-trash" data-id="${e.id}">${icon('trash')}<span>ゴミ箱</span></button></div>` : ''}
      <div class="mrow-main ${swipe ? 'swipeable' : ''}" data-act="row" data-id="${e.id}">
        <span class="mrow-check">${icon('check', '', 2.8)}</span>
        <span class="mrow-dot"></span>
        <div class="mrow-text">
          <div class="mrow-l1"><span class="mrow-from">${esc(e.from.name)}</span><span class="mrow-time">${esc(e.listTime)}</span>${icon('chevR', 'mrow-chev', 2.2)}</div>
          <div class="mrow-subj">${e.attachments.length ? icon('clip', 'mrow-clip', 2) : ''}<span>${esc(e.subject)}</span></div>
          <div class="mrow-prev">${esc(e.preview)}</div>
        </div>
      </div></div>`;
  }

  function detailHTML() {
    const e = S.mail.openId ? byId(S.mail.openId) : null;
    if (!e) return `<div class="detail-empty">${S.wide ? '<span>メッセージが選択されていません</span>' : ''}</div>`;
    const showAddr = S.settings.showSenderAddress || S.mail.addrShown;
    const backLabel = S.mail.view === 'boxes' ? 'メールボックス' : BOXES[S.mail.box].label;
    return `<header class="nav nav-detail">
        <button class="nav-back narrow-only" data-act="back">${icon('chevL', 'ic-nav', 2.3)}<span>${backLabel}</span></button>
        <span class="nav-flex"></span>
        <div class="nav-actions">
          ${e.st.box === 'reported' ? '<span class="nav-note">報告済み</span>' : `<button class="act-btn act-report" data-act="report">${icon('report')}<span>報告</span></button>`}
          ${e.st.box === 'trash' ? '' : `<button class="act-btn" data-act="trash" aria-label="ゴミ箱">${icon('trash')}</button>`}
          <button class="act-btn" data-act="reply" aria-label="返信・転送">${icon('reply')}</button>
        </div>
      </header>
      <div class="pane-scroll detail-scroll" id="detailScroll">
        <article class="msg">
          <div class="msg-head">
            <span class="avatar">${icon('person', '', 1.6)}</span>
            <div class="msg-meta">
              <div class="msg-l1"><span class="msg-from">${esc(e.from.name)}</span><span class="msg-date">${esc(e.detailTime)}</span></div>
              <div class="msg-l2">宛先: ${esc(S.ctx.student)}${S.settings.showSenderAddress ? '' : ` <button class="link-btn" data-act="sender-details">${showAddr ? '隠す' : '詳細'}</button>`}</div>
              ${showAddr ? `<dl class="msg-addrs"><dt>差出人</dt><dd>${esc(e.from.name)} &lt;${esc(e.from.address)}&gt;</dd><dt>宛先</dt><dd>${esc(S.ctx.student)} &lt;${esc(S.ctx.studentAddr)}&gt;</dd><dt>日付</dt><dd>${esc(e.fullDate)}</dd></dl>` : ''}
            </div>
          </div>
          <h2 class="msg-subj">${esc(e.subject)}</h2>
          <div class="msg-body">${e.bodyHtml}</div>
          ${e.attachments.length ? `<div class="atts">${e.attachments.map((a) => `
            <button class="att" data-act="attachment" data-att="${a.id}">
              <span class="att-ic att-${a.kind}">${icon(a.kind === 'zip' ? 'zip' : 'doc', '', 1.6)}<b>${a.kind.toUpperCase()}</b></span>
              <span class="att-text"><span class="att-name">${esc(a.name)}</span><span class="att-sub">${esc(a.size)}${a.kind === 'zip' ? ' ・ タップしてダウンロード' : ''}</span></span>
            </button>`).join('')}</div>` : ''}
        </article>
      </div>`;
  }

  function openEmail(id) {
    const e = byId(id);
    if (!e) return;
    if (S.mail.openId && S.mail.openId !== id) closeEmail();
    if (S.mail.openId === id) return;
    S.mail.openId = id;
    S.mail.addrShown = false;
    S.viewAcc = 0;
    S.openSince = Date.now();
    e.st.read = true;
    log('email_open', { emailId: id, suspicious: e.suspicious, box: e.st.box });
    renderMail();
    const ds = $('#detailScroll'); if (ds) ds.scrollTop = 0;
  }

  function closeEmail() {
    if (!S.mail.openId) return;
    const e = byId(S.mail.openId);
    const viewMs = S.viewAcc + (S.openSince ? Date.now() - S.openSince : 0);
    log('email_close', { emailId: e.id, suspicious: e.suspicious, viewMs });
    S.mail.openId = null;
    S.openSince = null;
    S.viewAcc = 0;
  }

  let searchT = null;
  function onSearch(ev) {
    S.mail.query = ev.target.value;
    const list = $('#mlist');
    const rows = visibleEmails();
    list.innerHTML = rows.length ? rows.map(rowHTML).join('') : '<div class="empty">一致するメールはありません</div>';
    clearTimeout(searchT);
    searchT = setTimeout(() => { if (S.mail.query.trim()) log('search', { query: S.mail.query.trim() }); }, 900);
  }

  /* ── 報告・ゴミ箱 ── */
  function confirmReport(ids, via) {
    const one = ids.length === 1 ? byId(ids[0]) : null;
    sheet({
      title: '不審なメールとして報告',
      message: one ? `「${one.subject}」を学校の情報セキュリティ担当に報告します。報告したメールは「報告済み」に移動します。`
        : `選択した${ids.length}件のメールを学校の情報セキュリティ担当に報告します。報告したメールは「報告済み」に移動します。`,
      actions: [{ label: '報告する', style: 'warn', onClick: () => doReport(ids, via) }]
    });
  }

  function doReport(ids, via) {
    ids.forEach((id) => {
      const e = byId(id);
      if (!e || e.st.box === 'reported') return;
      if (S.mail.openId === id) closeEmail();
      log('report', { emailId: id, suspicious: e.suspicious, via, opened: e.st.read });
      e.st.box = 'reported';
    });
    S.mail.sel.clear();
    S.mail.editing = false;
    renderMail();
    toast('報告しました。ご協力ありがとうございます。');
  }

  function doTrash(ids, via) {
    ids.forEach((id) => {
      const e = byId(id);
      if (!e || e.st.box === 'trash') return;
      if (S.mail.openId === id) closeEmail();
      log('trash', { emailId: id, suspicious: e.suspicious, via });
      e.st.box = 'trash';
    });
    S.mail.sel.clear();
    S.mail.editing = false;
    renderMail();
    toast(ids.length > 1 ? `${ids.length}件をゴミ箱に移動しました` : 'ゴミ箱に移動しました');
  }

  /* ── リンク・添付 ── */
  function openLink(emailId, linkId, via) {
    const e = byId(emailId);
    const l = e && e.links[linkId];
    if (!l) return;
    log('link_open', { emailId, suspicious: e.suspicious, linkId, url: l.url, page: l.page, lure: !!l.lure, via });
    openBrowser(l.page, l.url, 'mail', emailId);
  }

  function linkMenu(emailId, linkId) {
    const e = byId(emailId);
    const l = e && e.links[linkId];
    if (!l) return;
    log('link_inspect', { emailId, suspicious: e.suspicious, linkId, url: l.url, method: 'longpress' });
    sheet({
      title: 'リンク先',
      message: l.url,
      mono: true,
      actions: [
        { label: '開く', onClick: () => openLink(emailId, linkId, 'longpress') },
        { label: 'リンクをコピー', onClick: () => toast('コピーしました') }
      ]
    });
  }

  function openAttachment(emailId, attId) {
    const e = byId(emailId);
    const a = e && e.attachments.find((x) => x.id === attId);
    if (!a) return;
    log('attachment_open', { emailId, suspicious: e.suspicious, file: a.name, lure: !!a.lure });
    if (a.lure) {
      log('download_prompt', { emailId, suspicious: true, file: a.name, source: 'attachment' });
      sheet({
        title: a.name,
        message: `ZIPアーカイブ ・ ${a.size}\nこのファイルをダウンロードしますか?`,
        actions: [{ label: 'ダウンロード', style: 'bold', onClick: () => runDownload(a.name, () => fire(emailId, a.name, 'attachment')) }],
        onCancel: () => log('download_cancel', { emailId, suspicious: true, file: a.name, source: 'attachment' })
      });
    } else {
      const body = DATA.previews[a.preview] ? DATA.previews[a.preview](S.ctx) : '<div class="doc"><p>プレビューできません</p></div>';
      modal(`<div class="qv"><header class="qv-top"><button data-m="close">完了</button><b>${esc(a.name)}</b><span></span></header><div class="qv-body">${body}</div></div>`, { close: (b, close) => close() }, 'modal-full');
    }
  }

  /* ── ダウンロードと「発火」 ── */
  function runDownload(file, done) {
    const el = document.createElement('div');
    el.className = 'dl-panel';
    el.innerHTML = `<span class="dl-ic">${icon('download', '', 2)}</span><div class="dl-text"><b>${esc(file)}</b><span class="dl-bar"><i></i></span><small>ダウンロード中…</small></div>`;
    $('#ovl').appendChild(el);
    requestAnimationFrame(() => el.classList.add('run'));
    setTimeout(() => {
      if (!S || S.ended) return;
      el.querySelector('small').textContent = '完了';
      setTimeout(() => { el.remove(); done(); }, 350);
    }, 1500);
  }

  function fire(emailId, file, source) {
    if (!S || S.ended) return;
    log('download', { emailId, suspicious: true, file, source, lure: true, effect: S.settings.fireEffect });
    const mode = S.settings.fireEffect;
    if (mode === 'alert') {
      modal(`<div class="fire"><span class="fire-ic">${icon('warn', '', 1.8)}</span><h3>警告:不審なプログラムが実行されました</h3>
        <p>ダウンロードした「${esc(file)}」には、端末の情報を外部に送信するプログラムが含まれていました。</p>
        <p class="fire-note">※ これは訓練用の表示です。実際の被害はありません。</p>
        <button data-m="close">閉じる</button></div>`, { close: (b, close) => close() }, 'modal-fire');
    } else if (mode === 'subtle') {
      const sp = document.createElement('div');
      sp.className = 'busy';
      sp.innerHTML = `<div class="busy-card"><span class="spinner"></span><span>「${esc(file)}」を開いています…</span></div>`;
      $('#ovl').appendChild(sp);
      setTimeout(() => {
        sp.remove();
        if (!S || S.ended) return;
        dialog({ title: `“${file}”を開けませんでした`, message: 'ファイルが破損しているか、この端末では表示できない形式です。', buttons: [{ label: 'OK', style: 'bold' }] });
      }, 1300);
    } else {
      toast('ダウンロードが完了しました');
    }
  }

  /* ════════════════ ブラウザ ════════════════ */
  function openBrowser(page, url, returnTo, emailId) {
    S.browser = { page, url, returnTo, emailId: emailId || null, urlOpen: false };
    if (S.layer === 'browser') renderBrowser(); else setLayer('browser');
  }

  function renderBrowser() {
    const b = S.browser;
    const pg = DATA.pages[b.page] || DATA.pages['browser-home'];
    const h = hostOf(b.url);
    const isUrl = /^https?:/.test(b.url);
    $('#browserApp').innerHTML = `<div class="br">
      <header class="br-top">
        <button class="br-back" data-act="br-close">${icon('chevL', 'ic-nav', 2.3)}<span>${b.returnTo === 'home' ? 'ホーム' : 'メール'}</span></button>
        <button class="br-url ${b.urlOpen ? 'open' : ''}" data-act="br-url">${isUrl && h.secure ? icon('lock', 'ic-lock', 2.2) : ''}<span>${esc(b.urlOpen ? b.url : h.name)}</span></button>
        <button class="br-done" data-act="br-close">完了</button>
      </header>
      <div class="br-page" id="brPage">${pg.render(S.ctx, { icon })}</div></div>`;
  }

  /* ════════════════ 画面上の操作 ════════════════ */
  function bindScreen() {
    const screen = $('#screen');
    // 長押し・スワイプの直後に指を離したときの「意図しないタップ」を止める
    screen.addEventListener('click', (e) => {
      if (Date.now() < ignoreClicksUntil) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    screen.addEventListener('click', onClick);
    screen.addEventListener('contextmenu', (e) => e.preventDefault());
    screen.addEventListener('pointerdown', onPointerDown);
    screen.addEventListener('pointermove', onPointerMove);
    screen.addEventListener('pointerup', onPointerUp);
    screen.addEventListener('pointercancel', onPointerUp);
    screen.addEventListener('pointerover', onPointerOver);
    screen.addEventListener('pointerout', onPointerOut);
    screen.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('mlink')) { e.preventDefault(); e.target.click(); }
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  let ignoreClicksUntil = 0;

  function onClick(ev) {
    if (!S || S.ended) return;
    const link = ev.target.closest('.mlink');
    if (link) { ev.preventDefault(); openLink(S.mail.openId, link.dataset.link, 'tap'); return; }
    const t = ev.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    const m = S.mail;
    switch (act) {
      case 'home':
        if (S.layer !== 'home') { log('go_home', { from: S.layer }); setLayer('home'); }
        break;
      case 'app': {
        const id = t.dataset.app;
        const a = APPS.find((x) => x.id === id);
        if (id === 'mail') { openMailApp('icon'); break; }
        log('app_tap', { app: id, label: a.label });
        if (id === 'browser') openBrowser('browser-home', 'お気に入り', 'home');
        else if (id === 'portal') openBrowser('portal', `https://portal.${S.ctx.domain}/`, 'home');
        else { log('unavailable_app', { app: id, label: a.label }); toast(`「${a.label}」はこの訓練では使用できません`); }
        break;
      }
      case 'finish':
        dialog({
          title: 'メールの確認を終了しますか?', message: '終了すると、このあとは操作できなくなります。',
          buttons: [{ label: '続ける' }, { label: '終了する', style: 'bold', onClick: () => { log('finish_request', {}); endSession('finished'); } }]
        });
        break;
      case 'boxes':
        closeEmail(); m.view = 'boxes'; m.editing = false; m.sel.clear(); renderMail();
        break;
      case 'box':
        m.view = 'list'; m.box = t.dataset.box; m.query = '';
        log('mailbox_view', { box: BOXES[m.box].label });
        renderMail();
        break;
      case 'edit':
        if (m.editing) { m.editing = false; m.sel.clear(); log('edit_mode', { on: false }); }
        else { closeIfNarrow(); m.editing = true; log('edit_mode', { on: true }); }
        renderMail();
        break;
      case 'row': {
        const row = t.closest('.mrow');
        if (row.classList.contains('swiped')) { closeSwipes(); break; }
        if (closeSwipes()) break;
        if (m.editing) {
          const id = t.dataset.id;
          if (m.sel.has(id)) m.sel.delete(id); else m.sel.add(id);
          renderMail();
        } else openEmail(t.dataset.id);
        break;
      }
      case 'row-report': closeSwipes(); confirmReport([t.dataset.id], 'swipe'); break;
      case 'row-trash': closeSwipes(); doTrash([t.dataset.id], 'swipe'); break;
      case 'sel-report': if (m.sel.size) confirmReport(Array.from(m.sel), 'edit'); break;
      case 'sel-trash': if (m.sel.size) doTrash(Array.from(m.sel), 'edit'); break;
      case 'back': closeEmail(); renderMail(); break;
      case 'report': if (m.openId) confirmReport([m.openId], 'detail'); break;
      case 'trash': if (m.openId) doTrash([m.openId], 'detail'); break;
      case 'reply': {
        const id = m.openId;
        sheet({
          title: '', message: '',
          actions: [
            { label: '返信', onClick: () => { log('reply_attempt', { emailId: id, suspicious: byId(id).suspicious, kind: 'reply' }); toast('この訓練では返信・転送は使用できません'); } },
            { label: '転送', onClick: () => { log('reply_attempt', { emailId: id, suspicious: byId(id).suspicious, kind: 'forward' }); toast('この訓練では返信・転送は使用できません'); } }
          ]
        });
        break;
      }
      case 'compose': log('compose_attempt', {}); toast('この訓練では新しいメールは作成できません'); break;
      case 'sender-details':
        m.addrShown = !m.addrShown;
        if (m.addrShown) log('sender_details', { emailId: m.openId, suspicious: byId(m.openId).suspicious });
        renderMail();
        break;
      case 'attachment': openAttachment(m.openId, t.dataset.att); break;
      case 'br-close': {
        const back = S.browser.returnTo;
        log('browser_close', { url: S.browser.url });
        setLayer(back === 'home' ? 'home' : 'mail');
        break;
      }
      case 'br-url':
        S.browser.urlOpen = !S.browser.urlOpen;
        if (S.browser.urlOpen && /^https?:/.test(S.browser.url)) log('url_inspect', { url: S.browser.url, emailId: S.browser.emailId || undefined });
        renderBrowser();
        break;
      case 'br-go':
        log('link_open', { url: t.dataset.url, page: t.dataset.page, lure: false, via: 'bookmark' });
        openBrowser(t.dataset.page, t.dataset.url, S.browser.returnTo, null);
        break;
      case 'lure-item':
        log('lure_item_tap', { emailId: S.browser.emailId, suspicious: true });
        toast('プレビューできません。フォルダをダウンロードしてください');
        break;
      case 'lure-download': {
        const file = DATA.pages['phish-share'].file;
        const emailId = S.browser.emailId || 'S1';
        log('download_prompt', { emailId, suspicious: true, file, source: 'link' });
        dialog({
          title: `“${file}”をダウンロードしますか?`, message: hostOf(S.browser.url).name,
          buttons: [
            { label: 'キャンセル', onClick: () => log('download_cancel', { emailId, suspicious: true, file, source: 'link' }) },
            { label: 'ダウンロード', style: 'bold', onClick: () => runDownload(file, () => fire(emailId, file, 'link')) }
          ]
        });
        break;
      }
      case 'toast': toast(t.dataset.msg); break;
    }
  }

  function closeIfNarrow() { if (!S.wide && S.mail.openId) closeEmail(); }

  /* 長押し(リンク)・スワイプ(一覧)・長押し(実験者メニュー) */
  let press = null;   // リンクの長押し
  let swipe = null;   // 一覧のスワイプ
  let admin = null;   // ステータスバーの長押し

  function onPointerDown(ev) {
    if (!S || S.ended) return;
    const link = ev.target.closest('.mlink');
    if (link && ev.pointerType !== 'mouse') {
      press = { x: ev.clientX, y: ev.clientY, id: S.mail.openId, link: link.dataset.link, timer: setTimeout(() => {
        press.fired = true; ignoreClicksUntil = Infinity; linkMenu(press.id, press.link);
      }, 550) };
    }
    if (ev.target.closest('#statusbar') && !ev.target.closest('button')) {
      admin = setTimeout(experimenterMenu, 2000);
    }
    const main = ev.target.closest('.mrow-main.swipeable');
    if (main && ev.button === 0) {
      const row = main.closest('.mrow');
      swipe = { row, main, x: ev.clientX, y: ev.clientY, base: row.classList.contains('swiped') ? -SWIPE_W : 0, dx: 0, active: false, id: ev.pointerId };
    }
  }

  const SWIPE_W = 168;
  function onPointerMove(ev) {
    if (press && !press.fired && (Math.abs(ev.clientX - press.x) > 10 || Math.abs(ev.clientY - press.y) > 10)) { clearTimeout(press.timer); press = null; }
    if (!swipe) return;
    const dx = ev.clientX - swipe.x, dy = ev.clientY - swipe.y;
    const scale = deviceScale();
    if (!swipe.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe = null; return; }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        swipe.active = true;
        swipe.main.classList.add('dragging');
        try { swipe.main.setPointerCapture(swipe.id); } catch (e) { /* 対応していない環境 */ }
      } else return;
    }
    swipe.dx = dx / scale;
    const off = Math.max(-SWIPE_W - 30, Math.min(0, swipe.base + swipe.dx));
    swipe.main.style.transform = `translateX(${off}px)`;
  }

  function onPointerUp() {
    if (press) {
      clearTimeout(press.timer);
      if (press.fired) ignoreClicksUntil = Date.now() + 450;
      press = null;
    }
    if (admin) { clearTimeout(admin); admin = null; }
    if (!swipe) return;
    const s = swipe; swipe = null;
    if (!s.active) return;
    s.main.classList.remove('dragging');
    s.main.style.transform = '';
    const open = s.base + s.dx < -70;
    if (open) { closeSwipes(s.row); s.row.classList.add('swiped'); } else s.row.classList.remove('swiped');
    ignoreClicksUntil = Date.now() + 120;
  }

  function closeSwipes(except) {
    let closed = false;
    document.querySelectorAll('.mrow.swiped').forEach((r) => { if (r !== except) { r.classList.remove('swiped'); closed = true; } });
    return closed;
  }

  function deviceScale() {
    const dev = $('#device');
    if (!dev || !dev.style.transform) return 1;
    const m = /scale\(([\d.]+)\)/.exec(dev.style.transform);
    return m ? parseFloat(m[1]) : 1;
  }

  /* マウスを重ねたときのリンク先表示(PCで実施する場合) */
  let hover = null;
  function onPointerOver(ev) {
    if (ev.pointerType !== 'mouse' || !S || S.ended) return;
    const link = ev.target.closest('.mlink');
    if (!link || (hover && hover.el === link)) return;
    const e = byId(S.mail.openId);
    const l = e && e.links[link.dataset.link];
    if (!l) return;
    let tip = $('#hoverUrl');
    if (!tip) { tip = document.createElement('div'); tip.id = 'hoverUrl'; tip.className = 'hover-url'; $('#screen').appendChild(tip); }
    tip.textContent = l.url;
    tip.hidden = false;
    hover = { el: link, timer: setTimeout(() => log('link_inspect', { emailId: e.id, suspicious: e.suspicious, linkId: link.dataset.link, url: l.url, method: 'hover' }), 700) };
  }
  function onPointerOut(ev) {
    if (!hover) return;
    if (ev.relatedTarget && hover.el.contains(ev.relatedTarget)) return;
    clearTimeout(hover.timer);
    hover = null;
    const tip = $('#hoverUrl'); if (tip) tip.hidden = true;
  }

  function experimenterMenu() {
    admin = null;
    if (!S || S.ended) return;
    sheet({
      title: '実験者メニュー', message: '計測を中断して結果画面を開きます。ここまでの操作は記録されます。',
      actions: [{ label: '中断して結果を見る', style: 'danger', onClick: () => { log('abort', {}); endSession('aborted'); } }]
    });
  }

  /* ════════════════ 端末内のダイアログ類 ════════════════ */
  function dialog(o) {
    const el = document.createElement('div');
    el.className = 'dlg-back';
    el.innerHTML = `<div class="dlg" role="alertdialog"><div class="dlg-text"><h4>${esc(o.title)}</h4>${o.message ? `<p>${esc(o.message)}</p>` : ''}</div>
      <div class="dlg-btns ${o.buttons.length > 2 ? 'v' : ''}">${o.buttons.map((b, i) => `<button data-i="${i}" class="${b.style || ''}">${esc(b.label)}</button>`).join('')}</div></div>`;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const btn = ev.target.closest('button[data-i]');
      if (!btn) return;
      el.remove();
      const b = o.buttons[+btn.dataset.i];
      if (b.onClick) b.onClick();
    });
    $('#ovl').appendChild(el);
  }

  function sheet(o) {
    const el = document.createElement('div');
    el.className = 'sheet-back';
    const head = o.title || o.message ? `<div class="sheet-head">${o.title ? `<b>${esc(o.title)}</b>` : ''}${o.message ? `<p class="${o.mono ? 'mono' : ''}">${esc(o.message).replace(/\n/g, '<br>')}</p>` : ''}</div>` : '';
    el.innerHTML = `<div class="sheet"><div class="sheet-group">${head}${o.actions.map((a, i) => `<button data-i="${i}" class="${a.style || ''}">${esc(a.label)}</button>`).join('')}</div>
      <button class="sheet-cancel" data-i="cancel">キャンセル</button></div>`;
    const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 180); };
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const btn = ev.target.closest('button[data-i]');
      if (!btn && ev.target.closest('.sheet')) return;
      close();
      if (!btn || btn.dataset.i === 'cancel') { if (o.onCancel) o.onCancel(); return; }
      const a = o.actions[+btn.dataset.i];
      if (a.onClick) a.onClick();
    });
    $('#ovl').appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
  }

  function modal(html, handlers, cls) {
    const el = document.createElement('div');
    el.className = 'modal-back ' + (cls || '');
    el.innerHTML = `<div class="modal">${html}</div>`;
    const close = () => el.remove();
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const btn = ev.target.closest('[data-m]');
      if (btn && handlers[btn.dataset.m]) handlers[btn.dataset.m](btn, close);
    });
    $('#ovl').appendChild(el);
    return close;
  }

  function toast(msg) {
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    box.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, 2400);
  }

  /* ════════════════ 終了 ════════════════ */
  function endSession(reason) {
    if (!S || S.ended) return;
    if (S.layer === 'mail' && S.openSince) { S.viewAcc += Date.now() - S.openSince; S.openSince = null; }
    closeEmail();
    S.ended = true;
    clearInterval(S.clockIv);
    S.record = S.session.finish(reason === 'aborted' ? 'aborted' : reason);
    window.onbeforeunload = null;
    SYNC.flush();
    const ovl = $('#ovl');
    if (ovl) ovl.innerHTML = '';
    if (reason === 'aborted') { showResults(S.record); return; }
    const el = document.createElement('div');
    el.className = 'end';
    el.innerHTML = `<div class="end-card"><span class="end-ic">${icon('check', '', 2.4)}</span>
      <h3>${reason === 'time_up' ? '時間になりました' : 'メールの確認を終了しました'}</h3>
      <p>おつかれさまでした。<br>このまま端末を担当者に渡してください。</p>
      <button class="end-admin">担当者用</button></div>`;
    el.querySelector('.end-admin').addEventListener('click', (ev) => { ev.stopPropagation(); askPin(() => showResults(S.record)); });
    ovl.appendChild(el);
  }

  function askPin(ok) {
    if (!C.adminPin) { ok(); return; }
    let val = '';
    const el = document.createElement('div');
    el.className = 'pin-back';
    const draw = () => {
      el.innerHTML = `<div class="pin"><b>暗証番号</b><div class="pin-dots">${Array.from({ length: C.adminPin.length }, (_, i) => `<i class="${i < val.length ? 'on' : ''}"></i>`).join('')}</div>
        <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '←'].map((k) => k === '' ? '<span></span>' : `<button data-k="${k}">${k}</button>`).join('')}</div>
        <button class="pin-cancel" data-k="x">キャンセル</button></div>`;
    };
    draw();
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const b = ev.target.closest('[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      if (k === 'x') { el.remove(); return; }
      if (k === '←') val = val.slice(0, -1); else val += k;
      if (val.length >= C.adminPin.length) {
        if (val === C.adminPin) { el.remove(); ok(); return; }
        val = '';
        el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400);
      }
      draw();
    });
    $('#screen').appendChild(el);
  }

  /* ════════════════ サーバーとの同期の表示 ════════════════ */
  function serverStatusHTML() {
    const st = SYNC.state;
    const n = SYNC.pendingCount();
    let cls, text;
    if (st.status === 'disabled') { cls = 'off'; text = 'サーバーなし:記録はこの端末にのみ保存されます'; }
    else if (st.status === 'checking') { cls = 'wait'; text = 'サーバーに接続しています…'; }
    else if (st.status === 'online') {
      cls = n ? 'wait' : 'ok';
      text = st.syncing ? 'サーバーに送信しています…' : n ? `サーバー接続中 ・ 送信待ち ${n} 件` : 'サーバー接続中 ・ すべての記録を送信済み';
    } else {
      cls = 'bad';
      text = `サーバーに接続できません${n ? ` ・ 送信待ち ${n} 件` : ''}。記録は端末に保存され、接続が戻ると自動で送信します。`;
    }
    const btn = n && st.status !== 'disabled' && !st.syncing ? '<button class="btn btn-sm" data-sync-now>今すぐ送信</button>' : '';
    return `<div class="srv srv-${cls}" id="srvStatus" role="status"><i></i><span>${text}</span>${btn}</div>`;
  }

  const SYNC_LABEL = {
    synced: ['ok', 'サーバー保存済み'], pending: ['wait', '送信待ち(自動で再送します)'],
    rejected: ['bad', 'サーバーが受け付けませんでした'], local: ['off', 'この端末にのみ保存']
  };
  function syncLabel(rec, short) {
    const k = SYNC.recordStatus(rec);
    const [cls, text] = SYNC_LABEL[k];
    const shortText = { synced: '送信済', pending: '待ち', rejected: 'エラー', local: '—' }[k];
    return `<span class="sync sync-${cls}">${short ? shortText : text}</span>`;
  }

  function refreshSyncUI() {
    const a = document.getElementById('srvStatus');
    if (a) a.outerHTML = serverStatusHTML();
    const b = document.getElementById('syncState');
    if (b) b.innerHTML = syncLabel(LOG.Store.find(b.dataset.id));
    document.querySelectorAll('[data-sync-id]').forEach((el) => { el.innerHTML = syncLabel(LOG.Store.find(el.dataset.syncId), true); });
  }

  /* ════════════════ 結果画面 ════════════════ */
  function showResults(rec, from) {
    S = null;
    document.body.className = 'is-page';
    const s = rec.summary || LOG.summarize(rec);
    const c = s.counts;
    const st = rec.meta.settings || {};
    const per = Object.keys(s.perEmail).map((k) => s.perEmail[k]).sort((a, b) => (a.suspicious === b.suspicious ? a.id.localeCompare(b.id, 'en', { numeric: true }) : a.suspicious ? -1 : 1));
    const ems = {};
    (rec.meta.emails || []).forEach((e) => { ems[e.id] = e; });
    const yes = (v) => (v ? '<span class="y">●</span>' : '<span class="n">—</span>');
    root.innerHTML = `
    <div class="page">
      <header class="ph">
        <span class="ph-mark">${icon('report', '', 1.9)}</span>
        <div class="ph-title"><h1>結果:参加者 ${esc(rec.meta.participantId)}</h1>
          <p>${esc(rec.meta.group || 'グループ未設定')} ・ ${LOG.localTime(rec.startedAt)} ・ ${LOG.END_REASON[rec.endReason] || rec.endReason}</p>
          <p class="res-sync">${from === 'server' ? '<span class="sync sync-ok">サーバーの記録</span>' : `<span id="syncState" data-id="${esc(rec.id)}">${syncLabel(rec)}</span>`}</p></div>
        <button class="btn btn-ghost" data-r="data">${from === 'server' ? 'サーバーの記録' : '記録データ'}</button>
      </header>
      <section class="card res-top">
        <div class="res-type">
          <span class="type-badge tb-${s.touch}">${s.type}</span>
          <div class="res-lines"><p><b>${s.touch}</b> ${LOG.TYPE_TEXT[s.touch]}</p><p><b>${s.report}</b> ${LOG.TYPE_TEXT[s.report]}</p>
          ${!s.mailAppLaunched ? '<p class="warn-line">メールアプリが起動されないまま終了しました。</p>' : ''}
          <p class="muted">α の判定:${s.alphaRule === 'all' ? '不審メールを2件とも報告' : '不審メールを1件以上報告'} ・ 制限時間 ${st.timeLimitSec} 秒 ・ 演出 ${({ subtle: '気づかせない', alert: '警告画面', none: '完了表示' })[st.fireEffect] || st.fireEffect}</p></div>
        </div>
        ${matrixHTML(s.type)}
      </section>
      <section class="card">
        <h2>主な指標 <small>時間はメールアプリ起動からの経過(分:秒)</small></h2>
        <dl class="metrics">
          ${metric('不審メールの開封', `${c.suspiciousOpened} / ${s.suspiciousTotal} 件`, c.firstSuspiciousOpen != null ? `初回 ${fmtT(c.firstSuspiciousOpen)}` : '')}
          ${metric('リンク・添付のタップ', `${c.lureClicked} 件`, c.firstLureClick != null ? `初回 ${fmtT(c.firstLureClick)}` : '')}
          ${metric('ダウンロード(発火)', `${c.downloads} 件`, c.firstDownload != null ? `初回 ${fmtT(c.firstDownload)}` : (c.downloadCancels ? `取りやめ ${c.downloadCancels} 回` : ''), c.downloads ? 'bad' : '')}
          ${metric('不審メールの報告', `${c.suspiciousReported} / ${s.suspiciousTotal} 件`, c.firstReport != null ? `初回 ${fmtT(c.firstReport)}` : '', c.suspiciousReported ? 'good' : '')}
          ${metric('開かずに報告', `${s.reportedWithoutOpening} 件`, '')}
          ${metric('通常メールの開封', `${c.normalOpened} / ${s.normalTotal} 件`, '')}
          ${metric('通常メールの誤報告', `${c.falseReports} 件`, '')}
          ${metric('差出人アドレスの確認', `${c.senderChecked} 回`, '')}
          ${metric('リンク先URLの確認', `${c.linkInspected + c.urlInspected} 回`, '')}
          ${metric('ポータル・学校HPで確認', `${c.portalChecked} 回`, '')}
        </dl>
      </section>
      <section class="card">
        <h2>メールごとの行動</h2>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>ID</th><th>件名</th><th>開封</th><th>初回開封</th><th>表示(秒)</th><th>リンク・添付</th><th>DL</th><th>報告</th><th>ゴミ箱</th></tr></thead>
          <tbody>${per.map((p) => `<tr class="${p.suspicious ? 'row-s' : ''}">
            <td><span class="tag ${p.suspicious ? 'tag-s' : 'tag-n'}">${p.id}</span></td>
            <td class="td-subj">${esc(ems[p.id] ? ems[p.id].subject : p.subject)}</td>
            <td>${yes(p.opened)}</td><td class="num">${p.opened ? fmtT(p.firstOpen) : ''}</td><td class="num">${p.viewMs ? LOG.sec(p.viewMs) : ''}</td>
            <td>${p.suspicious ? yes(p.lureClicked) : ''}</td><td>${p.suspicious ? (p.downloaded ? '<span class="bad">発火</span>' : yes(0)) : ''}</td>
            <td>${p.reported ? `<span class="good">${fmtT(p.reportAt)}</span>` : yes(0)}</td><td>${yes(p.trashed)}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>
      <section class="card">
        <h2>操作の記録 <small>${rec.events.length} 件</small></h2>
        <ol class="timeline">${rec.events.map((ev) => {
          const cls = ev.type === 'download' ? 'ev-fire' : ev.type === 'report' ? (ev.suspicious ? 'ev-report' : 'ev-false') : (ev.suspicious ? 'ev-s' : '');
          return `<li class="${cls}"><time>${fmtT(ev.t)}</time><span>${esc(LOG.describe(ev, rec.meta))}</span></li>`;
        }).join('')}</ol>
      </section>
      <div class="actions">
        <button class="btn btn-primary" data-r="next">次の参加者へ</button>
        <button class="btn" data-r="debrief">参加者向けの解説</button>
        <button class="btn" data-r="csv">この結果をCSVで保存</button>
        <button class="btn" data-r="json">JSONで保存</button>
        <button class="btn btn-ghost" data-r="copy">CSVをコピー</button>
      </div>
    </div>`;
    root.querySelector('.actions').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-r]'); if (!b) return;
      const r = b.dataset.r;
      if (r === 'next') showSetup();
      if (r === 'debrief') showDebrief(rec, from);
      if (r === 'csv') saveFile(`result_${rec.meta.participantId}_${rec.id}.csv`, LOG.summaryCSV([rec]) , 'text/csv');
      if (r === 'json') saveFile(`result_${rec.meta.participantId}_${rec.id}.json`, JSON.stringify(rec, null, 2), 'application/json');
      if (r === 'copy') copyText(LOG.summaryCSV([rec]).replace(/^\uFEFF/, ''));
    });
    $('[data-r="data"]').addEventListener('click', () => (from === 'server' ? showServerData() : showData()));
    window.scrollTo(0, 0);
  }

  function metric(label, value, sub, cls) {
    return `<div class="metric ${cls || ''}"><dt>${label}</dt><dd><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
  }

  /* ════════════════ 参加者向けの解説 ════════════════ */
  function showDebrief(rec, from) {
    const s = rec.summary || LOG.summarize(rec);
    const ctx = buildCtx(rec.meta.settings || DEFAULTS, new Date(rec.startedAt));
    const items = DATA.emails.filter((e) => e.suspicious).map((src) => {
      const p = s.perEmail[src.id] || {};
      const did = [];
      did.push(p.opened ? 'このメールを開きました' : 'このメールは開きませんでした');
      if (p.lureClicked) did.push(src.lure === 'link' ? 'リンクを開きました' : '添付ファイルをタップしました');
      if (p.downloaded) did.push('ファイルをダウンロードしました(実際の攻撃なら、ここで端末が乗っ取られていた可能性があります)');
      did.push(p.reported ? '報告しました' : '報告はしませんでした');
      return `<article class="card db-mail">
        <div class="db-env"><div><span class="tag tag-s">不審</span><b>${esc(tpl(src.from.name, ctx))}</b> <code>&lt;${esc(tpl(src.from.address, ctx))}&gt;</code></div>
        <h3>${esc(tpl(src.subject, ctx))}</h3></div>
        <h4>見分けるポイント</h4><ul class="db-cues">${src.cues.map((c) => `<li>${esc(tpl(c, ctx))}</li>`).join('')}</ul>
        <h4>あなたの行動</h4><ul class="db-did">${did.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></article>`;
    }).join('');
    root.innerHTML = `<div class="page page-debrief">
      <header class="ph"><span class="ph-mark">${icon('report', '', 1.9)}</span><div class="ph-title"><h1>今回のメールのふりかえり</h1><p>受信した${(rec.meta.emails || []).length}件のうち、${s.suspiciousTotal}件が不審なメールでした。</p></div></header>
      ${items}
      <section class="card"><h2>不審なメールに気づいたら</h2>
        <ol class="db-tips">
          <li><b>差出人のアドレスを確認する。</b>名前は自由に名乗れます。学校のドメイン「${esc(ctx.domain)}」かどうかを1文字ずつ見ます。</li>
          <li><b>急がせる文面ほど立ち止まる。</b>「至急」「本日中」「未提出になる」は、考える時間を奪うための言葉です。</li>
          <li><b>リンクや添付を開く前に、別の方法で確かめる。</b>学習ポータルや学校のホームページ、先生への直接の確認など、メール以外の手段を使います。</li>
          <li><b>怪しいと思ったら報告する。</b>開いてしまった後でも、ダウンロードしてしまった後でも、早く報告するほど被害を小さくできます。</li>
        </ol></section>
      <div class="actions"><button class="btn btn-primary" data-d="back">結果に戻る</button></div></div>`;
    $('[data-d="back"]').addEventListener('click', () => showResults(rec, from));
    window.scrollTo(0, 0);
  }

  /* ════════════════ 記録データ一覧 ════════════════ */
  function showData() {
    S = null;
    document.body.className = 'is-page';
    const all = LOG.Store.list().slice().sort((a, b) => b.startedAt - a.startedAt);
    const counts = {};
    all.forEach((r) => { const t = (r.summary || LOG.summarize(r)).type; counts[t] = (counts[t] || 0) + 1; });
    root.innerHTML = `<div class="page">
      <header class="ph"><span class="ph-mark">${icon('report', '', 1.9)}</span><div class="ph-title"><h1>記録データ</h1><p>この端末に保存されている ${all.length} 件のセッション</p></div>
        ${SYNC.enabled() ? '<button class="btn" data-x="server">サーバーの記録(全端末)</button>' : ''}
        <button class="btn btn-ghost" data-x="setup">${icon('chevL', '', 2.2)} セットアップへ</button></header>
      ${SYNC.enabled() ? serverStatusHTML() : ''}
      <section class="card data-top">
        <div><h2>分類ごとの人数</h2>${matrixHTML(null, counts)}</div>
        <div class="exports"><h2>書き出し</h2>
          <button class="btn" data-x="sum" ${all.length ? '' : 'disabled'}>集計CSV(1人1行)</button>
          <button class="btn" data-x="ev" ${all.length ? '' : 'disabled'}>操作ログCSV(1操作1行)</button>
          <button class="btn" data-x="json" ${all.length ? '' : 'disabled'}>すべてJSON</button>
          <button class="btn btn-ghost" data-x="copy" ${all.length ? '' : 'disabled'}>集計CSVをコピー</button>
          <p class="hint">CSVはExcelでそのまま開けます(UTF-8・BOM付き)。列の意味は README を参照してください。</p></div>
      </section>
      <section class="card">
        <h2>セッション一覧</h2>
        ${all.length ? `<div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>開始</th><th>参加者ID</th><th>グループ</th><th>分類</th><th>不審開封</th><th>DL</th><th>報告</th><th>初回報告</th><th>終了</th>${SYNC.enabled() ? '<th>送信</th>' : ''}<th></th></tr></thead>
          <tbody>${all.map((r) => {
            const s = r.summary || LOG.summarize(r);
            return `<tr><td class="num">${LOG.localTime(r.startedAt)}</td><td><b>${esc(r.meta.participantId)}</b></td><td>${esc(r.meta.group || '')}</td>
              <td><span class="type-mini tb-${s.touch}">${s.type}</span></td><td class="num">${s.counts.suspiciousOpened}</td><td class="num">${s.counts.downloads}</td>
              <td class="num">${s.counts.suspiciousReported}</td><td class="num">${fmtT(s.counts.firstReport)}</td><td>${LOG.END_REASON[r.endReason] || r.endReason}</td>
              ${SYNC.enabled() ? `<td data-sync-id="${esc(r.id)}">${syncLabel(r, true)}</td>` : ''}
              <td class="row-btns"><button class="btn btn-sm" data-x="open" data-id="${r.id}">詳細</button><button class="btn btn-sm btn-danger-ghost" data-x="del" data-id="${r.id}">削除</button></td></tr>`;
          }).join('')}</tbody></table></div>
          <div class="actions actions-end"><button class="btn btn-danger-ghost" data-x="clear">すべて削除</button></div>`
          : '<p class="muted">まだ記録はありません。</p>'}
      </section></div>`;
    root.addEventListener('click', onDataClick);
    window.scrollTo(0, 0);
  }

  function onDataClick(ev) {
    const b = ev.target.closest('[data-x]');
    if (!b || !root.contains(b)) return;
    const all = LOG.Store.list();
    const stamp = new Date().toISOString().slice(0, 10);
    switch (b.dataset.x) {
      case 'setup': root.removeEventListener('click', onDataClick); showSetup(); break;
      case 'server': root.removeEventListener('click', onDataClick); showServerData(); break;
      case 'sum': saveFile(`phishsim_summary_${stamp}.csv`, LOG.summaryCSV(all), 'text/csv'); break;
      case 'ev': saveFile(`phishsim_events_${stamp}.csv`, LOG.eventsCSV(all), 'text/csv'); break;
      case 'json': saveFile(`phishsim_all_${stamp}.json`, JSON.stringify(all, null, 2), 'application/json'); break;
      case 'copy': copyText(LOG.summaryCSV(all).replace(/^﻿/, '')); break;
      case 'open': root.removeEventListener('click', onDataClick); showResults(LOG.Store.find(b.dataset.id), 'data'); break;
      case 'del': {
        const r = LOG.Store.find(b.dataset.id);
        pageConfirm('この記録を削除しますか?', `参加者 ${r.meta.participantId}(${LOG.localTime(r.startedAt)})の記録を削除します。元に戻せません。`, '削除する', () => {
          LOG.Store.remove(r.id); root.removeEventListener('click', onDataClick); showData();
        }, true);
        if (SYNC.enabled() && !r.syncedAt) pageToast('この記録はまだサーバーに送信されていません。削除すると失われます。');
        break;
      }
      case 'clear':
        pageConfirm('すべての記録を削除しますか?', `この端末に保存されている ${all.length} 件の記録をすべて削除します。先にCSVやJSONで書き出しておいてください。`, 'すべて削除', () => {
          LOG.Store.clear(); root.removeEventListener('click', onDataClick); showData();
        }, true);
        break;
    }
  }

  /* ════════════════ サーバーの記録(全端末) ════════════════ */
  const TOKEN_KEY = 'phishsim.adminToken';
  const getToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } };
  const setToken = (t) => { try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* 保存できない環境 */ } };
  let serverToken = '';

  function serverShell(inner) {
    S = null;
    document.body.className = 'is-page';
    root.innerHTML = `<div class="page" id="srvPage">
      <header class="ph"><span class="ph-mark">${icon('report', '', 1.9)}</span><div class="ph-title"><h1>サーバーの記録</h1><p>すべての端末から送信された記録(実験者用)</p></div>
        <button class="btn btn-ghost" data-s="local">${icon('chevL', '', 2.2)} この端末の記録へ</button></header>
      ${serverStatusHTML()}
      ${inner}</div>`;
    $('#srvPage').addEventListener('click', onServerClick);
    window.scrollTo(0, 0);
  }

  function showServerData(errorMsg) {
    serverToken = serverToken || getToken();
    if (!serverToken) {
      serverShell(`<section class="card"><h2>管理者トークン</h2>
        <form class="token-form" id="tokenForm" autocomplete="off">
          <input id="f-token" type="password" placeholder="デプロイ時に表示されたトークン" aria-label="管理者トークン" autocomplete="off">
          <button class="btn btn-primary" type="submit">表示する</button>
        </form>
        ${errorMsg ? `<p class="err">${esc(errorMsg)}</p>` : ''}
        <p class="hint">トークンはこのタブを閉じるまでブラウザに保持されます。参加者が使う端末では入力しないでください。</p></section>`);
      $('#tokenForm').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const t = $('#f-token').value.trim();
        if (!t) return;
        serverToken = t;
        showServerData();
      });
      $('#f-token').focus();
      return;
    }
    serverShell('<section class="card"><p class="muted">読み込んでいます…</p></section>');
    SYNC.adminList(serverToken).then((res) => {
      setToken(serverToken);
      renderServerList(res.sessions || []);
    }).catch((e) => {
      if (e.status === 401 || e.status === 403) { serverToken = ''; setToken(''); showServerData(e.message); return; }
      serverShell(`<section class="card"><p class="err">読み込めませんでした:${esc(e.message)}</p><button class="btn" data-s="reload">もう一度読み込む</button></section>`);
    });
  }

  let serverRows = [];
  function renderServerList(rows) {
    serverRows = rows;
    const counts = {};
    rows.forEach((r) => { counts[r.type] = (counts[r.type] || 0) + 1; });
    const groups = Array.from(new Set(rows.map((r) => r.group || ''))).filter(Boolean);
    serverShell(`<section class="card data-top">
        <div><h2>分類ごとの人数 <small>${rows.length} 人</small></h2>${matrixHTML(null, counts)}
          ${groups.length ? `<p class="hint">グループ:${groups.map(esc).join(' / ')}</p>` : ''}</div>
        <div class="exports"><h2>書き出し(全端末)</h2>
          <button class="btn" data-s="exp" data-name="summary.csv" ${rows.length ? '' : 'disabled'}>集計CSV(1人1行)</button>
          <button class="btn" data-s="exp" data-name="events.csv" ${rows.length ? '' : 'disabled'}>操作ログCSV(1操作1行)</button>
          <button class="btn" data-s="exp" data-name="all.json" ${rows.length ? '' : 'disabled'}>すべてJSON</button>
          <button class="btn btn-ghost" data-s="reload">最新の状態に更新</button>
          <button class="btn btn-ghost" data-s="logout">トークンを消す</button></div>
      </section>
      <section class="card"><h2>セッション一覧</h2>
        ${rows.length ? `<div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>開始</th><th>参加者ID</th><th>グループ</th><th>分類</th><th>不審開封</th><th>DL</th><th>報告</th><th>初回報告</th><th>終了</th><th>端末</th><th></th></tr></thead>
          <tbody>${rows.map((r) => {
            const c = (r.summary && r.summary.counts) || {};
            const env = (r.meta && r.meta.env) || {};
            return `<tr><td class="num">${LOG.localTime(r.startedAt)}</td><td><b>${esc(r.participantId)}</b></td><td>${esc(r.group || '')}</td>
              <td><span class="type-mini tb-${esc(r.touch)}">${esc(r.type)}</span></td><td class="num">${c.suspiciousOpened || 0}</td><td class="num">${c.downloads || 0}</td>
              <td class="num">${c.suspiciousReported || 0}</td><td class="num">${fmtT(c.firstReport)}</td><td>${LOG.END_REASON[r.endReason] || esc(r.endReason)}</td>
              <td>${esc({ full: '実機', 'ipad-landscape': 'PC(iPad枠)', 'ipad-portrait': 'PC(iPad縦)', iphone: 'PC(iPhone枠)' }[env.deviceMode] || env.deviceMode || '')}</td>
              <td class="row-btns"><button class="btn btn-sm" data-s="open" data-id="${esc(r.id)}">詳細</button><button class="btn btn-sm btn-danger-ghost" data-s="del" data-id="${esc(r.id)}">削除</button></td></tr>`;
          }).join('')}</tbody></table></div>` : '<p class="muted">まだサーバーに記録はありません。</p>'}
      </section>`);
  }

  function onServerClick(ev) {
    const b = ev.target.closest('[data-s]');
    if (!b) return;
    const stamp = new Date().toISOString().slice(0, 10);
    switch (b.dataset.s) {
      case 'local': showData(); break;
      case 'reload': showServerData(); break;
      case 'logout': serverToken = ''; setToken(''); showServerData(); break;
      case 'exp': {
        const name = b.dataset.name;
        b.disabled = true;
        SYNC.adminExport(serverToken, name)
          .then((blob) => saveBlob(`phishsim_${name.replace('.', `_${stamp}.`)}`, blob))
          .catch((e) => pageToast(`書き出せませんでした:${e.message}`))
          .then(() => { b.disabled = false; });
        break;
      }
      case 'open':
        SYNC.adminGet(serverToken, b.dataset.id).then((doc) => showResults(doc, 'server')).catch((e) => pageToast(`読み込めませんでした:${e.message}`));
        break;
      case 'del': {
        const r = serverRows.find((x) => x.id === b.dataset.id);
        pageConfirm('サーバーの記録を削除しますか?', `参加者 ${r ? r.participantId : ''}(${r ? LOG.localTime(r.startedAt) : ''})の記録をサーバーから削除します。元に戻せません。`, '削除する', () => {
          SYNC.adminDelete(serverToken, b.dataset.id).then(() => showServerData()).catch((e) => pageToast(`削除できませんでした:${e.message}`));
        }, true);
        break;
      }
    }
  }

  /* ════════════════ 書き出し・確認ダイアログ(実験者画面) ════════════════ */
  function saveBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    pageToast(`「${name}」を書き出しました`);
  }

  function saveFile(name, text, mime) {
    try {
      const blob = new Blob([text], { type: mime + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      pageToast(`「${name}」を書き出しました。ファイルが保存されない環境では「コピー」を使ってください。`);
    } catch (e) {
      copyText(text);
    }
  }

  function copyText(text) {
    const done = () => pageToast('クリップボードにコピーしました');
    const fallback = () => {
      const el = document.createElement('div');
      el.className = 'pg-modal-back';
      el.innerHTML = `<div class="pg-modal"><h3>下のテキストを選択してコピーしてください</h3><textarea readonly>${esc(text)}</textarea><div class="actions"><button class="btn btn-primary">閉じる</button></div></div>`;
      el.querySelector('button').addEventListener('click', () => el.remove());
      document.body.appendChild(el);
      const ta = el.querySelector('textarea'); ta.focus(); ta.select();
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  function pageConfirm(title, msg, okLabel, onOk, danger) {
    const el = document.createElement('div');
    el.className = 'pg-modal-back';
    el.innerHTML = `<div class="pg-modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(msg)}</p>
      <div class="actions actions-end"><button class="btn" data-c="no">キャンセル</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-c="ok">${esc(okLabel)}</button></div></div>`;
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-c]');
      if (!b && ev.target !== el) return;
      el.remove();
      if (b && b.dataset.c === 'ok') onOk();
    });
    document.body.appendChild(el);
    el.querySelector('[data-c="ok"]').focus();
  }

  function pageToast(msg) {
    const el = document.createElement('div');
    el.className = 'pg-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  /* ════════════════ 起動 ════════════════ */
  const recovered = LOG.Store.recover();
  if (recovered) {
    notice = `前回のセッション(参加者 ${esc(recovered.meta.participantId)})は途中で中断されていました。ここまでの操作は「中断」として記録データに保存しました。`;
  }
  SYNC.onChange(refreshSyncUI);
  document.addEventListener('click', (ev) => { if (ev.target.closest('[data-sync-now]')) SYNC.flush(); });
  showSetup();
  SYNC.check();

  // テスト・デバッグ用に一部を公開
  window.PhishSim = { state: () => S, showData, showSetup, showServerData };
})();
