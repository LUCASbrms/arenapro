import { Router } from "express";
import * as iaController from "./ia.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Rotas da IA (prefixo "/ia" no app.ts). Todas exigem login.
export const iaRoutes = Router();

iaRoutes.use(autenticar);

// Reserva em linguagem natural: só ALUNO. Devolve uma proposta; não cria a reserva.
iaRoutes.post("/reservas/interpretar", autorizar("ALUNO"), iaController.interpretarReserva);
