import { Router } from "express";
import * as reservasController from "./reservas.controller";
import { autenticar } from "../../middlewares/autenticar";
import { autorizar } from "../../middlewares/autorizar";

// Rotas das reservas (prefixo "/reservas" no app.ts). Todas exigem login.
export const reservasRoutes = Router();

// router.use: o autenticar vale para todas as rotas abaixo deste router.
reservasRoutes.use(autenticar);

reservasRoutes.post("/", reservasController.criar);
reservasRoutes.get("/", reservasController.listarPorQuadraEDia); // ?quadraId=1&dia=AAAA-MM-DD
// "/minhas" é um caminho fixo; se existisse uma rota "/:id", ela teria de vir depois desta.
reservasRoutes.get("/minhas", reservasController.listarMinhas);
// Agenda do dono: todas as quadras do dia, com o nome do cliente. É uma rota separada (e não
// um campo a mais na de cima) para o dado pessoal nunca passar pela rota que os alunos usam.
reservasRoutes.get("/agenda", autorizar("ADMIN"), reservasController.agendaDoDia); // ?dia=AAAA-MM-DD
// Cancelar é uma ação sobre a reserva (o registro continua no banco), por isso PATCH e não DELETE.
reservasRoutes.patch("/:id/cancelar", reservasController.cancelar);
// No-show: só ADMIN. O autenticar já rodou pelo router.use; aqui entra só o autorizar.
reservasRoutes.patch("/:id/no-show", autorizar("ADMIN"), reservasController.marcarNoShow);
