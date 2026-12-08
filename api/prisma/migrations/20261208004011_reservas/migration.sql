-- CreateEnum
CREATE TYPE "StatusReserva" AS ENUM ('PENDENTE', 'CONFIRMADA', 'CANCELADA', 'NO_SHOW', 'REALIZADA', 'EXPIRADA');

-- CreateEnum
CREATE TYPE "OrigemReserva" AS ENUM ('MANUAL', 'IA');

-- CreateTable
CREATE TABLE "reservas" (
    "id" SERIAL NOT NULL,
    "quadra_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fim" TIMESTAMPTZ(3) NOT NULL,
    "status" "StatusReserva" NOT NULL DEFAULT 'PENDENTE',
    "valor" DECIMAL(10,2) NOT NULL,
    "origem" "OrigemReserva" NOT NULL DEFAULT 'MANUAL',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reservas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reservas_cliente_id_inicio_idx" ON "reservas"("cliente_id", "inicio");

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_quadra_id_fkey" FOREIGN KEY ("quadra_id") REFERENCES "quadras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Parte escrita à mão: o Prisma não suporta CHECK nem exclusion constraint,
-- então elas ficam só aqui, no SQL da migration.
-- ---------------------------------------------------------------------------

-- btree_gist permite que o índice GiST (que entende intervalos) também compare
-- inteiros com "=". Assim uma única regra junta "mesma quadra" + "períodos sobrepostos".
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- O fim precisa ser depois do início (intervalo vazio ou invertido não faz sentido).
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_fim_depois_do_inicio"
  CHECK ("fim" > "inicio");

-- RN01: duas reservas que ocupam o horário não podem se sobrepor na mesma quadra.
-- '[)' = início incluído, fim excluído: 19h-20h e 20h-21h NÃO conflitam.
-- WHERE: canceladas e expiradas liberam o horário; as demais (inclusive
-- REALIZADA e NO_SHOW, que de fato ocuparam a quadra) continuam bloqueando.
-- Violação gera o erro SQLSTATE 23P01, que a API transforma em HTTP 409.
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_sem_sobreposicao"
  EXCLUDE USING gist (
    "quadra_id" WITH =,
    tstzrange("inicio", "fim", '[)') WITH &&
  )
  WHERE ("status" NOT IN ('CANCELADA', 'EXPIRADA'));
