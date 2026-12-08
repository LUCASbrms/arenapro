-- AlterEnum
ALTER TYPE "StatusPagamento" ADD VALUE 'ESTORNADO_PARCIAL';

-- AlterTable
ALTER TABLE "pagamentos" ADD COLUMN     "valor_reembolsado" DECIMAL(10,2);

-- ---------------------------------------------------------------------------
-- Escrito à mão: CHECK do valor reembolsado (o Prisma não suporta CHECK).
-- null = o pagamento nunca passou por cancelamento; senão, fica entre 0 e o valor
-- pago. Rede de segurança: o reembolso nunca pode passar do que foi cobrado.
-- ---------------------------------------------------------------------------
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_reembolso_valido"
  CHECK ("valor_reembolsado" IS NULL OR ("valor_reembolsado" >= 0 AND "valor_reembolsado" <= "valor"));
