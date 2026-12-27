FROM node:20-slim AS builder
WORKDIR /app

COPY locus-server/package.json locus-server/package-lock.json* ./locus-server/
WORKDIR /app/locus-server
RUN npm install

WORKDIR /app
COPY packages/shared/src ./packages/shared/src
COPY locus-server/tsconfig.json ./locus-server/
COPY locus-server/src ./locus-server/src

WORKDIR /app/locus-server
RUN npm run typecheck && npm run build

FROM node:20-slim AS runner
WORKDIR /app

ENV NODE_ENV=production

COPY locus-server/package.json locus-server/package-lock.json* ./
RUN npm install --omit=dev && npm cache clean --force

COPY --from=builder --chown=node:node /app/locus-server/dist ./dist

USER node
EXPOSE 5685

CMD ["node", "dist/index.js"]
