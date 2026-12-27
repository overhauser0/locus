FROM node:20-slim AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY locus/package.json ./locus/
RUN npm install

COPY packages/shared ./packages/shared
COPY locus ./locus
RUN npm run build --workspace=locus

FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0

COPY --from=builder /app/locus/public ./locus/public
COPY --from=builder /app/locus/.next/standalone ./
COPY --from=builder /app/locus/.next/static ./locus/.next/static

EXPOSE 5686
ENV PORT=5686

CMD ["node", "locus/server.js"]
