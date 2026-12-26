import { Router } from "express";
import * as authController from "./auth.controller";
import { autenticar } from "../../middlewares/autenticar";
import { bloquearCadastroNaDemo } from "../../middlewares/bloquearCadastroNaDemo";

// Prefixo "/auth" definido no app.ts.
export const authRoutes = Router();

authRoutes.post("/cadastro", bloquearCadastroNaDemo, authController.cadastrar); // pública; 403 com MODO_DEMO=true
authRoutes.post("/login", authController.login); // pública
authRoutes.get("/me", autenticar, authController.me); // exige token
