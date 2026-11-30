# Cloud Run 用コンテナ(gcloud run deploy --source . で自動的にビルドされます)
FROM node:22-slim
ENV NODE_ENV=production TZ=Asia/Tokyo
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY public ./public
USER node
CMD ["node", "server/index.js"]
