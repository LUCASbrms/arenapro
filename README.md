# ArenaPro

[![CI](https://github.com/LUCASbrms/arenapro/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/LUCASbrms/arenapro/actions/workflows/ci.yml)

Sistema de gestão para arenas de esportes de areia: reservas de quadra, turmas com controle de presença, planos e pagamentos simulados.

> Projeto de portfólio em desenvolvimento. Hoje existem a **API** (backend) e o **frontend web** (mobile first), com telas para o aluno, o professor e o dono da arena.

---

## O problema

Em muitas arenas de areia (beach tennis, vôlei, futevôlei), a gestão do dia a dia acontece no **WhatsApp e no caderno**:

- **Reservas** são combinadas por mensagem e depois anotadas à mão. Fica fácil marcar dois jogos no mesmo horário ou perder o registro de uma reserva.
- **Chamada das aulas** é feita por mensagem no WhatsApp, sem histórico organizado de presença.
- **Cobrança de mensalidades**: o dono confere no caderno quem ainda não pagou e cobra cada aluno individualmente. É demorado e sujeito a esquecimentos.
- **No-show**: quando alguém reserva, não paga e não aparece, o horário fica vago e a arena deixa de faturar.

O ArenaPro centraliza reservas, turmas, presença e cobranças em um único sistema.

## Como os requisitos foram levantados

Não houve um cliente real. Os requisitos partem de **premissas documentadas**, definidas a partir do que conheço de arenas de areia.

Em [`docs/requisitos.md`](docs/requisitos.md) estão as perguntas que eu faria a um dono de arena, a premissa adotada para cada uma, os requisitos funcionais e não funcionais, as regras de negócio e as decisões de escopo.

## Stack

| Camada | Tecnologia | Motivo |
| --- | --- | --- |
| Linguagem | TypeScript | Tipagem estática pega erros antes de rodar e documenta o formato dos dados. |
| Servidor HTTP | Node.js 24 + Express 5 | Ecossistema maduro; o Express 5 repassa erros de funções `async` para o middleware de erros sem `try/catch` em cada rota. |
| Banco de dados | PostgreSQL 17 | Banco relacional robusto, adequado para dados com relacionamentos e restrições (ex.: nome de quadra único). |
| ORM | Prisma 7 (`@prisma/adapter-pg`) | Schema declarativo, migrations versionadas e client tipado gerado a partir do schema. |
| Validação | Zod | Valida body, params e query na entrada da API e gera mensagens de erro por campo. |
| Autenticação | JWT (`jsonwebtoken`) + `bcryptjs` | Token sem estado com o papel do usuário; senhas guardadas apenas como hash bcrypt (RNF01). |
| IA | `@anthropic-ai/sdk` (Claude) | SDK oficial com structured outputs: a resposta vem no formato de um schema gerado do próprio Zod. Opcional: sem chave, a API funciona sem IA. |
| Testes | Jest + Supertest + `@swc/jest` | Testes de integração das rotas HTTP contra um banco real; o `@swc/jest` compila o TypeScript rapidamente. |
| Frontend | Vite + React 19 + TypeScript | Servidor de desenvolvimento rápido e build otimizado; componentes tipados com os mesmos formatos da API. |
| Rotas e dados no front | React Router + TanStack Query | Rotas protegidas por login; o TanStack Query guarda as respostas em cache e busca de novo quando algo muda (ex.: depois de reservar). |
| Estilo | Tailwind CSS 4 | Classes utilitárias, layout mobile first (RNF02) e paleta própria. |
| Testes do front | Vitest + Testing Library + MSW | Testam as telas como o usuário usa (por texto e rótulo); o MSW simula a API interceptando o `fetch`. |
| Infraestrutura | Docker + Docker Compose | Sobe o PostgreSQL (e a API) com um comando, igual em qualquer máquina (RNF03). |
| CI | GitHub Actions | A cada push e pull request na `main`: na API, migrations, checagem de tipos e testes; no front, checagem de tipos, testes e build; e a imagem Docker da API é montada e sobe num banco vazio. |

## O que já está pronto (semana 1)

- **API em TypeScript** com Express 5, organizada em camadas por módulo (`routes` → `controller` → `service`).
- **Docker Compose** com PostgreSQL 17 e a API (imagem em duas etapas: build e execução).
- **Prisma 7** com migrations, tabelas `usuarios` e `quadras` e seed com dados fictícios.
- **CRUD de quadras** com validação Zod e desativação por soft delete.
- **Autenticação JWT** com cadastro, login, rota `/auth/me` e controle de acesso por papel (ADMIN, PROFESSOR, ALUNO).
- **49 testes de integração** (Jest + Supertest) rodando contra um banco PostgreSQL de teste separado.
- **CI no GitHub Actions**: instala dependências, gera o Prisma Client, aplica migrations, roda o `tsc` e os testes.

## Destaques técnicos

**Soft delete de quadras.** O `DELETE /quadras/:id` não apaga o registro: marca `ativa = false`. A listagem mostra só as ativas, a menos que se peça `?incluirInativas=true`. Assim o histórico é preservado para quando existirem reservas ligadas à quadra.

**Erros padronizados.** Toda resposta de erro tem o mesmo formato, tratado em um único middleware:

```json
{
  "erro": {
    "codigo": "VALIDACAO",
    "mensagem": "Dados inválidos",
    "detalhes": [{ "campo": "nome", "mensagem": "..." }]
  }
}
```

Erro de validação do Zod ou JSON malformado → 400; erros de regra de negócio (`AppError`) → o status definido no service; violação de campo único no banco (Prisma `P2002`) → 409; rota inexistente → 404; qualquer outro erro → 500, sem expor detalhes internos ao cliente.

**A aula ocupa a quadra, garantido no banco.** Uma reserva não pode cair no horário de uma aula, e uma turma não pode ser criada em cima de reservas. Constraints como `UNIQUE` e `EXCLUDE` só enxergam uma tabela, e essa regra envolve duas (`reservas` e `turmas`). Por isso ela é feita com **gatilhos (triggers)** no PostgreSQL. Cada gatilho trava a linha da quadra antes de conferir: uma turma e uma reserva criadas no mesmo instante, no mesmo horário, ficam em fila, e só uma é gravada. Há um teste que dispara as duas ao mesmo tempo.

**Última vaga e último crédito.** Confirmar presença trava a linha da aula, confere a vaga e desconta o crédito com um `UPDATE` condicional (`aulas_usadas < aulas_incluidas`). Dois alunos disputando a última vaga, ou um aluno gastando o último crédito em duas aulas ao mesmo tempo: só uma confirmação passa, e nenhum crédito se perde. Os testes cobrem os dois casos com requisições simultâneas.

**IA com limites claros.** A IA (SDK oficial `@anthropic-ai/sdk`, modelo configurável, padrão `claude-opus-5-5` com esforço baixo) só faz duas coisas: extrair dados de um pedido de reserva e escrever o texto do resumo semanal. Ela não tem ferramentas, responde num formato fixo (structured outputs) e tudo o que devolve é validado de novo com Zod. Regras, disponibilidade e números são do nosso código. Fica atrás da interface `ClienteIa`, no mesmo padrão do gateway de pagamento: implementação real, uma desligada (sem chave) e uma simulada (testes e CI nunca chamam a API real). Com erro, timeout de 10s, recusa ou resposta inválida, a interpretação responde `503 IA_INDISPONIVEL` (o aluno usa o formulário) e o resumo sai com um texto de template (`geradoPorIa: false`). A IA do resumo recebe só números agregados, sem nome nem e-mail de aluno.

**Cache do texto da IA.** Os números do resumo são recalculados no banco a cada chamada, mas o texto da IA fica guardado em memória, com a chave formada pela semana e pelos números. Mesmos números: devolve o texto guardado, sem pagar outra chamada. Mudou um número: gera de novo. Se a IA falhar, o texto automático não é guardado, e a próxima chamada tenta a IA outra vez. Limite conhecido: o cache some quando a API reinicia e vale por instância.

**Limite de uso da IA.** Cada chamada é paga, então há um limite por usuário por hora (10) e um total por dia (30), configuráveis. Passou do limite, o sistema se comporta como se a IA estivesse fora: formulário manual na reserva e texto automático no resumo. Os contadores ficam em memória, e o limite de gasto no painel da Anthropic é a proteção definitiva.

**Regras que não dependem dos jobs.** Os jobs só atualizam o que está gravado. Reserva expirada, reserva realizada, mês do plano e inadimplência são calculados pela data em cada leitura, então a API pode dormir (plano gratuito) sem mostrar nada errado.

**Trava de segurança dos testes.** Os testes limpam as tabelas antes de cada caso, então o `tests/setup.ts` se recusa a rodar se o `DATABASE_URL` não apontar para o banco `arenapro_test`. O CI tem um passo que roda os testes de propósito com o banco errado e só passa se a trava bloquear.

**Proteções do login e do token:**

- **Erro genérico:** e-mail inexistente e senha errada devolvem a mesma mensagem ("E-mail ou senha inválidos"), e um hash falso é comparado quando o e-mail não existe, para igualar o tempo de resposta. Assim não dá para descobrir quais e-mails estão cadastrados.
- **Algoritmo `none` bloqueado:** o algoritmo do JWT é fixo (HS256) tanto na geração quanto na verificação, então um token forjado sem assinatura é rejeitado.
- **Segredo forte obrigatório:** a API não sobe sem `JWT_SECRET` ou com um segredo de menos de 32 caracteres.
- **Cadastro sempre como ALUNO:** enviar o campo `papel` no cadastro retorna 400. ADMIN e PROFESSOR vêm do seed por enquanto.
- **Senha nunca sai da API:** o hash da senha não aparece em nenhuma resposta. O e-mail é salvo em minúsculas.

## Como rodar localmente

### Pré-requisitos

- [Node.js 24](https://nodejs.org/)
- [Docker](https://www.docker.com/) com Docker Compose

### Passo a passo

```bash
# 1. Clonar o repositório
git clone https://github.com/LUCASbrms/arenapro.git
cd arenapro

# 2. Subir o PostgreSQL (porta 5433 no host)
docker compose up -d db

# 3. Instalar as dependências da API
cd api
npm install

# 4. Criar o .env a partir do exemplo
cp .env.example .env
```

No `.env`, troque o `JWT_SECRET` por um valor longo e aleatório (mínimo 32 caracteres). Para gerar um:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

A IA é opcional. Para ligá-la, preencha `ANTHROPIC_API_KEY` no `api/.env` (o modelo vem de `ANTHROPIC_MODEL`, padrão `claude-opus-5-5`). Sem chave, a API funciona normalmente com a IA desligada.

```bash
# 5. Gerar o Prisma Client
npm run db:generate

# 6. Aplicar as migrations no banco
npm run db:migrate

# 7. Popular o banco com dados fictícios
npm run db:seed

# 8. Subir a API em modo desenvolvimento (http://localhost:3333)
npm run dev
```

Para conferir: `curl http://localhost:3333/health` deve responder `{"status":"ok"}`.

### Usuários de demonstração (seed)

Dados fictícios. A senha de todos é `senha123`.

| Papel | E-mail |
| --- | --- |
| ADMIN | `admin@arenapro.dev` |
| PROFESSOR | `professor@arenapro.dev` |
| ALUNO | `aluno@arenapro.dev` |
| ALUNO | `inadimplente@arenapro.dev` |
| ALUNO | `semplano@arenapro.dev` |
| ALUNO | `semcredito@arenapro.dev` |
| ALUNO | `frequente@arenapro.dev` |
| ALUNO | `faltoso@arenapro.dev` |

O seed também cria três quadras (Quadra 1, Quadra 2 e Quadra 3) e dois planos mensais: o do `aluno@arenapro.dev` está em dia, e o do `inadimplente@arenapro.dev` tem um mês vencido, para o relatório de inadimplentes não começar vazio. O catálogo de planos vem da própria migration. Há ainda três turmas do `professor@arenapro.dev` (beach tennis às terças 19h, beach tennis kids aos sábados 9h e vôlei às quartas 18h), e o `aluno@arenapro.dev` já vem confirmado na próxima aula de beach tennis.

Para testar no navegador, o seed também deixa prontos:
- `semplano@arenapro.dev`: aluna sem nenhum plano (catálogo e contratação).
- `semcredito@arenapro.dev`: pacote de 10 aulas com as 10 já usadas (erro "sem crédito" ao confirmar uma aula).
- A aula de beach tennis mais recente que já começou, com a inadimplente e o aluno sem crédito confirmados, para o professor fazer a chamada na hora. Para isso, o seed recua em 30 dias o `vigenteDesde` das turmas recém-criadas (senão a turma não teria nenhuma aula passada) e grava essas confirmações direto no banco: é só dado de demonstração, porque a API, com razão, não deixa confirmar uma aula que já passou do prazo.
- Para o painel do dono (`admin@arenapro.dev`), a semana passada cheia: 32 reservas do `frequente` e do `faltoso` (28 realizadas, 2 no-shows, 1 cancelada com 50% de reembolso e 1 expirada) e uma mensalidade paga. Dá R$ 3.170,00 de receita líquida e 9,8% de ocupação num banco só com o seed.
- Um jogo confirmado do `faltoso` que acabou de terminar, para marcar o no-show na agenda do dono.

Rodar o seed de novo (`npm run db:seed`, na pasta `api/`) não duplica nada. Se já for outra semana, ele preenche a nova "semana passada"; se o último jogo recém-terminado já passou de 24h, cria outro.

Exemplo de login:

```bash
curl -X POST http://localhost:3333/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@arenapro.dev","senha":"senha123"}'
```

A resposta traz `{ token, usuario }`. Use o token nas rotas protegidas com o header `Authorization: Bearer <token>`.

## Como rodar os testes

Os testes usam um banco separado, `arenapro_test`, no mesmo container do PostgreSQL.

```bash
# Na pasta api/, com o container do banco rodando

# 1. Criar o .env.test a partir do exemplo
cp .env.test.example .env.test

# 2. Aplicar as migrations no banco de teste (repita após cada migration nova).
#    Se o banco arenapro_test ainda não existir, o Prisma cria ele nesse passo.
npm run test:db

# 3. Rodar os testes
npm test

# Checagem de tipos (opcional)
npm run typecheck
```

## Como rodar o front (aluno, professor e dono)

O front fica em `web/` (Vite + React + TypeScript) e precisa da API rodando (seção anterior).

```bash
# 1. Na API, libere a origem do front no CORS: no api/.env, adicione
#    CORS_ORIGIN=http://localhost:5173
#    e reinicie a API (npm run dev).

# 2. Em outro terminal, na pasta web/
cd web
npm install
cp .env.example .env   # VITE_API_URL=http://localhost:3333

# 3. Subir o front em modo desenvolvimento
npm run dev
```

Abra **http://localhost:5173** no navegador e entre com um dos usuários de demonstração (senha `senha123`) ou crie uma conta de aluno. Para ver como fica no celular, use o modo de dispositivo do DevTools (F12 → ícone de celular).

O menu muda conforme o papel de quem entrou:

| Papel | Menu | Telas |
| --- | --- | --- |
| ALUNO | Agenda · Reservas · Aulas · Plano | **Agenda** (quadra, dia e horários livres, ocupados e de aula; no topo, o atalho **Peça com IA**, com formulário manual quando a IA está fora do ar). **Reservas** (pagar e cancelar, mostrando o reembolso). **Aulas** (turmas por modalidade, próximas aulas com vagas, confirmar e desconfirmar presença). **Plano** (catálogo e contratação com pagamento simulado; meu plano com créditos, validade, mensalidade, pagar o mês em aberto e cancelar o mensal). |
| PROFESSOR | Minhas turmas | **Minhas turmas** (as 2 últimas aulas e as 2 próximas de cada turma). **Chamada** (quem confirmou; a partir do início da aula, PRESENTE ou FALTOU, com correção). |
| ADMIN | Painel · Agenda · Quadras · Turmas | **Painel** (resumo da semana em cards, com o texto e o selo "Escrito pela IA" ou "Texto automático"; inadimplentes e clientes com no-show). **Agenda** (jogos e aulas do dia em todas as quadras, com o nome do cliente e o botão de no-show até 24h depois do jogo). **Quadras** (criar, editar, desativar e reativar). **Turmas** (listar e criar). |

> **O menu só esconde botões; quem garante a permissão é a API.** Qualquer pessoa pode chamar a API direto (curl, Postman), então cada rota confere o token e o papel (`autenticar` + `autorizar`) e, quando precisa, o dono do recurso (ex.: só o professor da turma registra a chamada). No front, `auth/papeis.ts` e a `RotaProtegida` existem só para ninguém cair numa tela que não é para ele.

Todo pagamento do app é **simulado** (gateway fictício que sempre aprova): as telas de plano avisam isso antes de contratar ou pagar.

Testes e checagens do front (não precisam da API nem do banco; a API é simulada com MSW):

```bash
cd web
npm test            # Vitest + Testing Library
npm run typecheck   # tsc
npm run build       # build de produção em web/dist
```

## Deploy

| Parte | Onde | Como |
| --- | --- | --- |
| Banco | [Neon](https://neon.com) | PostgreSQL 17, com SSL. A extensão `btree_gist` é criada pela própria migration. |
| API | [Render](https://render.com) | Imagem Docker montada a partir de `api/Dockerfile`, com health check em `/health`. |
| Front | [Vercel](https://vercel.com) | Build do Vite a partir de `web/`. |

> **O primeiro acesso demora.** No plano gratuito, a API dorme depois de 15 minutos sem uso e leva cerca de 1 minuto para acordar. Depois de 5 segundos de espera, a tela de login avisa. Se aparecer erro de conexão, tente de novo em 1 minuto.

> **Os dados da demonstração são fictícios e podem ser alterados por qualquer visitante.** As contas demo são compartilhadas, inclusive a do dono: reservas, turmas e quadras podem mudar entre um acesso e outro. O cadastro fica desativado (`MODO_DEMO=true`), para nenhum dado real entrar no banco. Não digite dados pessoais em nenhum campo.

### Passo a passo

**1. Neon (banco).** Crie um projeto com PostgreSQL 17 e copie a connection string **direta** (desligue *Connection pooling*; o endereço não pode ter `-pooler`), porque as migrations precisam dela. Troque o `sslmode=require` do final por `sslmode=verify-full`: a API passa a exigir um certificado válido de forma explícita.

**2. Render (API).** Crie um *Web Service* ligado ao repositório, com runtime **Docker**, *Root Directory* `api` e *Health Check Path* `/health`. Preencha as variáveis da tabela abaixo (o `CORS_ORIGIN` fica para o passo 5). A cada deploy, o container aplica as migrations pendentes (`prisma migrate deploy`) e só então sobe o servidor. Se uma migration falhar, a versão nova não entra no ar.

**3. Dados fictícios (seed).** Rode uma vez, do seu computador, depois do primeiro deploy (a imagem não leva o seed). No PowerShell, na pasta `api/`:

```powershell
$env:DATABASE_URL = "<connection string direta do Neon>"
npm run db:seed
Remove-Item Env:DATABASE_URL   # senão os próximos comandos continuam usando o banco do Neon
```

Rode de novo antes de mostrar o projeto: o seed preenche a "semana passada" mais recente do painel do dono sem duplicar nada. Ele não desfaz o que os visitantes mudaram.

**4. Vercel (front).** Importe o repositório com *Root Directory* `web` e preset **Vite**, e preencha as variáveis abaixo. O `web/vercel.json` faz as rotas do React funcionarem ao recarregar a página. O build falha se a `VITE_API_URL` faltar.

**5. Ligar os dois.** No Render, preencha `CORS_ORIGIN` com a URL da Vercel, exatamente como aparece no navegador, com `https://` e **sem barra no final**. Só essa origem é liberada: as URLs de preview da Vercel não conseguem chamar a API.

### Variáveis de ambiente

Os valores reais ficam só nos painéis, nunca no repositório.

**API (Render)**

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `DATABASE_URL` | Sim | Conexão direta com o banco (Neon), com `sslmode=verify-full`. |
| `JWT_SECRET` | Sim | Assina os tokens de login. Valor aleatório, só deste ambiente, com no mínimo 32 caracteres (comando em [Como rodar localmente](#como-rodar-localmente)). |
| `JWT_EXPIRES_IN` | Não | Validade do login (padrão `1d`). |
| `CORS_ORIGIN` | Sim | URL do front na Vercel: a única origem de navegador que pode chamar a API. |
| `MODO_DEMO` | Sim, na demo | `true` desativa o cadastro (403). Desligada por padrão. |
| `ANTHROPIC_API_KEY` | Não | Chave da IA. Sem ela, a IA fica desligada e o resto funciona. |
| `ANTHROPIC_MODEL` | Não | Modelo da IA (padrão `claude-opus-5-5`). |
| `IA_LIMITE_USUARIO_HORA` | Não | Chamadas à IA por usuário por hora (padrão 10; 0 desliga). |
| `IA_LIMITE_TOTAL_DIA` | Não | Chamadas à IA por dia, somando todos (padrão 30; 0 desliga). |
| `PORT` | Não preencher | O Render define sozinho. |

**Front (Vercel)**

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `VITE_API_URL` | Sim | URL `https` da API no Render, sem barra no final. |
| `VITE_LOGIN_DEMO` | Sim, na demo | `true` mostra só os botões das contas demo no login. Desligada por padrão. |

As variáveis `VITE_*` são gravadas no JavaScript durante o build: qualquer visitante consegue lê-las (nunca ponha um segredo nelas), e mudar o valor exige um novo deploy.

`MODO_DEMO` e `VITE_LOGIN_DEMO` andam juntas, mas só a primeira protege: a segunda apenas muda a tela.

**Banco (Neon):** nenhuma variável; ele só fornece a `DATABASE_URL`.

### Cuidados com o plano gratuito

- **Não use um serviço de ping para manter a API acordada.** Os jobs consultam o banco a cada minuto enquanto a API está no ar, o que impede o Neon de dormir e pode esgotar as horas gratuitas do mês.
- **O limite da IA fica na memória** e zera quando a API dorme ou reinicia. Configure também um limite de gasto no painel da Anthropic.

## Rotas da API

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| GET | `/health` | Público | Verifica se a API está no ar. |
| POST | `/auth/cadastro` | Público | Cria uma conta (sempre com papel ALUNO). Com `MODO_DEMO=true`, responde 403. |
| POST | `/auth/login` | Público | Autentica e devolve `{ token, usuario }`. |
| GET | `/auth/me` | Qualquer usuário autenticado | Retorna os dados do usuário do token. |
| GET | `/quadras` | Público | Lista as quadras ativas (`?incluirInativas=true` inclui as desativadas). |
| GET | `/quadras/:id` | Público | Busca uma quadra pelo id. |
| POST | `/quadras` | ADMIN | Cria uma quadra. |
| PATCH | `/quadras/:id` | ADMIN | Edita uma quadra. |
| DELETE | `/quadras/:id` | ADMIN | Desativa uma quadra (soft delete: `ativa = false`). |
| PATCH | `/quadras/:id/reativar` | ADMIN | Reativa uma quadra desativada. |
| POST | `/reservas` | Qualquer usuário autenticado | Reserva uma quadra por 1 hora (`{ quadraId, inicio }`, em hora cheia). Nasce PENDENTE e expira se não for paga em 30 minutos. `origem` (`MANUAL` ou `IA`) é opcional e só informativa: não muda nenhuma regra. |
| GET | `/reservas/minhas` | Qualquer usuário autenticado | Lista as reservas do próprio usuário. |
| GET | `/reservas?quadraId=&dia=AAAA-MM-DD` | Qualquer usuário autenticado | Agenda de uma quadra no dia (horário de Brasília), sem dados dos clientes. |
| GET | `/reservas/agenda?dia=AAAA-MM-DD` | ADMIN | Agenda do dia de todas as quadras, com o nome do cliente e se já dá para marcar no-show (`podeMarcarNoShow`). |
| PATCH | `/reservas/:id/cancelar` | Dono da reserva ou ADMIN | Cancela antes do início, com reembolso por faixa de antecedência se já estava paga. |
| PATCH | `/reservas/:id/no-show` | ADMIN | Marca que o cliente não apareceu (até 24h depois do fim do jogo, sem reembolso). |
| POST | `/pagamentos` | Dono da reserva | Paga uma reserva PENDENTE (`{ reservaId }`) pelo gateway simulado e a confirma. |
| GET | `/planos` | Público | Lista o catálogo de planos de aula. |
| POST | `/assinaturas` | ALUNO | Contrata um plano (`{ planoId }`) e paga na hora. Só 1 plano ativo por aluno. |
| GET | `/assinaturas/minhas` | ALUNO | Lista os planos do aluno, com saldo de créditos, validade e situação da mensalidade. |
| POST | `/assinaturas/:id/pagar` | Dono do plano | Paga o mês em aberto mais antigo do plano mensal. |
| PATCH | `/assinaturas/:id/cancelar` | Dono do plano ou ADMIN | Cancela um plano mensal em dia: deixa de renovar e vale até o fim do mês atual, sem reembolso. |
| POST | `/turmas` | ADMIN | Cria uma turma (`{ modalidade, professorId, quadraId, diaSemana, hora }`): horário fixo semanal de 1h que bloqueia a quadra. Capacidade de 8 alunos (6 no beach tennis kids). |
| GET | `/turmas` | Qualquer usuário autenticado | Lista as turmas ativas (`?modalidade=` filtra). |
| GET | `/turmas/minhas` | PROFESSOR | Lista as turmas ativas do professor logado (o professor vem do token). |
| GET | `/turmas/:id/aulas` | Qualquer usuário autenticado | Próximas 4 aulas da turma, com vagas restantes e se o usuário já confirmou. |
| POST | `/turmas/:id/aulas/:data/confirmacao` | ALUNO | Confirma presença na aula do dia (`AAAA-MM-DD`) até 2h antes: gasta 1 crédito do plano e ocupa 1 vaga. |
| DELETE | `/turmas/:id/aulas/:data/confirmacao` | ALUNO | Desconfirma até 2h antes: devolve o crédito e libera a vaga. |
| GET | `/turmas/:id/aulas/:data/chamada` | Professor da turma ou ADMIN | Lista os alunos confirmados e a situação de cada um. |
| PATCH | `/turmas/:id/aulas/:data/chamada` | Professor da turma | Marca PRESENTE ou FALTOU (`{ presencas: [{ alunoId, situacao }] }`) a partir do início da aula. Pode corrigir depois. |
| GET | `/professores` | ADMIN | Lista os professores (só id e nome), para o formulário de turma. |
| GET | `/relatorios/no-shows` | ADMIN | Clientes com pelo menos 1 no-show, do que mais faltou para o que menos faltou. |
| GET | `/relatorios/inadimplentes` | ADMIN | Alunos com mensalidade vencida e não paga (RF05), do atraso mais antigo para o mais recente. |
| GET | `/relatorios/resumo-semanal` | ADMIN | Números da última semana completa (reservas, ocupação, no-shows, receita e inadimplentes) com um texto curto escrito pela IA, ou por um modelo fixo se a IA estiver fora (`geradoPorIa`). |
| POST | `/ia/reservas/interpretar` | ALUNO | Interpreta um pedido em linguagem natural (`{ texto }`, até 300 caracteres) e devolve uma proposta (quadra, início, fim, disponível). Não cria a reserva: o app envia `reserva` ao `POST /reservas` depois que o aluno confirma. |

Sem token válido → 401. Com token de um papel sem permissão → 403.

## Roadmap

- [x] **Semana 1:** API base, Docker, Prisma, CRUD de quadras, autenticação JWT com papéis, testes e CI.
- [x] **Semana 2:** reservas e cobrança
  - [x] Reservas de quadra sem conflito de horário (uma quadra não pode ter duas reservas no mesmo horário).
  - [x] Cancelamento com reembolso por faixa de antecedência (100% / 50% / 0%).
  - [x] No-show marcado pelo ADMIN (sem reembolso), reservas finalizadas automaticamente como realizadas e relatório de clientes com no-show.
  - [x] Pagamentos simulados de reservas e expiração automática das reservas não pagas em 30 minutos.
  - [x] Planos de aula (avulso, mensal e pacote) com saldo de créditos e validade, renovação mensal e relatório de inadimplentes.
- [x] **Semana 3:** aulas e IA
  - [x] Turmas por modalidade (inclui beach tennis kids), com a aula bloqueando a quadra para reservas.
  - [x] Confirmação de presença até 2h antes, consumindo 1 crédito do plano (devolvido se o aluno desconfirmar no prazo).
  - [x] Chamada feita pelo professor da turma (PRESENTE ou FALTOU; quem falta não recebe o crédito de volta).
  - [x] IA que interpreta pedidos de reserva escritos em linguagem natural (devolve uma proposta; quem reserva é o aluno, ao confirmar).
  - [x] Resumo semanal para o dono: números calculados no banco e texto escrito pela IA, com texto de template quando a IA está fora.
- [ ] **Semana 4:** frontend e deploy
  - [x] App do aluno (mobile first): login e cadastro, agenda, reserva com IA (com formulário manual se a IA estiver fora), minhas reservas com pagamento e cancelamento. CORS restrito à origem do front.
  - [x] Telas de planos e aulas do aluno (contratar, pagar, cancelar, confirmar presença) e chamada do professor, com menu por papel.
  - [x] Painel do dono: resumo da semana, inadimplentes e no-shows, agenda do dia com marcação de no-show, quadras e turmas.
  - [ ] Dashboard de ocupação das quadras.
  - [x] Preparação para o deploy (Neon, Render e Vercel): migrations no início do container, limite de uso da IA e login de demonstração sem cadastro.
  - [ ] Publicar nos três serviços.

## Fora do escopo do MVP

- **Aviso de cancelamento por clima:** as quadras são cobertas e as aulas não são canceladas por chuva, então essa funcionalidade foi retirada do MVP (ver [`docs/requisitos.md`](docs/requisitos.md#6-decisões-de-escopo)).
- **Pagamento real:** os pagamentos do sistema são simulados; não há integração com meio de pagamento.
