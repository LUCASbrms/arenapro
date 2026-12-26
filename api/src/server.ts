import "dotenv/config";
import app from "./app";
import { criarEncerramento } from "./lib/encerramento";
import { prisma } from "./lib/prisma";
import { modoDemoLigado } from "./middlewares/bloquearCadastroNaDemo";
import { iniciarJobDeExpiracao } from "./jobs/expirarReservas";
import { iniciarJobDeRealizacao } from "./jobs/realizarReservas";
import { iniciarJobDeAssinaturas } from "./jobs/renovarAssinaturas";

// Em produção a porta vem da hospedagem (o Render define PORT); 3333 é só o padrão local.
const PORT = Number(process.env.PORT) || 3333;

// No Express 5, um erro ao abrir a porta (ex.: já está em uso) chega neste callback.
const servidor = app.listen(PORT, (erro) => {
  if (erro) {
    console.error(`Não foi possível abrir a porta ${PORT}:`, erro.message);
    process.exit(1);
  }
  console.log(`API rodando em http://localhost:${PORT}`);
  if (modoDemoLigado()) console.log("Modo demonstração ligado: cadastro desativado");
});

// Jobs ficam aqui (e não no app.ts) para não rodarem durante os testes.
const pararJobs = [iniciarJobDeExpiracao(), iniciarJobDeRealizacao(), iniciarJobDeAssinaturas()];

// SIGTERM: a hospedagem (ou o docker stop) pede para encerrar. SIGINT: Ctrl+C no terminal.
const encerrar = criarEncerramento({
  servidor,
  pararJobs,
  desconectarBanco: () => prisma.$disconnect(),
  sair: (codigo) => process.exit(codigo),
});
process.on("SIGTERM", () => void encerrar("SIGTERM"));
process.on("SIGINT", () => void encerrar("SIGINT"));
