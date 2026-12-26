import { Router } from "express";
import * as quadrasController from "./quadras.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Routes: só mapeia método + URL para a função do controller.
// Os caminhos são relativos: o prefixo "/quadras" é definido no app.ts.
export const quadrasRoutes = Router();

// Os middlewares rodam na ordem: autenticar (401) -> autorizar (403) -> controller.
// O Express aceita uma lista de handlers, por isso dá para reaproveitar o par.
const somenteAdmin = [autenticar, autorizar("ADMIN")];

// Públicas
quadrasRoutes.get("/", quadrasController.listar);
quadrasRoutes.get("/:id", quadrasController.buscarPorId);

// Só ADMIN
quadrasRoutes.post("/", somenteAdmin, quadrasController.criar);
quadrasRoutes.patch("/:id", somenteAdmin, quadrasController.editar);
quadrasRoutes.delete("/:id", somenteAdmin, quadrasController.desativar);
// Desfaz o DELETE. Rota própria (e não "ativa" no PATCH de edição): cada ação tem um caminho só.
quadrasRoutes.patch("/:id/reativar", somenteAdmin, quadrasController.reativar);
