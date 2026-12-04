import { Router } from "express";
import * as quadrasController from "./quadras.controller";

// Routes: só mapeia método + URL para a função do controller.
// Os caminhos são relativos: o prefixo "/quadras" é definido no app.ts.
export const quadrasRoutes = Router();

quadrasRoutes.get("/", quadrasController.listar);
quadrasRoutes.get("/:id", quadrasController.buscarPorId);
quadrasRoutes.post("/", quadrasController.criar);
quadrasRoutes.patch("/:id", quadrasController.editar);
quadrasRoutes.delete("/:id", quadrasController.desativar);
