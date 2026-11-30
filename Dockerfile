# Single-container build for hosted deployment (e.g. Render): the backend serves
# the API and the built frontend from one HTTPS origin. Local development and
# judging use docker-compose.yml instead.

FROM node:22-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci
COPY frontend ./
ENV VITE_API_URL=/api
RUN npm run build

FROM node:22-alpine AS backend
RUN apk add --no-cache openssl
WORKDIR /app
COPY backend/package.json backend/package-lock.json* ./
RUN npm ci
COPY backend/prisma ./prisma
RUN npx prisma generate
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npx tsc

FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=backend /app/dist ./dist
COPY --from=backend /app/node_modules ./node_modules
COPY --from=backend /app/package.json ./
COPY --from=backend /app/prisma ./prisma
COPY --from=frontend /app/dist ./public
ENV NODE_ENV=production \
    BACKEND_HOST=0.0.0.0 \
    STATIC_DIR=/app/public
EXPOSE 3001
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
