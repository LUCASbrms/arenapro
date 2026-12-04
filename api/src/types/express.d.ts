import type { UsuarioToken } from "../lib/jwt";

// "Declaration merging": acrescenta o campo usuario ao tipo Request do Express.
// O middleware autenticar preenche req.usuario; sem este arquivo o TypeScript
// reclamaria que a propriedade não existe.
declare global {
  namespace Express {
    interface Request {
      usuario?: UsuarioToken;
    }
  }
}

export {};
