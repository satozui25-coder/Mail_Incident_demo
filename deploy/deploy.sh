#!/usr/bin/env bash
# ------------------------------------------------------------------
# 不審メール対応シミュレーターを Google Cloud(Cloud Run + Firestore)に公開する
#
# 使い方(Cloud Shell で、このフォルダの一番上から):
#   PROJECT_ID=あなたのプロジェクトID bash deploy/deploy.sh
#
# 何度実行しても大丈夫です(2回目以降はアプリの更新だけが行われます)。
# 環境変数で変えられるもの:
#   REGION   … 既定 asia-northeast1(東京)
#   SERVICE  … Cloud Run のサービス名。既定 phishing-mail-sim
#   PUBLIC_ACCESS … 既定 allUsers。組織のポリシーで allUsers を許可できない場合は noiam
# ------------------------------------------------------------------
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-northeast1}"
SERVICE="${SERVICE:-phishing-mail-sim}"
PUBLIC_ACCESS="${PUBLIC_ACCESS:-allUsers}"
SA_NAME="phishsim-run"
SECRET="phishsim-admin-token"

if [ -z "$PROJECT_ID" ]; then
  echo "PROJECT_ID を指定してください。例: PROJECT_ID=my-project bash deploy/deploy.sh" >&2
  exit 1
fi
cd "$(dirname "$0")/.."
gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
SA="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

retry() { # IAM の反映待ちで一時的に失敗することがあるため
  local n=0
  until "$@"; do
    n=$((n + 1))
    [ "$n" -ge 6 ] && return 1
    echo "  …反映待ち(${n}/5)"; sleep 10
  done
}

echo "== 1/6 必要な API を有効化"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com secretmanager.googleapis.com

echo "== 2/6 Firestore データベース(${REGION})"
if gcloud firestore databases describe --database='(default)' >/dev/null 2>&1; then
  echo "  既にあります"
else
  gcloud firestore databases create --database='(default)' --location="$REGION" --type=firestore-native
fi

echo "== 3/6 管理者トークン(Secret Manager)"
NEW_TOKEN=""
if gcloud secrets describe "$SECRET" >/dev/null 2>&1; then
  echo "  既にあります"
else
  NEW_TOKEN="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf '%s' "$NEW_TOKEN" | gcloud secrets create "$SECRET" \
    --replication-policy=user-managed --locations="$REGION" --data-file=-
fi

echo "== 4/6 アプリ実行用のサービスアカウントと権限"
if ! gcloud iam service-accounts describe "$SA" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" --display-name="phishing-mail-sim (Cloud Run)"
fi
# Firestore の読み書きと、管理者トークンの読み取りだけを許可(最小権限)
retry gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${SA}" \
  --role=roles/datastore.user --condition=None >/dev/null
retry gcloud secrets add-iam-policy-binding "$SECRET" --member="serviceAccount:${SA}" \
  --role=roles/secretmanager.secretAccessor >/dev/null
# ソースからのビルドに使う既定のサービスアカウントに、ビルド用の権限を付ける(Cloud Run 公式手順)
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role=roles/run.builder --condition=None >/dev/null \
  || echo "  (注意)ビルド用の権限を付けられませんでした。次の手順でビルドが失敗したら docs/google-cloud.md を参照"

echo "== 5/6 Cloud Run にデプロイ(数分かかります)"
ACCESS_FLAG="--allow-unauthenticated"
[ "$PUBLIC_ACCESS" = "noiam" ] && ACCESS_FLAG="--no-invoker-iam-check"
gcloud run deploy "$SERVICE" --source . --region "$REGION" --quiet \
  --service-account "$SA" "$ACCESS_FLAG" \
  --set-env-vars "STORE=firestore,TZ=Asia/Tokyo" \
  --set-secrets "ADMIN_TOKEN=${SECRET}:latest" \
  --cpu 1 --memory 512Mi --concurrency 80 --min-instances 0 --max-instances 3 --timeout 60

echo "== 6/6 動作確認"
URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"
curl -fsS "${URL}/api/health" && echo

echo
echo "公開URL      : ${URL}"
if [ -n "$NEW_TOKEN" ]; then
  echo "管理者トークン: ${NEW_TOKEN}"
  echo "  ↑「記録データ → サーバーの記録」で使います。参加者には教えないでください。"
fi
echo "トークンの再表示: gcloud secrets versions access latest --secret=${SECRET}"
