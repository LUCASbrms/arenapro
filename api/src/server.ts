import "dotenv/config";
import app from "./app";
import { iniciarJobDeExpiracao } from "./jobs/expirarReservas";
import { iniciarJobDeRealizacao } from "./jobs/realizarReservas";
import { iniciarJobDeAssinaturas } from "./jobs/renovarAssinaturas";

const PORT = Number(process.env.PORT) || 3333;

app.listen(PORT, () => {
  console.log(`API rodando em http://localhost:${PORT}`);
});

// Jobs ficam aqui (e não no app.ts) para não rodarem durante os testes.
iniciarJobDeExpiracao();
iniciarJobDeRealizacao();
iniciarJobDeAssinaturas();
