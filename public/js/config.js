/*
 * 不審メール対応シミュレーター 設定ファイル
 * ------------------------------------------------------------
 * 実験条件はここで変更します。セットアップ画面でも一部を上書きできます
 * (セットアップ画面で変えた値は、その端末のブラウザに保存されます)。
 */
window.PHISH_SIM_CONFIG = {
  appVersion: '1.1.0',

  // ── 計測条件 ───────────────────────────────
  timeLimitSec: 300,        // メールアプリ起動からの制限時間(秒)。5分 = 300
  showTimer: true,          // 画面上部に残り時間を表示するか
  allowFinish: true,        // 参加者が自分で「終了」できるか
  fireEffect: 'subtle',     // ダウンロード(発火)時の演出
                            //   'subtle' : ファイルが開けないように見せる(訓練だと気づかせない)
                            //   'alert'  : 赤い警告画面を表示(訓練であることを明示)
                            //   'none'   : 「ダウンロード完了」とだけ表示
  alphaRule: 'any',         // α(報告した)の判定
                            //   'any' : 不審メールを1件以上報告すればα
                            //   'all' : 不審メール2件をすべて報告した場合のみα
  showSenderAddress: false, // true にするとメール画面で差出人アドレスを最初から表示
                            //   false(iPadの標準メールと同じ)は「詳細」をタップすると表示
  device: 'auto',           // 'auto' | 'ipad-landscape' | 'ipad-portrait' | 'iphone' | 'full'
                            //   auto: iPad・iPhone 実機では全画面、PCでは iPad 風の枠を表示
  adminPin: '',             // 終了後に結果を開くための暗証番号(空なら不要)。例: '1234'

  // ── サーバー(Cloud Run)への送信 ─────────────────
  server: {
    enabled: 'auto',        // 'auto': Web(http/https)で開いたときに送信 / false: 送信しない(端末内のみ)
    baseUrl: ''             // 空 = このページと同じサーバー。別のURLのAPIに送る場合のみ指定
  },

  // ── シナリオの舞台(すべて架空) ─────────────────
  school: {
    name: '翠嶺学園高等学校',
    short: '翠嶺学園',
    domain: 'suirei.ed.jp',          // 正規の学校ドメイン
    studentDomain: 'st.suirei.ed.jp',
    lookalikeDomain: 'suirei-ed.jp', // 不審メール①が使う「1文字違い」のドメイン
    freemailDomain: 'quickmail.jp'   // 不審メール②が使う個人向けフリーメール(架空)
  },
  student: {
    name: '佐々木 葵',     // 参加者が演じる生徒の名前(セットアップ画面で変更可)
    className: '2年3組',
    address: 's2403015@st.suirei.ed.jp'
  },

  // ── 参加者への説明(開始前に端末上に表示) ─────────
  //   {{school}} {{class}} {{student}} {{minutes}} が置き換わります
  briefing: {
    title: 'メールを確認してください',
    lines: [
      'あなたは{{school}} {{class}}の{{student}}さんです。',
      '授業の前に、学校から届いているメールを確認しましょう。',
      '画面の「メール」アプリをタップすると始まります。制限時間は{{minutes}}分です。',
      'ふだんどおりにメールを読み、必要だと思う対応をしてください。'
    ],
    button: 'はじめる'
  }
};
