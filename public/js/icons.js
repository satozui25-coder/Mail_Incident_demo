/* 画面で使うアイコン(すべてこのアプリ用に描いた単純な線画) */
(function () {
  'use strict';
  var P = {
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7.5l8.5 6 8.5-6"/>',
    chevL: '<path d="M15 5l-7 7 7 7"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    trash: '<path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v5.5M14 11v5.5"/>',
    reply: '<path d="M10 7L4 12.5l6 5.5"/><path d="M4.5 12.5H14a6 6 0 016 6V19"/>',
    report: '<path d="M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6z"/><path d="M12 8v5"/><circle cx="12" cy="16.3" r="0.9" fill="currentColor" stroke="none"/>',
    clip: '<path d="M20 11.5l-8.2 8.2a5 5 0 01-7.1-7.1l8.5-8.5a3.4 3.4 0 014.8 4.8l-8.4 8.4a1.8 1.8 0 01-2.6-2.6L14.8 7"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    compose: '<path d="M4 20h4L19.5 8.5l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3.2 3.4 3.2 14.6 0 18M12 3c-3.2 3.4-3.2 14.6 0 18"/>',
    gear: '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    camera: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><circle cx="12" cy="13.5" r="3.6"/><path d="M8.2 7l1.6-2.8h4.4L15.8 7"/>',
    notes: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/>',
    cloudsun: '<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.6v1.5M2.6 8.5h1.5M4.3 4.3l1.1 1.1M12.7 4.3l-1.1 1.1"/><path d="M7.5 19.5h9.5a3.8 3.8 0 000-7.6 4.8 4.8 0 00-9.2 1.6 3 3 0 00-.3 6z"/>',
    photo: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.9"/><path d="M3.5 17l5-4.8 3.8 3.6 2.9-2.7 5.3 4.9"/>',
    school: '<path d="M2.5 9.5L12 4.5l9.5 5-9.5 5z"/><path d="M6.5 11.7v4.1c0 1.6 2.5 3.2 5.5 3.2s5.5-1.6 5.5-3.2v-4.1"/><path d="M21.5 9.5v5.5"/>',
    map: '<path d="M9 4.5L3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5z"/><path d="M9 4.5v13M15 6.5v13"/>',
    music: '<path d="M9 17.5V5.5l10.5-2v12"/><circle cx="6.6" cy="17.6" r="2.4"/><circle cx="17.1" cy="15.6" r="2.4"/>',
    chat: '<path d="M4 5.5h16v10.5H10l-5 4v-4H4z"/>',
    doc: '<path d="M6.5 3h7.5l4 4v14h-11.5z"/><path d="M14 3v4h4"/>',
    zip: '<path d="M6.5 3h7.5l4 4v14h-11.5z"/><path d="M14 3v4h4"/><path d="M10 3v2M10 7v2M10 11v2"/><rect x="8.8" y="14" width="2.4" height="3" rx="0.6"/>',
    download: '<path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 20h14"/>',
    folder: '<path d="M3 6.5h6l2 2h10v10.5H3z"/>',
    inbox: '<path d="M3 13.5l3-8h12l3 8v5.5H3z"/><path d="M3 13.5h5l1.2 2.3h5.6l1.2-2.3h5"/>',
    sent: '<path d="M21 3L10 14"/><path d="M21 3l-6.5 18-4.5-7-7-4.5z"/>',
    person: '<circle cx="12" cy="9" r="3.8"/><path d="M4.8 20c.9-3.6 3.8-5.6 7.2-5.6s6.3 2 7.2 5.6"/>',
    more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
    warn: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 9.5v5"/><circle cx="12" cy="17.3" r="0.9" fill="currentColor" stroke="none"/>',
    leaf: '<path d="M5 19c0-9 5.5-14 15-14 0 9.5-5 15-14 15"/><path d="M5 19l8-8"/>',
    wifi: '<path d="M2.5 9a14 14 0 0119 0"/><path d="M5.6 12.3a9.5 9.5 0 0112.8 0"/><path d="M8.8 15.6a5 5 0 016.4 0"/><circle cx="12" cy="19" r="1.1" fill="currentColor" stroke="none"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>'
  };

  function icon(name, cls, sw) {
    var body = P[name] || '';
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
      (sw || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function battery(pct) {
    var w = Math.max(2, Math.round(17 * pct / 100));
    return '<svg class="ic-bat" viewBox="0 0 27 13" aria-hidden="true">' +
      '<rect x="0.5" y="0.5" width="22" height="12" rx="3.2" fill="none" stroke="currentColor" opacity=".45"/>' +
      '<rect x="2.5" y="2.5" width="' + w + '" height="8" rx="1.6" fill="currentColor"/>' +
      '<rect x="24" y="4.2" width="2" height="4.6" rx="1" fill="currentColor" opacity=".45"/></svg>';
  }

  window.PhishIcons = { icon: icon, battery: battery };
})();
