-- CreateEnum
CREATE TYPE "StatusConfirmacao" AS ENUM ('CONFIRMADA', 'DESCONFIRMADA', 'PRESENTE', 'FALTOU');

-- CreateTable
CREATE TABLE "turmas" (
    "id" SERIAL NOT NULL,
    "modalidade" "Modalidade" NOT NULL,
    "professor_id" INTEGER NOT NULL,
    "quadra_id" INTEGER NOT NULL,
    "dia_semana" INTEGER NOT NULL,
    "hora" INTEGER NOT NULL,
    "capacidade" INTEGER NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "vigente_desde" TIMESTAMPTZ(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "turmas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aulas" (
    "id" SERIAL NOT NULL,
    "turma_id" INTEGER NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fim" TIMESTAMPTZ(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aulas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "confirmacoes" (
    "id" SERIAL NOT NULL,
    "aula_id" INTEGER NOT NULL,
    "aluno_id" INTEGER NOT NULL,
    "periodo_id" INTEGER NOT NULL,
    "status" "StatusConfirmacao" NOT NULL DEFAULT 'CONFIRMADA',
    "confirmada_em" TIMESTAMPTZ(3) NOT NULL,
    "desconfirmada_em" TIMESTAMPTZ(3),
    "chamada_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "confirmacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "turmas_professor_id_idx" ON "turmas"("professor_id");

-- CreateIndex
CREATE UNIQUE INDEX "aulas_turma_id_inicio_key" ON "aulas"("turma_id", "inicio");

-- CreateIndex
CREATE INDEX "confirmacoes_aula_id_idx" ON "confirmacoes"("aula_id");

-- CreateIndex
CREATE INDEX "confirmacoes_aluno_id_idx" ON "confirmacoes"("aluno_id");

-- AddForeignKey
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_professor_id_fkey" FOREIGN KEY ("professor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_quadra_id_fkey" FOREIGN KEY ("quadra_id") REFERENCES "quadras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aulas" ADD CONSTRAINT "aulas_turma_id_fkey" FOREIGN KEY ("turma_id") REFERENCES "turmas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "confirmacoes" ADD CONSTRAINT "confirmacoes_aula_id_fkey" FOREIGN KEY ("aula_id") REFERENCES "aulas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "confirmacoes" ADD CONSTRAINT "confirmacoes_aluno_id_fkey" FOREIGN KEY ("aluno_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "confirmacoes" ADD CONSTRAINT "confirmacoes_periodo_id_fkey" FOREIGN KEY ("periodo_id") REFERENCES "periodos_assinatura"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Escrito à mão: o Prisma não suporta CHECK, índice único com WHERE nem gatilhos.
-- (O valor BEACH_TENNIS_KIDS do enum veio numa migration anterior e separada: o
-- Postgres não deixa usar um valor novo de enum na mesma transação em que foi criado.)
-- ===========================================================================

-- Turma: dia da semana ISO (1 = segunda ... 7 = domingo), hora cheia 0..23, capacidade positiva.
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_dia_semana_valido"
  CHECK ("dia_semana" BETWEEN 1 AND 7);

ALTER TABLE "turmas" ADD CONSTRAINT "turmas_hora_valida"
  CHECK ("hora" BETWEEN 0 AND 23);

ALTER TABLE "turmas" ADD CONSTRAINT "turmas_capacidade_positiva"
  CHECK ("capacidade" > 0);

ALTER TABLE "aulas" ADD CONSTRAINT "aulas_fim_depois_do_inicio"
  CHECK ("fim" > "inicio");

-- Turma x turma: uma quadra não tem duas turmas ativas no mesmo dia da semana e hora.
-- Violação -> P2002 no Prisma -> 409 no service.
CREATE UNIQUE INDEX "turmas_um_horario_por_quadra"
  ON "turmas" ("quadra_id", "dia_semana", "hora")
  WHERE "ativa";

-- No máximo 1 confirmação "valendo" por aluno na aula. Desconfirmada não conta: o aluno
-- pode desconfirmar e confirmar de novo (o histórico fica). Rede de segurança contra o
-- clique duplo (o service já barra com a trava da aula).
CREATE UNIQUE INDEX "confirmacoes_uma_por_aluno_na_aula"
  ON "confirmacoes" ("aula_id", "aluno_id")
  WHERE "status" <> 'DESCONFIRMADA';

-- ---------------------------------------------------------------------------
-- Turma x reserva (a aula ocupa a quadra)
-- ---------------------------------------------------------------------------
-- UNIQUE, EXCLUDE e CHECK só enxergam uma tabela; a regra entre "reservas" e "turmas"
-- precisa de gatilhos (triggers), um em cada tabela.

-- true se o intervalo [p_inicio, p_fim) encosta em alguma aula da turma
-- (dia da semana p_dia_semana, das p_hora às p_hora + 1, no relógio de Brasília,
-- só as aulas que começam em p_vigente_desde ou depois).
-- Como uma aula ocupa um bloco inteiro de hora cheia, basta percorrer os blocos de 1h
-- que o intervalo toca: 19:00-20:00 toca o bloco das 19h; 19:30-20:30 toca 19h e 20h.
-- Funciona para qualquer duração de reserva, sem depender da regra de 1h (RN02).
CREATE FUNCTION "intervalo_ocupa_turma"(
  p_inicio timestamptz,
  p_fim timestamptz,
  p_dia_semana integer,
  p_hora integer,
  p_vigente_desde timestamptz
) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
    -- "AT TIME ZONE" converte o instante para o relógio de Brasília (timestamp sem fuso)
    FROM generate_series(
      date_trunc('hour', p_inicio AT TIME ZONE 'America/Sao_Paulo'),
      (p_fim AT TIME ZONE 'America/Sao_Paulo') - interval '1 microsecond',
      interval '1 hour'
    ) AS bloco
    WHERE extract(isodow FROM bloco) = p_dia_semana
      AND extract(hour FROM bloco) = p_hora
      -- e de volta para instante, para comparar com o início da turma
      AND (bloco AT TIME ZONE 'America/Sao_Paulo') >= p_vigente_desde
  )
$$;

-- Concorrência: os dois gatilhos começam travando a linha da QUADRA (FOR NO KEY UPDATE).
-- Uma reserva e uma turma criadas ao mesmo tempo na mesma quadra se enfileiram: a segunda
-- espera o commit da primeira e, ao consultar, já enxerga a linha nova (em READ COMMITTED,
-- cada consulta de uma função plpgsql vê o que já foi commitado). Sem a trava, as duas
-- consultariam ao mesmo tempo, não veriam uma à outra e as duas seriam gravadas.
-- NO KEY UPDATE (e não UPDATE) para não bloquear as checagens de FK de outras transações.
--
-- O erro usa o SQLSTATE 23P01 (exclusion_violation), o mesmo da reservas_sem_sobreposicao,
-- e leva o nome da regra entre aspas na mensagem: o violouConstraint (src/lib/erroBanco.ts)
-- reconhece os dois e o service responde 409.

-- Reserva nova (ou que muda de quadra/horário) em cima de uma aula -> erro.
-- Reserva CANCELADA/EXPIRADA não ocupa o horário (mesma lista da reservas_sem_sobreposicao).
-- Não dispara em mudança só de status (pagar, expirar, no-show...): esses não mudam o horário.
CREATE FUNCTION "reservas_bloqueio_turma"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" IN ('CANCELADA', 'EXPIRADA') THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM "quadras" WHERE "id" = NEW."quadra_id" FOR NO KEY UPDATE;

  IF EXISTS (
    SELECT 1 FROM "turmas" t
    WHERE t."quadra_id" = NEW."quadra_id"
      AND t."ativa"
      AND "intervalo_ocupa_turma"(NEW."inicio", NEW."fim", t."dia_semana", t."hora", t."vigente_desde")
  ) THEN
    RAISE EXCEPTION 'Há uma turma nesta quadra neste horário ("reservas_conflito_com_turma")'
      USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'reservas_conflito_com_turma';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER "reservas_bloqueio_turma"
  BEFORE INSERT OR UPDATE OF "quadra_id", "inicio", "fim" ON "reservas"
  FOR EACH ROW EXECUTE FUNCTION "reservas_bloqueio_turma"();

-- Turma nova (ou reativada / que muda de horário) em cima de reservas que ocupam o horário
-- a partir do vigente_desde -> erro. Reservas passadas naquele dia e hora não contam.
-- PENDENTE vencida ainda conta aqui: o service expira as da quadra antes do INSERT.
CREATE FUNCTION "turmas_bloqueio_reserva"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW."ativa" THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM "quadras" WHERE "id" = NEW."quadra_id" FOR NO KEY UPDATE;

  IF EXISTS (
    SELECT 1 FROM "reservas" r
    WHERE r."quadra_id" = NEW."quadra_id"
      AND r."status" NOT IN ('CANCELADA', 'EXPIRADA')
      AND r."fim" > NEW."vigente_desde"
      AND "intervalo_ocupa_turma"(r."inicio", r."fim", NEW."dia_semana", NEW."hora", NEW."vigente_desde")
  ) THEN
    RAISE EXCEPTION 'Há reservas nesta quadra no horário da turma ("turmas_conflito_com_reserva")'
      USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'turmas_conflito_com_reserva';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER "turmas_bloqueio_reserva"
  BEFORE INSERT OR UPDATE OF "quadra_id", "dia_semana", "hora", "ativa", "vigente_desde" ON "turmas"
  FOR EACH ROW EXECUTE FUNCTION "turmas_bloqueio_reserva"();
