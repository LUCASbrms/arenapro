# Etapa 1: gera o Prisma Client e compila o TypeScript
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
# O generate não acessa o banco, mas o prisma.config.ts exige a variável:
# por isso passamos uma URL fictícia só para esta etapa
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate
RUN npm run build

# Etapa 2: imagem final, só com o necessário para rodar
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# Migrations e configuração do Prisma: usadas pelo "migrate deploy" abaixo.
# O prisma é uma dependência de produção justamente por causa dele.
COPY prisma.config.ts ./
COPY prisma ./prisma
EXPOSE 3333
# Antes de subir o servidor, aplica as migrations pendentes ("migrate deploy" só aplica o que
# falta: nunca cria migration nem apaga dados, ao contrário do "migrate dev").
# "&&": se a migration falhar, a API não sobe. "exec": o Node vira o processo principal do
# container e recebe o SIGTERM (ver src/lib/encerramento.ts).
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
