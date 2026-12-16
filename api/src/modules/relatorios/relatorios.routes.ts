import { Router } from "express";
import * as relatoriosController from "./relatorios.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Rotas de relatórios (prefixo "/relatorios" no app.ts). Todas só para ADMIN:
// autenticar (401) -> autorizar (403) valem para o router inteiro.
export const relatoriosRoutes = Router();

relatoriosRoutes.use(autenticar, autorizar("ADMIN"));

relatoriosRoutes.get("/no-shows", relatoriosController.noShows);
relatoriosRoutes.get("/inadimplentes", relatoriosController.inadimplentes); // RF05
// Resumo da última semana completa: números do banco + texto da IA (ou de template).
relatoriosRoutes.get("/resumo-semanal", relatoriosController.resumoSemanal);
