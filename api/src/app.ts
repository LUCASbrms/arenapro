import express from "express";
import { quadrasRoutes } from "./modules/quadras/quadras.routes";
import { errorHandler, rotaNaoEncontrada } from "./middlewares/errorHandler";

const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/quadras", quadrasRoutes);

// A ordem importa: estes dois vêm depois de todas as rotas.
app.use(rotaNaoEncontrada);
app.use(errorHandler);

export default app;
