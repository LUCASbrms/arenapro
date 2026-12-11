// Helper para jobs periódicos simples (sem biblioteca): um setInterval com as
// proteções que todo job da API precisa.
// - Não empilha execuções: se a anterior ainda está rodando (banco lento), pula esta.
// - Um erro passageiro (ex.: banco reiniciando) é logado e o job segue: não derruba a API.
// - Roda uma vez ao subir, sem esperar o primeiro intervalo.
// - timer.unref(): o timer sozinho não impede o processo de encerrar.
//
// A tarefa devolve quantas linhas mudou; o log só aparece quando mudou alguma.
// Os jobs são iniciados só no server.ts: os testes importam o app.ts e não sobem nenhum.
export function iniciarJobPeriodico(nome: string, tarefa: () => Promise<number>, intervaloMs: number) {
  let rodando = false;

  async function executar() {
    if (rodando) return;
    rodando = true;
    try {
      const alteradas = await tarefa();
      if (alteradas > 0) console.log(`[job ${nome}] ${alteradas} registro(s) atualizado(s)`);
    } catch (erro) {
      console.error(`[job ${nome}] falha:`, erro);
    } finally {
      rodando = false;
    }
  }

  void executar();
  const timer = setInterval(executar, intervaloMs);
  timer.unref();

  return () => clearInterval(timer); // função para parar o job
}
