import { Router } from "express";
import * as assinaturasController from "./assinaturas.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Rotas das assinaturas de planos de aula (prefixo "/assinaturas" no app.ts). Todas exigem login.
export const assinaturasRoutes = Router();

assinaturasRoutes.use(autenticar);

// Só o aluno contrata e vê os próprios planos (ADMIN e PROFESSOR -> 403).
assinaturasRoutes.post("/", autorizar("ALUNO"), assinaturasController.contratar);
assinaturasRoutes.get("/minhas", autorizar("ALUNO"), assinaturasController.listarMinhas);
// Pagar o mês em aberto: só o dono (conferido no service, porque depende da assinatura).
assinaturasRoutes.post("/:id/pagar", assinaturasController.pagar);
// Cancelar: dono ou ADMIN (conferido no service). PATCH: o registro continua no banco.
assinaturasRoutes.patch("/:id/cancelar", assinaturasController.cancelar);
