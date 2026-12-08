import { Router } from "express";
import * as pagamentosController from "./pagamentos.controller";
import { autenticar } from "../../middlewares/autenticar";

// Rotas dos pagamentos (prefixo "/pagamentos" no app.ts). Exigem login.
export const pagamentosRoutes = Router();

pagamentosRoutes.use(autenticar);

// Pagar cria um recurso "pagamento" -> POST /pagamentos { reservaId }.
pagamentosRoutes.post("/", pagamentosController.pagar);
