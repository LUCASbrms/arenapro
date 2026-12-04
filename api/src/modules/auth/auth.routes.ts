import { Router } from "express";
import * as authController from "./auth.controller";
import { autenticar } from "../../middlewares/autenticar";

// Prefixo "/auth" definido no app.ts.
export const authRoutes = Router();

authRoutes.post("/cadastro", authController.cadastrar); // pública
authRoutes.post("/login", authController.login); // pública
authRoutes.get("/me", autenticar, authController.me); // exige token
