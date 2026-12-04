// Erro "esperado" da aplicação: algo que sabemos tratar e que vira
// uma resposta HTTP específica (ex.: 404 quadra não encontrada, 409 nome repetido).
// Qualquer erro que NÃO seja AppError é tratado como inesperado (500).
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "AppError";
  }
}
