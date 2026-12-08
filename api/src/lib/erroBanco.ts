import { Prisma } from "../generated/prisma/client";

// Códigos de erro do PostgreSQL (SQLSTATE) que tratamos.
export const SQLSTATE = {
  VIOLACAO_EXCLUSION: "23P01", // exclusion constraint (ex.: horário sobreposto)
} as const;

// Formato em que o Prisma 7 com @prisma/adapter-pg entrega erros do banco que
// ele não traduz para um código próprio (como faz com o P2002): o erro vem com
// code "P2039" e o erro original do Postgres fica em meta.driverAdapterError.cause.
type CausaDoAdapter = { code?: string; message?: string };

function causaDoBanco(erro: unknown): CausaDoAdapter | undefined {
  if (!(erro instanceof Prisma.PrismaClientKnownRequestError)) return undefined;
  const meta = erro.meta as { driverAdapterError?: { cause?: CausaDoAdapter } } | undefined;
  return meta?.driverAdapterError?.cause;
}

// true se o erro é a violação daquela constraint específica.
// Confere o SQLSTATE e também o nome da constraint, para não confundir
// com outra constraint do mesmo tipo que venha a existir.
export function violouConstraint(erro: unknown, sqlstate: string, nomeConstraint: string) {
  const causa = causaDoBanco(erro);
  return causa?.code === sqlstate && (causa.message ?? "").includes(`"${nomeConstraint}"`);
}
