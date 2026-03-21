FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json ./
COPY package-lock.json* ./
COPY services/signaling/package.json ./services/signaling/package.json
COPY packages/protocol/package.json ./packages/protocol/package.json
COPY packages/shared-types/package.json ./packages/shared-types/package.json
COPY packages/sync-engine/package.json ./packages/sync-engine/package.json

RUN npm install --omit=dev

COPY . .

ENV NODE_ENV=production
ENV HOST=0.0.0.0

CMD ["npm", "--prefix", "services/signaling", "start"]
