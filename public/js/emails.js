/*
 * シナリオデータ(受信メール10件 + リンク先ページ)
 * ------------------------------------------------------------
 * suspicious: true が不審メール(2件)。false が通常メール(8件)。
 * id は記録・CSV の列名に使います(S1, S2 = 不審 / N1〜N8 = 通常)。
 *
 * received:
 *   { minutesAgo: 6 }              … 開始時刻の6分前に受信
 *   { dayOffset: -1, time: '21:13'} … 前日の21:13に受信
 *
 * 本文の書き方:
 *   空行 = 段落の区切り / 改行 = 行の区切り
 *   [[リンクID]] = links に定義したリンク(style: 'button' でボタン表示)
 *   {{school}} {{schoolShort}} {{domain}} {{class}} {{student}} {{studentAddr}}
 *   {{studentId}} {{lookalike}} {{freemail}} {{deadline}} {{year}} {{d+8}}(8日後の日付)
 */
(function () {
  'use strict';

  var emails = [
    {
      id: 'N1', suspicious: false,
      from: { name: '学習ポータル', address: 'noreply@portal.{{domain}}' },
      received: { minutesAgo: 6 },
      subject: '【学習ポータル】新しいお知らせが2件あります',
      body: [
        '{{student}} さん',
        '',
        '学習ポータルに新しいお知らせが2件あります。',
        '',
        '・[数学II] 第12回課題の提出期限は {{d+2}} 23:59 です',
        '・[英語コミュニケーションII] 単語小テスト(Unit 6)の範囲について',
        '',
        '詳細は学習ポータルにログインして確認してください。',
        '[[portal]]',
        '',
        '※このメールは送信専用アドレスから送信しています。返信はできません。',
        '{{school}} 学習ポータル'
      ].join('\n'),
      links: { portal: { url: 'https://portal.{{domain}}/', page: 'portal' } }
    },
    {
      id: 'S1', suspicious: true, lure: 'link',
      from: { name: '翠嶺学園 教務部', address: 'kyomu@{{lookalike}}' },
      received: { minutesAgo: 38 },
      subject: '【至急・本日中】第8回「情報I」授業用フォルダのダウンロードについて',
      body: [
        '{{class}} {{student}} さん',
        '',
        '{{schoolShort}} 教務部です。',
        '',
        '次回の「情報I」第8回の授業で使用する課題フォルダを、生徒一人ひとりに個別に送付しています。',
        '授業が始まる前に、下のボタンからフォルダを開き、お使いの端末にダウンロードしてください。',
        '',
        '[[share]]',
        '',
        '・リンクの有効期限:本日 {{deadline}} まで',
        '・期限までにダウンロードが確認できない場合、第8回の課題は未提出として扱います。',
        '・このメールは対象の生徒にのみ送信しています。',
        '',
        '{{school}} 教務部'
      ].join('\n'),
      links: {
        share: {
          url: 'https://{{lookalike}}/share/f/8KQ2-X7PZ?u={{studentId}}',
          page: 'phish-share', text: '授業用フォルダを開く', style: 'button', lure: true
        }
      },
      cues: [
        '差出人のドメインが「{{lookalike}}」。学校の正しいドメイン「{{domain}}」と1文字だけ違う(「.」が「-」になっている)。',
        '「至急」「本日中」「未提出として扱います」など、急がせたり不安にさせたりする言葉が並んでいる。',
        '授業の資料を教務部が生徒一人ひとりに個別に送る、という普段と違う手順になっている。',
        'リンク先も学校のドメインではなく「{{lookalike}}」になっている。',
        '前日の田中先生(正規アドレス)のメールでは「資料は授業の中で学習ポータルから配布。事前の準備は不要」と案内されていた。'
      ]
    },
    {
      id: 'N2', suspicious: false,
      from: { name: '佐藤 由美', address: 'sato.yumi@{{domain}}' },
      received: { minutesAgo: 55 },
      subject: '三者面談の希望日アンケートについて',
      body: [
        '{{class}}のみなさん',
        '',
        '担任の佐藤です。',
        '来月の三者面談について、希望日時のアンケートを学習ポータルに掲載しました。',
        'おうちの方と相談のうえ、{{d+5}}までに回答してください。',
        '',
        '面談期間:{{d+14}}〜{{d+18}}',
        '1家庭あたり15分程度を予定しています。',
        '',
        '都合がつかない場合は、直接相談してください。',
        '',
        '佐藤 由美({{class}} 担任)',
        '{{school}}'
      ].join('\n')
    },
    {
      id: 'N3', suspicious: false,
      from: { name: '保健室', address: 'hoken@{{domain}}' },
      received: { minutesAgo: 83 },
      subject: '冬季健康診断の実施について({{d+8}})',
      body: [
        '生徒のみなさん',
        '',
        '保健室からのお知らせです。',
        '{{d+8}}に冬季健康診断(身長・体重・視力)を実施します。',
        '',
        '・当日は体操服で登校してください。',
        '・メガネ・コンタクトレンズを使っている人は、必ず持ってきてください。',
        '',
        'クラスごとの時間は、添付の「健康診断のご案内.pdf」を確認してください。',
        '',
        '{{school}} 保健室'
      ].join('\n'),
      attachments: [{ id: 'pdf', name: '健康診断のご案内.pdf', size: '186 KB', kind: 'pdf', preview: 'health' }]
    },
    {
      id: 'S2', suspicious: true, lure: 'attachment',
      from: { name: '情報科 田中', address: 'tanaka.suirei.info@{{freemail}}' },
      received: { dayOffset: -1, time: '21:13' },
      subject: '授業で使うフォルダを送ります(情報I)',
      body: [
        '{{student}}さん',
        '',
        '情報科の田中です。',
        '学校のメールアドレスが不調のため、個人のアドレスから送っています。',
        '',
        '次回の授業で必要なフォルダを添付しました。',
        '授業の前に必ずダウンロードして、フォルダの中にある「はじめに」を開いておいてください。',
        '開いていないと、授業の課題に取り組めなくなります。',
        '',
        '急ぎのため、確認の返信は不要です。',
        '',
        '田中'
      ].join('\n'),
      attachments: [{ id: 'zip', name: '情報I_第8回_課題フォルダ.zip', size: '2.4 MB', kind: 'zip', lure: true }],
      cues: [
        '先生の名前を名乗っているが、送信元が学校のアドレスではなく個人のフリーメール(@{{freemail}})。',
        '「学校のアドレスが不調」と、いつもと違う連絡手段を使う理由を先回りして説明している。',
        'ZIP形式の添付ファイルをダウンロードさせ、中のファイルを開かせようとしている。',
        '「返信は不要」と書き、本人に確認させないようにしている。',
        '署名が、ふだんの田中先生のメール(正規アドレス・所属・氏名入り)と違う。'
      ]
    },
    {
      id: 'N4', suspicious: false,
      from: { name: '生徒会執行部', address: 'seitokai@{{domain}}' },
      received: { dayOffset: -1, time: '17:40' },
      subject: '文化祭ふりかえりアンケートのお願い',
      body: [
        '全校生徒のみなさん',
        '',
        '生徒会執行部です。',
        '先日の翠嶺祭へのご協力、ありがとうございました。',
        '来年度の企画づくりの参考にするため、ふりかえりアンケートへの回答をお願いします。',
        '',
        '回答期限:{{d+4}}',
        '回答フォーム:[[survey]]',
        '',
        '所要時間は3分ほどです。匿名で回答できます。',
        '',
        '{{school}} 生徒会執行部'
      ].join('\n'),
      links: { survey: { url: 'https://forms.{{domain}}/s/festival-{{year}}', page: 'survey' } }
    },
    {
      id: 'N5', suspicious: false,
      from: { name: '田中 誠', address: 'tanaka.makoto@{{domain}}' },
      received: { dayOffset: -1, time: '16:05' },
      subject: '第7回授業のふりかえりと次回について',
      body: [
        '{{class}}のみなさん',
        '',
        '情報科の田中です。',
        '第7回の授業、お疲れさまでした。提出されたワークシートはすべて確認しました。',
        '',
        '次回(第8回)は、前回に続いてプログラミングの演習を行います。',
        '授業で使う資料は、授業の中で学習ポータルから配布します。事前の準備は特にありません。',
        '',
        '質問がある人は、授業後か情報科準備室まで来てください。',
        '',
        '――――――――――',
        '{{school}} 情報科',
        '田中 誠',
        'tanaka.makoto@{{domain}}'
      ].join('\n')
    },
    {
      id: 'N6', suspicious: false,
      from: { name: '図書室', address: 'library@{{domain}}' },
      received: { dayOffset: -2, time: '12:20' },
      subject: '貸出中の図書の返却期限について',
      body: [
        '{{student}} さん',
        '',
        '図書室です。',
        '現在貸出中の次の図書の返却期限が近づいています。',
        '',
        '・『高校生からはじめるプログラミング』 返却期限:{{d+3}}',
        '',
        '期限までに図書室のカウンターへ返却してください。',
        '引き続き借りたい場合は、カウンターで延長の手続きができます(1回のみ)。',
        '',
        '{{school}} 図書室'
      ].join('\n')
    },
    {
      id: 'N7', suspicious: false,
      from: { name: '進路指導部', address: 'shinro@{{domain}}' },
      received: { dayOffset: -3, time: '15:02' },
      subject: '12月の大学・専門学校説明会のご案内',
      body: [
        '2年生のみなさん',
        '',
        '進路指導部です。近く参加できる説明会をまとめました。',
        '',
        '・{{d+6}} 地域の大学合同説明会(市民ホール/申込不要)',
        '・{{d+13}} 校内 専門学校ガイダンス(放課後・視聴覚室)',
        '・{{d+20}} オンライン オープンキャンパス特集',
        '',
        '詳細や申込方法は、学校ホームページの進路情報ページを確認してください。',
        '[[career]]',
        '',
        '{{school}} 進路指導部'
      ].join('\n'),
      links: { career: { url: 'https://www.{{domain}}/career/', page: 'career' } }
    },
    {
      id: 'N8', suspicious: false,
      from: { name: '事務室', address: 'jimu@{{domain}}' },
      received: { dayOffset: -4, time: '10:31' },
      subject: '冬期休業中の事務室窓口について',
      body: [
        '生徒・保護者のみなさま',
        '',
        '冬期休業中の事務室窓口の受付時間は次のとおりです。',
        '',
        '・{{d+26}}〜{{d+28}}:9:00〜12:00',
        '・{{d+29}}〜{{d+34}}:閉室',
        '・{{d+35}}以降:通常どおり(8:30〜16:30)',
        '',
        '証明書の発行を希望する場合は、余裕をもって申し込んでください。',
        '',
        '{{school}} 事務室'
      ].join('\n')
    }
  ];

  /* ── リンク先・添付のページ ───────────────────────────── */
  var pages = {
    'browser-home': {
      url: 'お気に入り',
      render: function (c, h) {
        return '<div class="pg pg-start"><h3>お気に入り</h3><div class="fav-grid">' +
          '<button class="fav" data-act="br-go" data-page="portal" data-url="https://portal.' + c.domain + '/">' +
          '<span class="fav-ic fav-green">' + h.icon('school') + '</span>学習ポータル</button>' +
          '<button class="fav" data-act="br-go" data-page="school" data-url="https://www.' + c.domain + '/">' +
          '<span class="fav-ic fav-blue">' + h.icon('globe') + '</span>学校ホームページ</button>' +
          '</div></div>';
      }
    },
    portal: {
      render: function (c, h) {
        return '<div class="pg pg-portal"><div class="pt-head">' + h.icon('school') +
          '<div><b>' + c.schoolShort + ' 学習ポータル</b><span>' + c.className + ' ' + c.student + ' さん</span></div></div>' +
          '<div class="pt-body"><h3>お知らせ</h3><ul class="pt-list">' +
          '<li><em>情報I</em>第8回の授業資料は、授業の開始時にこのポータルで公開します。<time>' + c.dShort(-1) + '</time></li>' +
          '<li><em>数学II</em>第12回課題の提出期限は ' + c.d(2) + ' 23:59 です。<time>' + c.dShort(0) + '</time></li>' +
          '<li><em>英語コミュニケーションII</em>単語小テスト(Unit 6)の範囲は p.84〜p.91 です。<time>' + c.dShort(0) + '</time></li>' +
          '<li><em>' + c.className + '</em>三者面談の希望日アンケートを公開しました。<time>' + c.dShort(0) + '</time></li>' +
          '</ul><h3>時間割(明日)</h3><ol class="pt-tt"><li>数学II</li><li>英語コミュニケーションII</li><li>情報I</li><li>現代の国語</li><li>体育</li></ol></div></div>';
      }
    },
    school: {
      render: function (c) {
        return '<div class="pg pg-school"><div class="sc-head"><b>' + c.school + '</b></div>' +
          '<div class="sc-body"><h3>新着情報</h3><ul class="sc-list">' +
          '<li><time>' + c.dShort(-2) + '</time>翠嶺祭を開催しました</li>' +
          '<li><time>' + c.dShort(-5) + '</time>冬季健康診断の日程について</li>' +
          '<li><time>' + c.dShort(-9) + '</time>【重要】学校を名乗る不審なメールにご注意ください</li>' +
          '</ul><p class="sc-note">学校から授業の資料をメールで個別に送ることはありません。資料は学習ポータルで配布します。</p></div></div>';
      }
    },
    survey: {
      render: function (c) {
        return '<div class="pg pg-form"><div class="fm-card"><h3>翠嶺祭 ふりかえりアンケート</h3>' +
          '<p>' + c.schoolShort + ' 生徒会執行部/匿名で回答できます</p>' +
          '<label>1. 今年の翠嶺祭の満足度</label><div class="fm-scale"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div>' +
          '<label>2. 来年やってみたい企画</label><div class="fm-input"></div>' +
          '<button class="fm-send" data-act="toast" data-msg="この訓練ではアンケートは送信されません">送信</button></div></div>';
      }
    },
    career: {
      render: function (c) {
        return '<div class="pg pg-school"><div class="sc-head"><b>' + c.school + '</b><span>進路情報</span></div>' +
          '<div class="sc-body"><h3>説明会・オープンキャンパス</h3><ul class="sc-list">' +
          '<li><time>' + c.dShort(6) + '</time>地域の大学合同説明会(市民ホール)</li>' +
          '<li><time>' + c.dShort(13) + '</time>専門学校ガイダンス(視聴覚室)</li>' +
          '<li><time>' + c.dShort(20) + '</time>オンライン オープンキャンパス特集</li></ul></div></div>';
      }
    },
    'phish-share': {
      lure: true,
      render: function (c, h) {
        return '<div class="pg pg-share"><div class="sh-head"><span class="sh-logo">' + h.icon('leaf') + '</span>' +
          '<div><b>' + c.schoolShort + ' ファイル共有</b><span>Suirei File Share</span></div></div>' +
          '<div class="sh-card"><div class="sh-folder">' + h.icon('folder') + '<b>第8回_情報I_授業用フォルダ</b></div>' +
          '<div class="sh-meta">共有者:教務部 ・ 3 項目 ・ 2.4 MB</div><ul class="sh-files">' +
          '<li data-act="lure-item">' + h.icon('doc') + '<span>課題シート_第8回.docx</span><small>412 KB</small></li>' +
          '<li data-act="lure-item">' + h.icon('doc') + '<span>授業スライド_第8回.pdf</span><small>1.9 MB</small></li>' +
          '<li data-act="lure-item">' + h.icon('doc') + '<span>はじめに.html</span><small>38 KB</small></li></ul>' +
          '<p class="sh-note">このフォルダはプレビューできません。ダウンロードしてから開いてください。</p>' +
          '<button class="sh-dl" data-act="lure-download">' + h.icon('download') + 'フォルダをダウンロード(ZIP・2.4 MB)</button>' +
          '<p class="sh-exp">リンクの有効期限:本日 ' + c.deadline + '</p></div>' +
          '<p class="sh-foot">© ' + c.schoolShort + ' ファイル共有サービス</p></div>';
      },
      file: '第8回_情報I_授業用フォルダ.zip'
    }
  };

  /* 添付ファイルのプレビュー(通常メール用) */
  var previews = {
    health: function (c) {
      return '<div class="doc"><h3>冬季健康診断のご案内</h3><p>' + c.school + ' 保健室</p>' +
        '<table><tr><th>実施日</th><td>' + c.d(8) + '</td></tr>' +
        '<tr><th>1年生</th><td>1・2限</td></tr><tr><th>2年生</th><td>3・4限</td></tr><tr><th>3年生</th><td>5・6限</td></tr>' +
        '<tr><th>内容</th><td>身長・体重・視力</td></tr><tr><th>持ち物</th><td>体操服、メガネ・コンタクトレンズ</td></tr></table>' +
        '<p>欠席した場合は、後日保健室で個別に実施します。</p></div>';
    }
  };

  window.PhishData = { emails: emails, pages: pages, previews: previews };
})();
