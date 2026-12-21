import cors from "cors";

// CORS: o navegador só deixa um site (ex.: o front em http://localhost:5173) ler as respostas
// de outra origem (a API em http://localhost:3333) se a API disser que aquela origem é permitida.
// Liberamos SÓ a origem configurada em CORS_ORIGIN, nunca "*".
// Sem CORS_ORIGIN, nenhuma origem de navegador é liberada (clientes fora do navegador, como
// curl, Supertest ou o app mobile, não passam pelo CORS e continuam funcionando).

// Regra pura: a origem da requisição é exatamente a configurada?
// "*" na configuração é ignorado de propósito, para ninguém liberar tudo sem querer.
export function origemPermitida(origem: string | undefined, configurada: string | undefined): boolean {
  const esperada = configurada?.trim();
  if (!origem || !esperada || esperada === "*") return false;
  return origem === esperada;
}

// A variável é lida a cada requisição (e não só quando o app sobe), o que permite testar
// com origens diferentes sem reimportar o app.
export const corsMiddleware = cors({
  origin: (origem, responder) => responder(null, origemPermitida(origem, process.env.CORS_ORIGIN)),
  methods: ["GET", "POST", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
  // O navegador guarda a resposta do preflight (OPTIONS) por 10 min.
  maxAge: 600,
});
