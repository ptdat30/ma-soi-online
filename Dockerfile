# Multi-stage Dockerfile for deploying Ma Sói (Express + Socket.IO + React + NhanVat)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY shared/package*.json ./shared/
COPY client/package*.json ./client/
COPY server/package*.json ./server/

RUN npm ci

COPY shared ./shared
COPY client ./client
COPY server ./server

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY shared/package*.json ./shared/
COPY server/package*.json ./server/
COPY client/package*.json ./client/

RUN npm ci --omit=dev

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist
COPY NhanVat ./NhanVat

EXPOSE 3001
CMD ["npm", "start"]
