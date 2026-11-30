# syntax=docker/dockerfile:1
# Imagem só do ambiente local (Docker Compose da Video API). Na AWS o código roda
# como Lambda, empacotado em dist/lambda.zip pelo pipeline, sem esta imagem.

# Node fixado por digest: a troca de versão chega por PR do Dependabot.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
RUN node scripts/empacotar.mjs local

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS runner
WORKDIR /app
ENV NODE_ENV=production HOME=/tmp
# Usuário numérico sem privilégios, e sem npm, corepack e yarn (não são usados em execução).
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app app \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Um arquivo só (o esbuild junta as dependências), do root e só leitura para o usuário app.
COPY --from=builder /app/dist/servidor-local.mjs ./servidor.mjs
USER 10001:10001
EXPOSE 3002
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD ["wget", "-q", "--spider", "http://localhost:3002/health"]
CMD ["node", "servidor.mjs"]
