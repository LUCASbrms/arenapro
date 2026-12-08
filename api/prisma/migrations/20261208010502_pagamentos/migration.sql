-- CreateEnum
CREATE TYPE "StatusPagamento" AS ENUM ('PENDENTE', 'PAGO', 'CANCELADO', 'ESTORNADO');

-- CreateEnum
CREATE TYPE "GatewayPagamento" AS ENUM ('SIMULADO');

-- ---------------------------------------------------------------------------
-- reservas.expira_em (editado à mão): o Prisma geraria "ADD COLUMN ... NOT NULL",
-- que falha se a tabela já tiver linhas. Então são três passos:
-- 1) cria a coluna aceitando NULL; 2) preenche as linhas existentes; 3) exige NOT NULL.
-- ---------------------------------------------------------------------------
ALTER TABLE "reservas" ADD COLUMN "expira_em" TIMESTAMPTZ(3);

-- Mesma regra da API: o que vier antes entre (criação + 30 min) e o início do jogo.
-- criado_em é TIMESTAMP sem fuso (o Prisma grava em UTC), por isso o AT TIME ZONE 'UTC'
-- para convertê-lo em instante antes de comparar com "inicio" (timestamptz).
UPDATE "reservas"
SET "expira_em" = LEAST(("criado_em" AT TIME ZONE 'UTC') + INTERVAL '30 minutes', "inicio");

ALTER TABLE "reservas" ALTER COLUMN "expira_em" SET NOT NULL;

-- CreateTable
CREATE TABLE "pagamentos" (
    "id" SERIAL NOT NULL,
    "reserva_id" INTEGER NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "status" "StatusPagamento" NOT NULL,
    "gateway" "GatewayPagamento" NOT NULL DEFAULT 'SIMULADO',
    "transacao_id" TEXT,
    "pago_em" TIMESTAMPTZ(3),
    "estornado_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pagamentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pagamentos_transacao_id_key" ON "pagamentos"("transacao_id");

-- CreateIndex
CREATE INDEX "pagamentos_reserva_id_idx" ON "pagamentos"("reserva_id");

-- CreateIndex
CREATE INDEX "reservas_status_expira_em_idx" ON "reservas"("status", "expira_em");

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_reserva_id_fkey" FOREIGN KEY ("reserva_id") REFERENCES "reservas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Escrito à mão: índice único PARCIAL (o Prisma não suporta o WHERE).
-- Uma reserva pode ter vários pagamentos (ex.: um CANCELADO e depois um PAGO),
-- mas no máximo um PAGO. Rede de segurança contra pagar duas vezes.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "pagamentos_um_pago_por_reserva"
  ON "pagamentos" ("reserva_id")
  WHERE "status" = 'PAGO';
