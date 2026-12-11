-- CreateEnum
CREATE TYPE "CodigoPlano" AS ENUM ('AVULSO', 'MENSAL_1X', 'MENSAL_2X', 'PACOTE_10');

-- CreateEnum
CREATE TYPE "TipoPlano" AS ENUM ('PACOTE', 'MENSAL');

-- CreateEnum
CREATE TYPE "StatusAssinatura" AS ENUM ('ATIVA', 'ENCERRADA');

-- CreateEnum
CREATE TYPE "StatusPeriodo" AS ENUM ('PENDENTE', 'PAGO');

-- AlterTable
ALTER TABLE "pagamentos" ADD COLUMN     "periodo_id" INTEGER,
ALTER COLUMN "reserva_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "planos" (
    "id" SERIAL NOT NULL,
    "codigo" "CodigoPlano" NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoPlano" NOT NULL,
    "aulas" INTEGER NOT NULL,
    "validade_dias" INTEGER,
    "valor" DECIMAL(10,2) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assinaturas" (
    "id" SERIAL NOT NULL,
    "aluno_id" INTEGER NOT NULL,
    "plano_id" INTEGER NOT NULL,
    "status" "StatusAssinatura" NOT NULL DEFAULT 'ATIVA',
    "valor" DECIMAL(10,2) NOT NULL,
    "aulas_por_periodo" INTEGER NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "termina_em" TIMESTAMPTZ(3),
    "cancelada_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assinaturas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "periodos_assinatura" (
    "id" SERIAL NOT NULL,
    "assinatura_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fim" TIMESTAMPTZ(3) NOT NULL,
    "aulas_incluidas" INTEGER NOT NULL,
    "aulas_usadas" INTEGER NOT NULL DEFAULT 0,
    "valor" DECIMAL(10,2) NOT NULL,
    "status" "StatusPeriodo" NOT NULL DEFAULT 'PENDENTE',
    "vence_em" TIMESTAMPTZ(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "periodos_assinatura_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "planos_codigo_key" ON "planos"("codigo");

-- CreateIndex
CREATE INDEX "assinaturas_aluno_id_idx" ON "assinaturas"("aluno_id");

-- CreateIndex
CREATE INDEX "assinaturas_status_termina_em_idx" ON "assinaturas"("status", "termina_em");

-- CreateIndex
CREATE UNIQUE INDEX "periodos_assinatura_assinatura_id_numero_key" ON "periodos_assinatura"("assinatura_id", "numero");

-- CreateIndex
CREATE INDEX "pagamentos_periodo_id_idx" ON "pagamentos"("periodo_id");

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_periodo_id_fkey" FOREIGN KEY ("periodo_id") REFERENCES "periodos_assinatura"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_aluno_id_fkey" FOREIGN KEY ("aluno_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_plano_id_fkey" FOREIGN KEY ("plano_id") REFERENCES "planos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periodos_assinatura" ADD CONSTRAINT "periodos_assinatura_assinatura_id_fkey" FOREIGN KEY ("assinatura_id") REFERENCES "assinaturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Escrito à mão (o Prisma não suporta CHECK nem índice único com WHERE).
-- ===========================================================================

-- Um pagamento é de uma reserva OU de um período de assinatura: exatamente um dos dois.
-- num_nonnulls conta quantos argumentos não são nulos.
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_reserva_xor_periodo"
  CHECK (num_nonnulls("reserva_id", "periodo_id") = 1);

-- No máximo um pagamento PAGO por período (rede de segurança contra pagar o mês duas vezes).
-- Pagamentos de reserva têm periodo_id nulo, e nulos não conflitam num índice único.
CREATE UNIQUE INDEX "pagamentos_um_pago_por_periodo"
  ON "pagamentos" ("periodo_id")
  WHERE "status" = 'PAGO';

-- Só 1 assinatura ATIVA por aluno. É o que resolve "contratar duas vezes ao mesmo tempo":
-- o segundo INSERT espera o commit do primeiro e falha com violação de unicidade (P2002 -> 409).
CREATE UNIQUE INDEX "assinaturas_uma_ativa_por_aluno"
  ON "assinaturas" ("aluno_id")
  WHERE "status" = 'ATIVA';

-- Catálogo coerente: pacote tem validade em dias; mensal não tem (usa o mês de calendário).
ALTER TABLE "planos" ADD CONSTRAINT "planos_validade_por_tipo"
  CHECK (("tipo" = 'PACOTE' AND "validade_dias" > 0) OR ("tipo" = 'MENSAL' AND "validade_dias" IS NULL));

ALTER TABLE "planos" ADD CONSTRAINT "planos_aulas_e_valor_positivos"
  CHECK ("aulas" > 0 AND "valor" > 0);

-- Período [inicio, fim) não vazio e créditos usados entre 0 e os incluídos.
ALTER TABLE "periodos_assinatura" ADD CONSTRAINT "periodos_fim_depois_do_inicio"
  CHECK ("fim" > "inicio");

ALTER TABLE "periodos_assinatura" ADD CONSTRAINT "periodos_aulas_validas"
  CHECK ("aulas_usadas" >= 0 AND "aulas_usadas" <= "aulas_incluidas");

-- ---------------------------------------------------------------------------
-- Catálogo de planos (valores fictícios). Fica na migration, e não no seed, porque são
-- dados do sistema: o banco de teste e o de produção já nascem com o catálogo.
-- ---------------------------------------------------------------------------
INSERT INTO "planos" ("codigo", "nome", "tipo", "aulas", "validade_dias", "valor") VALUES
  ('AVULSO',    'Aula avulsa',          'PACOTE', 1,  30,   40.00),
  ('MENSAL_1X', 'Mensal 1x por semana', 'MENSAL', 4,  NULL, 120.00),
  ('MENSAL_2X', 'Mensal 2x por semana', 'MENSAL', 8,  NULL, 200.00),
  ('PACOTE_10', 'Pacote de 10 aulas',   'PACOTE', 10, 60,   350.00);
