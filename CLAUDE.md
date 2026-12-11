# ArenaPro

Projeto de portfólio (mentoria) de um Desenvolvedor Full Stack Júnior.
Sistema de gestão para arena de esportes de areia: reservas de quadra, turmas e presença, planos e pagamentos simulados.

## Regras de trabalho

- **Não faça commits nem push.** O próprio usuário commita e faz o push.
- **Explique em português o que cada arquivo faz** ao criá-lo ou alterá-lo. O usuário precisa saber explicar o código em entrevista.
- **Use somente dados fictícios** (seed, testes, exemplos).
- Mostre o plano antes de criar arquivos em tarefas novas.
- Comunicação, nomes de domínio (models, rotas, campos) e documentação em português.

## Estrutura (monorepo)

- `docs/requisitos.md`: levantamento de requisitos com premissas. As quadras são cobertas, por isso o aviso de clima ficou fora do MVP.
- `docs/aprendizados.md`: anotações de aprendizado.
- `api/`: backend.
- `web/`: frontend (ainda vazio).
- `docker-compose.yml`: serviços `db` (PostgreSQL 17, porta **5433** no host) e `api` (porta 3333).

## API (`api/`)

- Node + **Express 5** + TypeScript (`tsx` em dev, `tsc` no build, saída CommonJS).
- **Prisma 7** (`prisma@7`) com `@prisma/adapter-pg`.
  - **Não use Prisma 8 e não rode `npx prisma init`.**
  - Config em `api/prisma.config.ts`; schema em `api/prisma/schema.prisma`.
  - Client gerado em `api/src/generated/prisma` (no .gitignore; rode `npm run db:generate`).
  - Instância única em `api/src/lib/prisma.ts`.
- Tabelas: `usuarios` (papel ADMIN/PROFESSOR/ALUNO), `quadras` (nome único, modalidades, coberta, ativa) e `reservas` (quadra, cliente, `inicio`/`fim` em `timestamptz`, status PENDENTE/CONFIRMADA/CANCELADA/NO_SHOW/REALIZADA/EXPIRADA, `valor` Decimal, origem MANUAL/IA, `expiraEm`) e `pagamentos` (de uma reserva **ou** de um período de assinatura: `reservaId` e `periodoId` opcionais, CHECK `pagamentos_reserva_xor_periodo` com `num_nonnulls(...) = 1`; 1 reserva : N pagamentos; `valor` copiado da reserva ou do período, status PENDENTE/PAGO/CANCELADO/ESTORNADO/ESTORNADO_PARCIAL, gateway SIMULADO, `transacaoId` único, `pagoEm`, `estornadoEm`, `valorReembolsado` Decimal opcional: null = nunca cancelado, 0.00 = cancelado sem reembolso).
- Planos de aula (migration `*_planos`): `planos` (catálogo: `codigo` AVULSO/MENSAL_1X/MENSAL_2X/PACOTE_10, `tipo` PACOTE/MENSAL, `aulas`, `validadeDias` (null no mensal), `valor`, `ativo`; as 4 linhas fictícias são **inseridas pela migration**, não pelo seed, e os testes não apagam esta tabela), `assinaturas` (contrato do aluno: `valor` e `aulasPorPeriodo` copiados do catálogo, `inicio` = âncora dos meses, `terminaEm` (pacote: fim da validade; mensal: null enquanto renova, fim do mês atual ao cancelar), `canceladaEm`, status ATIVA/ENCERRADA) e `periodos_assinatura` (ciclo de créditos `[inicio, fim)`, `numero`, `aulasIncluidas`, `aulasUsadas` (0 até a semana 3), `valor`, status PENDENTE/PAGO, `venceEm` = início + 5 dias; UNIQUE `(assinatura_id, numero)`). Escritos à mão na migration: índice único parcial `assinaturas_uma_ativa_por_aluno` (`WHERE status = 'ATIVA'`), `pagamentos_um_pago_por_periodo`, CHECKs `planos_validade_por_tipo`, `planos_aulas_e_valor_positivos`, `periodos_fim_depois_do_inicio`, `periodos_aulas_validas`.
- CHECK `pagamentos_reembolso_valido` (`valor_reembolsado` nulo ou entre 0 e `valor`), escrito à mão na migration `*_reembolso`.
- Índice único parcial `pagamentos_um_pago_por_reserva` (`reserva_id WHERE status = 'PAGO'`), escrito à mão na migration `*_pagamentos` (o Prisma não suporta o WHERE). Violação chega como P2002 → 409 no `errorHandler`.
- **Exclusion constraint** `reservas_sem_sobreposicao` (btree_gist + `tstzrange(inicio, fim, '[)')`, só para status fora de CANCELADA/EXPIRADA) e CHECK `reservas_fim_depois_do_inicio`: o Prisma não as suporta, então estão escritas à mão no SQL da migration `*_reservas`. Para mudar, crie a migration com `prisma migrate dev --create-only` e edite o SQL. O Prisma não tenta apagá-las (não há drift). A lista de status que liberam o horário em `reservas.service.ts` precisa bater com o `WHERE` da constraint.
- Erros do Postgres que o Prisma 7 + adapter-pg não traduz chegam como `P2039`, com o SQLSTATE em `meta.driverAdapterError.cause.code`. Helper: `src/lib/erroBanco.ts` (`violouConstraint`). 23P01 em reservas → 409 `HORARIO_INDISPONIVEL`, traduzido no service.
- Fuso: `src/lib/fuso.ts` (`America/Sao_Paulo` via `Intl`, sem dependência): `limitesDoDia`, `ehHoraCheia`, `relogioEmSaoPaulo` e `instanteEmSaoPaulo` (relógio de Brasília → instante). A API recebe datas ISO 8601 com fuso obrigatório e responde em UTC.
- Seed: `api/prisma/seed.ts` (dados fictícios; inclui reservas PENDENTE e CONFIRMADA para amanhã e 1 NO_SHOW ontem, só se o aluno demo não tiver reservas; MENSAL_1X em dia para o aluno demo e MENSAL_2X contratado há 40 dias com o mês 2 vencido para `inadimplente@arenapro.dev`, cada um só se o aluno não tiver assinaturas).
- Organização em camadas por módulo: `src/modules/<modulo>/` com `*.routes.ts` → `*.controller.ts` (HTTP + validação Zod) → `*.service.ts` (regras + Prisma, sem Express) e `*.schemas.ts` (Zod).
- Erros: `src/errors/AppError.ts` (erros esperados com status) e `src/middlewares/errorHandler.ts` (formato único `{ erro: { codigo, mensagem, detalhes? } }`; Zod/JSON inválido → 400, AppError → status dele, Prisma P2002 → 409, resto → 500). Express 5 repassa erros async sozinho: sem try/catch nos controllers.
- Rotas:
  - `GET /health`
  - auth: `POST /auth/cadastro` (sempre cria ALUNO; mandar `papel` → 400), `POST /auth/login` (→ `{ token, usuario }`), `GET /auth/me` (exige token).
  - quadras: `GET /quadras` (`?incluirInativas=true`) e `GET /quadras/:id` públicas; `POST /quadras`, `PATCH /quadras/:id`, `DELETE /quadras/:id` (soft delete: `ativa = false`) só ADMIN.
  - reservas (todas exigem token): `POST /reservas` (`{ quadraId, inicio }`; fim = início + 1h (RN02), hora cheia em Brasília (RN06), nasce PENDENTE (RN05), valor fictício R$ 100,00; passado/quadra inativa → 422, conflito → 409), `GET /reservas/minhas`, `GET /reservas?quadraId=&dia=AAAA-MM-DD` (dia de Brasília, só as que ocupam o horário, sem dados do cliente), `PATCH /reservas/:id/cancelar` (dono ou ADMIN; só PENDENTE/CONFIRMADA que ainda não começaram; se CONFIRMADA, reembolso por faixa de antecedência: ≥ 24h → 100% e pagamento ESTORNADO; ≥ 2h e < 24h → 50% e ESTORNADO_PARCIAL; < 2h → 0%, pagamento continua PAGO e o gateway não é chamado; resposta = reserva + `reembolso: { percentual, valor } | null`, com null para PENDENTE). Regra pura em `src/modules/reservas/reembolso.ts` (`calcularReembolso(valorPago, inicio, agora)`, Decimal com ROUND_DOWN), testada nos limites em `tests/reembolso.test.ts`.
  - no-show: `PATCH /reservas/:id/no-show` (só ADMIN; só CONFIRMADA, senão 409 `RESERVA_NAO_MARCAVEL_NO_SHOW`; janela `[fim, fim + 24h)`: antes do fim → 409 `JOGO_NAO_TERMINOU`; a partir de fim + 24h → grava REALIZADA e responde 409 `PRAZO_NO_SHOW_ENCERRADO`; sem reembolso, o pagamento continua PAGO). Regra pura em `src/modules/reservas/finalizacao.ts` (`situacaoNoShow(fim, agora)`, `PRAZO_NO_SHOW_EM_MS`).
  - relatórios (módulo `relatorios`, router inteiro só ADMIN): `GET /relatorios/no-shows` → `[{ cliente: { id, nome, email }, quantidade, ultimoNoShow }]`, só clientes com ≥ 1 NO_SHOW, ordem quantidade desc e nome; `groupBy` + `findMany` com `select` explícito (nunca `senhaHash`). `GET /relatorios/inadimplentes` (RF05) → `[{ cliente, assinaturaId, plano: { codigo, nome }, mesesEmAberto, valorEmAberto, vencidoDesde }]`, só mensais ATIVOS com `terminaEm` null, ordem `vencidoDesde` asc e nome; calcula pela âncora e pelo último mês pago (não depende do job) e filtra em memória.
  - planos: `GET /planos` (público, catálogo ativo, `valor` como texto).
  - assinaturas (módulo `assinaturas`, todas exigem token): `POST /assinaturas` (`{ planoId }`, só ALUNO; contrata **e cobra num passo só**: aprovado → assinatura ATIVA + período 1 PAGO + Pagamento PAGO (201, `{ assinatura, pagamento }`); recusado → 402 e a transação inteira é desfeita, nada fica gravado; plano inexistente/inativo → 404; já tem ATIVA vigente → 409 `PLANO_JA_ATIVO`), `GET /assinaturas/minhas` (só ALUNO; mais recente primeiro; cada uma com `status` efetivo, `renovaAutomaticamente`, `periodoAtual` com `saldo` (ou null se não vigente; calculado com `id: null` se o job ainda não criou o mês) e `financeiro` `{ situacao EM_DIA/INADIMPLENTE, mesesEmAberto, valorEmAberto, vencimentoEmAberto }` só no mensal vigente), `POST /assinaturas/:id/pagar` (só o dono, nem ADMIN; paga o mês PENDENTE mais antigo, criando antes os meses que faltam; nada em aberto/pacote → 409 `NADA_A_PAGAR`; recusado → 402 e Pagamento CANCELADO; responde `{ pagamento, periodo }`), `PATCH /assinaturas/:id/cancelar` (dono ou ADMIN; só mensal → senão 409 `PLANO_NAO_CANCELAVEL`; só em dia, com nenhum mês iniciado sem pagamento → senão 409 `MENSALIDADE_EM_ABERTO`; grava `terminaEm` = fim do mês atual e `canceladaEm`, sem reembolso; de novo → 409 `ASSINATURA_JA_CANCELADA`). Pagar/cancelar assinatura vencida → 409 `ASSINATURA_ENCERRADA` e o status é corrigido para ENCERRADA.
  - Regras puras dos planos: `src/modules/assinaturas/vigencia.ts` (`fimDaValidade(inicio, dias)` em dias de 24h; `adicionarMeses(ancora, n)` no relógio de Brasília com o dia limitado ao último do mês e sempre a partir da âncora (31/01 → 28/02 → 31/03); `inicioDoPeriodo`/`fimDoPeriodo`; `periodosIniciados(ancora, agora)`; `estaVigente`) e `inadimplencia.ts` (`TOLERANCIA_EM_MS` = 5 dias, `vencimentoDoPeriodo`, `resumoFinanceiro(ancora, ultimoPeriodoPago, agora)`: inadimplente a partir de `fim do último mês pago + 5 dias`, inclusive). Meses são pagos sempre em ordem, por isso "último mês pago" basta. "Inadimplente" não é status gravado. Sem bloqueio: mês PENDENTE também dá créditos.
  - Vigência: ATIVA com `terminaEm <= agora` já é tratada como encerrada na hora (`estaVigente`); contratar encerra as vencidas do aluno antes do insert (senão ocupariam o índice único).
  - pagamentos: `POST /pagamentos` (`{ reservaId }`; só o dono, nem ADMIN → 403; aprovado → Pagamento PAGO + reserva CONFIRMADA (201); já paga/expirada/cancelada → 409; gateway recusou → 402 e Pagamento CANCELADO).
- Expiração (prazo = o que vier antes entre criação + 30 min e o início do jogo, gravado em `reservas.expira_em`):
  - A regra "PENDENTE com `expiraEm <= agora` = vencida" vale na hora, sem depender do job: pagar e cancelar recusam (e corrigem o status para EXPIRADA), criar reserva expira as vencidas da quadra antes do insert, a agenda do dia filtra (GET não grava).
  - Job `src/jobs/expirarReservas.ts` (`setInterval` de 1 min, iniciado só no `server.ts`, não nos testes): um único `updateMany` idempotente. É faxina, não garantia.
- Jobs: helper `src/jobs/jobPeriodico.ts` (`iniciarJobPeriodico(nome, tarefa, intervaloMs)`: não empilha execuções, loga e segue em caso de erro, roda ao subir, `unref()`, devolve função para parar). Usado por `expirarReservas.ts`, `realizarReservas.ts` (`realizarReservasEncerradas(agora)`: CONFIRMADA com `fim <= agora − 24h` → REALIZADA; índice `reservas(status, fim)`) e `renovarAssinaturas.ts` (`renovarAssinaturas(agora)` em `assinaturas.service.ts`: ATIVA com `terminaEm <= agora` → ENCERRADA, e cria como PENDENTE os meses que faltam dos mensais via `garantirPeriodos`, com `createMany` + `skipDuplicates` em cima do UNIQUE `(assinatura_id, numero)`; mensal cancelado não ganha mês que comece no `terminaEm` ou depois). Os três são iniciados só no `server.ts`. A tarefa devolve quantas linhas mudou.
- Concorrência: pagar, cancelar e marcar no-show travam a linha da reserva com `SELECT ... FOR UPDATE` (`travarReserva` em `reservas.service.ts`, via `$queryRaw` numa transação interativa). O UPDATE do job espera a trava e reavalia o WHERE. Quando é preciso gravar e mesmo assim responder com erro (ex.: marcar EXPIRADA e devolver 409), a transação devolve `{ ok: false, erro }` e o erro é lançado depois do commit (`ResultadoTransacao`). Limitação conhecida: a trava fica aberta durante a chamada ao gateway (ok para o simulado; gateway real pediria um fluxo em duas fases com webhook).
- Concorrência nos planos: contratar duas vezes ao mesmo tempo é resolvido pelo índice `assinaturas_uma_ativa_por_aluno`: o INSERT vem **antes** da cobrança, o segundo espera o commit do primeiro e recebe P2002 (traduzido no service para 409 `PLANO_JA_ATIVO`), sem chamar o gateway. Pagar e cancelar travam a linha da assinatura (`travarAssinatura`, `SELECT ... FOR UPDATE`); `pagamentos_um_pago_por_periodo` é a rede de segurança.
- Gateway: `src/modules/pagamentos/gateway/` (interface `GatewayPagamento` com `cobrar`/`estornar({ transacaoId, valor })` (estorno total ou parcial), `SimuladoGateway` sempre aprova com `transacaoId` `sim_<uuid>`, instância única `gateway` em `index.ts`; nos testes, `jest.spyOn(gateway, ...)`).
- Autenticação (JWT):
  - `src/lib/jwt.ts`: HS256 fixo na geração e na verificação; payload `{ sub: id, papel }`; a API não sobe sem `JWT_SECRET` (mín. 32 caracteres).
  - `src/middlewares/autenticar.ts` (→ 401, preenche `req.usuario`) e `autorizar(...papeis)` (→ 403). Ordem nas rotas: `autenticar → autorizar → controller`. Tipo de `req.usuario` em `src/types/express.d.ts`.
  - Login com erro genérico ("E-mail ou senha inválidos") para e-mail inexistente e senha errada, com hash falso para igualar o tempo. A senha (`senhaHash`) nunca sai da API. E-mail salvo em minúsculas.
  - ADMIN e PROFESSOR só vêm do seed por enquanto (senha fictícia `senha123`). O papel fica no token: mudança de papel só vale após o token expirar.
- Decisões adiadas: reativar quadra; nome único de quadra sem diferenciar maiúsculas; refresh token/logout; rate limit no login; rota para ADMIN criar professores; desfazer no-show marcado por engano; penalidade por acúmulo de no-shows; confirmação de presença (RN04); ADMIN reservar em nome de cliente, registrar pagamento no balcão e ver agenda com dados do cliente; gateway real com webhook e conciliação; preço por quadra; limite de antecedência; consumo de créditos de aula (semana 3); reembolso ao cancelar plano; troca de plano no meio do período; CRUD de planos pelo ADMIN; cobrança automática do mensal; bloqueio de inadimplente; histórico da tentativa recusada na contratação de plano.
- Scripts: `dev`, `build`, `start`, `db:generate`, `db:migrate`, `db:seed`, `test`, `test:db`.
- `.env` (fora do git; ver `.env.example`): `PORT`, `DATABASE_URL` (porta 5433), `JWT_SECRET`, `JWT_EXPIRES_IN`. O serviço `api` do docker-compose lê `api/.env` via `env_file`.
- `npm audit`: 3 "high" vêm do `effect` (dependência do Prisma 7); `npm audit fix --force` rebaixaria para Prisma 6, então não rodar.

## Testes

- Jest + Supertest + `@swc/jest` (não `ts-jest`, por causa do TypeScript 7), em `api/tests/`.
- Integração com banco real separado `arenapro_test` (`.env.test`, ver `.env.test.example`). `tests/setup.ts` recusa rodar em outro banco e limpa as tabelas antes de cada teste. `tests/helpers/auth.ts` → `usuarioDoPapel(papel)` cria um usuário fictício (e-mail único) e devolve `{ usuario, header }`; `headerDoPapel(papel)` devolve só o header `Authorization`. O setup apaga `pagamentos`, `periodos_assinatura`, `assinaturas`, `reservas`, `quadras` e `usuarios`, nessa ordem (FK); **não** apaga `planos` (catálogo da migration; teste que mexer nele desfaz no fim). Testes de expiração não usam relógio falso: gravam `expiraEm` no passado. `tests/helpers/assinaturas.ts` → `assinaturaNoBanco(alunoId, codigo, { inicio, pagos, criados, terminaEm, status })`, `mesesAtras(meses, dias)` e `diasAtras(dias)` para cenários de plano no passado. Limites exatos de tempo (reembolso, no-show, REALIZADA, validade, meses, inadimplência) são testados em funções que recebem o `agora` (`reembolso.test.ts`, `finalizacao.test.ts`, `vigencia.test.ts`, `inadimplencia.test.ts`). Planos: `planos.test.ts` e `assinaturas.test.ts` (inclui o job e o `GET /relatorios/inadimplentes`).
- `npm run test:db` aplica as migrations no banco de teste (rodar após cada migration nova); `npm test` roda os testes; `npm run typecheck` roda o `tsc --noEmit`.
- Nos scripts, use o binário **`dotenv-cli`**, nunca `dotenv`: o pacote `dotenv` v18 também registra um binário `dotenv` com outra sintaxe, e qual deles vence depende da ordem de instalação (quebra no `npm ci` limpo). Sem o arquivo `.env.test`, o `dotenv-cli` usa as variáveis do ambiente.

## CI (GitHub Actions)

- `.github/workflows/ci.yml`: em push e pull request na `main`. Service PostgreSQL 17 (`arenapro_test`, porta 5432), Node 24 com cache do npm, `working-directory: api`.
- Passos: `npm ci` → `db:generate` → `test:db` → `typecheck` → `test` → passo que roda os testes com um banco errado e exige que a trava do `tests/setup.ts` bloqueie.
- `DATABASE_URL`, `JWT_SECRET` e `JWT_EXPIRES_IN` são fictícios e ficam no próprio YAML (nada de segredo real). Segredo de verdade iria em GitHub Secrets.
- Badge no `README.md` (repositório público `LUCASbrms/arenapro`).
- Para simular o CI localmente: copiar só os arquivos versionados (`git ls-files --cached --others --exclude-standard`) para uma pasta temporária, subir um Postgres limpo em outra porta e rodar os passos na ordem.

## Como rodar localmente

```bash
docker compose up -d db
cd api
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev

# testes
npm run test:db
npm test
```
