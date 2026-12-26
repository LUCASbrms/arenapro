// Conferência feita pelo vite.config.ts antes do build na Vercel.
// O Vite grava o valor de VITE_API_URL dentro do JavaScript gerado. Sem ela, o build passaria e o
// site publicado tentaria falar com http://localhost:3333. Melhor o deploy falhar com uma
// mensagem clara do que publicar um site quebrado.
// Só vale na Vercel (ela define VERCEL=1): no computador e no CI o build continua livre.

export function verificarAmbienteDeBuild(ambiente: Record<string, string | undefined>) {
  if (ambiente.VERCEL !== "1") return;
  const url = ambiente.VITE_API_URL?.trim() ?? "";
  // https obrigatório: uma página https não consegue chamar uma API http (o navegador bloqueia).
  if (!url.startsWith("https://")) {
    throw new Error(
      "VITE_API_URL ausente ou inválida. Em Settings > Environment Variables, na Vercel, use a URL https da API (ex.: https://api-ficticia.onrender.com) e refaça o deploy.",
    );
  }
}
