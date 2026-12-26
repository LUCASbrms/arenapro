import express from "express";
import { authRoutes } from "./modules/auth/auth.routes";
import { quadrasRoutes } from "./modules/quadras/quadras.routes";
import { reservasRoutes } from "./modules/reservas/reservas.routes";
import { pagamentosRoutes } from "./modules/pagamentos/pagamentos.routes";
import { relatoriosRoutes } from "./modules/relatorios/relatorios.routes";
import { planosRoutes } from "./modules/planos/planos.routes";
import { assinaturasRoutes } from "./modules/assinaturas/assinaturas.routes";
import { turmasRoutes } from "./modules/turmas/turmas.routes";
import { professoresRoutes } from "./modules/professores/professores.routes";
import { iaRoutes } from "./modules/ia/ia.routes";
import { errorHandler, rotaNaoEncontrada } from "./middlewares/errorHandler";
import { corsMiddleware } from "./lib/cors";

const app = express();

// CORS antes de tudo: o preflight (OPTIONS) do navegador é respondido aqui, sem chegar às rotas.
app.use(corsMiddleware);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRoutes);
app.use("/quadras", quadrasRoutes);
app.use("/reservas", reservasRoutes);
app.use("/pagamentos", pagamentosRoutes);
app.use("/relatorios", relatoriosRoutes);
app.use("/planos", planosRoutes);
app.use("/assinaturas", assinaturasRoutes);
app.use("/turmas", turmasRoutes);
app.use("/professores", professoresRoutes);
app.use("/ia", iaRoutes);

// A ordem importa: estes dois vêm depois de todas as rotas.
app.use(rotaNaoEncontrada);
app.use(errorHandler);

export default app;
