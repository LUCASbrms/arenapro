import { expirarReservasVencidas } from "../modules/reservas/reservas.service";

// Job periódico: marca como EXPIRADA as reservas PENDENTE cujo prazo de pagamento passou.
//
// Ele é a "faxina", não a garantia: a API já trata uma PENDENTE vencida como expirada
// na hora (pagar recusa, criar reserva libera o horário, a agenda não mostra).
// Se o job atrasar ou cair, nada fica errado; só o status no banco demora a ser atualizado.
//
// É só um setInterval (sem biblioteca): o trabalho é um único UPDATE idempotente,
// então rodar em duas instâncias da API ao mesmo tempo também não causa problema.
// Iniciado só no server.ts: os testes importam o app.ts e não sobem o job.
export function iniciarJobDeExpiracao(intervaloMs = 60_000) {
  let rodando = false;

  async function executar() {
    if (rodando) return; // não empilha execuções se o banco estiver lento
    rodando = true;
    try {
      const expiradas = await expirarReservasVencidas();
      if (expiradas > 0) console.log(`[job] ${expiradas} reserva(s) marcada(s) como EXPIRADA`);
    } catch (erro) {
      // Loga e segue: um erro passageiro (ex.: banco reiniciando) não derruba a API.
      console.error("[job] falha ao expirar reservas:", erro);
    } finally {
      rodando = false;
    }
  }

  void executar(); // roda uma vez ao subir, sem esperar o primeiro intervalo
  const timer = setInterval(executar, intervaloMs);
  timer.unref(); // o timer sozinho não impede o processo de encerrar

  return () => clearInterval(timer); // função para parar o job
}
