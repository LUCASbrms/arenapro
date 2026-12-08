import express from "express";
import { authRoutes } from "./modules/auth/auth.routes";
import { quadrasRoutes } from "./modules/quadras/quadras.routes";
import { reservasRoutes } from "./modules/reservas/reservas.routes";
import { pagamentosRoutes } from "./modules/pagamentos/pagamentos.routes";
import { relatoriosRoutes } from "./modules/relatorios/relatorios.routes";
import { errorHandler, rotaNaoEncontrada } from "./middlewares/errorHandler";

const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRoutes);
app.use("/quadras", quadrasRoutes);
app.use("/reservas", reservasRoutes);
app.use("/pagamentos", pagamentosRoutes);
app.use("/relatorios", relatoriosRoutes);

// A ordem importa: estes dois vêm depois de todas as rotas.
app.use(rotaNaoEncontrada);
app.use(errorHandler);

export default app;
