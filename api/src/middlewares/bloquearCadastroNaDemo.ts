import type { RequestHandler } from "express";
import { AppError } from "../errors/AppError";

// Trava de privacidade da demonstração pública (MODO_DEMO=true).
// Na demo, a conta do dono (ADMIN) é aberta a qualquer visitante, e o dono vê o nome e o e-mail
// dos clientes. Por isso ninguém pode se cadastrar: nenhum dado real entra no banco da demo.
// A trava fica na API porque esconder o link no front não impede ninguém de chamar a rota direto.

// Desligado por padrão. A variável é lida a cada requisição (o teste muda o process.env).
export function modoDemoLigado(valor = process.env.MODO_DEMO) {
  return valor?.trim().toLowerCase() === "true";
}

// Roda antes do controller: os dados enviados nem chegam a ser validados ou consultados no banco.
export const bloquearCadastroNaDemo: RequestHandler = (_req, _res, next) => {
  if (modoDemoLigado()) {
    throw new AppError(
      403,
      "CADASTRO_DESATIVADO_NA_DEMO",
      "O cadastro está desativado nesta demonstração, para nenhum dado real ser gravado. Entre com uma das contas de exemplo.",
    );
  }
  next();
};
