import { Router } from "express";
import * as planosController from "./planos.controller";

// Rotas do catálogo de planos (prefixo "/planos" no app.ts).
// Pública, como GET /quadras: quem ainda não tem conta pode ver os preços.
export const planosRoutes = Router();

planosRoutes.get("/", planosController.listar);
