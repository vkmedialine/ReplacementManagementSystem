FROM node:22-alpine AS builder
WORKDIR /app
COPY backend/package*.json ./backend/
COPY prisma ./prisma/
RUN npm --prefix backend ci
RUN npx --prefix backend prisma generate --schema=../prisma/schema.prisma
COPY backend ./backend/
RUN npm --prefix backend run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY backend/package*.json ./backend/
COPY prisma ./prisma/
RUN npm --prefix backend ci --omit=dev
RUN npx --prefix backend prisma generate --schema=../prisma/schema.prisma
COPY --from=builder /app/backend/dist ./backend/dist
RUN mkdir -p /app/uploads
EXPOSE 5000
CMD ["sh", "-c", "npx --prefix backend prisma db push --schema=../prisma/schema.prisma && node backend/dist/server.js"]
