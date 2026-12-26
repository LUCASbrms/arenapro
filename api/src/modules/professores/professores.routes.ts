import { Router } from "express";
import * as professoresController from "./professores.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Rotas dos professores (prefixo "/professores" no app.ts). Todas só para ADMIN:
// autenticar (401) -> autorizar (403) valem para o router inteiro.
export const professoresRoutes = Router();

professoresRoutes.use(autenticar, autorizar("ADMIN"));

professoresRoutes.get("/", professoresController.listar);
