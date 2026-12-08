import { Router } from "express";
import * as reservasController from "./reservas.controller";
import { autenticar } from "../../middlewares/autenticar";

// Rotas das reservas (prefixo "/reservas" no app.ts). Todas exigem login.
export const reservasRoutes = Router();

// router.use: o autenticar vale para todas as rotas abaixo deste router.
reservasRoutes.use(autenticar);

reservasRoutes.post("/", reservasController.criar);
reservasRoutes.get("/", reservasController.listarPorQuadraEDia); // ?quadraId=1&dia=AAAA-MM-DD
// "/minhas" é um caminho fixo; se existisse uma rota "/:id", ela teria de vir depois desta.
reservasRoutes.get("/minhas", reservasController.listarMinhas);
// Cancelar é uma ação sobre a reserva (o registro continua no banco), por isso PATCH e não DELETE.
reservasRoutes.patch("/:id/cancelar", reservasController.cancelar);
