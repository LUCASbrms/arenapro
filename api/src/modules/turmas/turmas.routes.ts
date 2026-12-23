import { Router } from "express";
import * as turmasController from "./turmas.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Rotas das turmas e das aulas (prefixo "/turmas" no app.ts). Todas exigem login.
// A aula é identificada pela turma + o dia (AAAA-MM-DD, em Brasília): a turma já define a hora.
export const turmasRoutes = Router();

turmasRoutes.use(autenticar);

turmasRoutes.post("/", autorizar("ADMIN"), turmasController.criar);
turmasRoutes.get("/", turmasController.listar); // ?modalidade=BEACH_TENNIS
turmasRoutes.get("/minhas", autorizar("PROFESSOR"), turmasController.listarMinhas); // turmas do professor do token
turmasRoutes.get("/:id/aulas",turmasController.listarAulas); // próximas aulas com vagas

// "Minha confirmação nesta aula": POST cria, DELETE desfaz (a linha fica no banco como
// DESCONFIRMADA, para o histórico; para quem usa a API, a confirmação deixou de existir).
turmasRoutes.post("/:id/aulas/:data/confirmacao", autorizar("ALUNO"), turmasController.confirmar);
turmasRoutes.delete("/:id/aulas/:data/confirmacao", autorizar("ALUNO"), turmasController.desconfirmar);

// Chamada: ver (professor da turma ou ADMIN) e registrar/corrigir (só o professor da turma).
turmasRoutes.get("/:id/aulas/:data/chamada", autorizar("PROFESSOR", "ADMIN"), turmasController.verChamada);
turmasRoutes.patch("/:id/aulas/:data/chamada", autorizar("PROFESSOR"), turmasController.registrarChamada);
