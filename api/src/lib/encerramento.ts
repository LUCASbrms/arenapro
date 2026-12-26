// Encerramento limpo do processo. No deploy (e quando a API "dorme"), o Render envia SIGTERM e
// espera alguns segundos antes de matar o processo. Dentro do container o Node é o processo 1 e,
// sem um tratador, o SIGTERM é ignorado: requisições em andamento seriam cortadas no meio.
//
// Ordem: 1) para os jobs; 2) para de aceitar conexões e espera as requisições em andamento;
// 3) fecha a conexão com o banco; 4) sai com código 0. Se algo travar, sai com 1 depois do prazo.
// Tudo chega por parâmetro para o teste conferir a ordem sem encerrar o Jest.

type Partes = {
  servidor: { close: (aoFechar: (erro?: Error) => void) => unknown };
  pararJobs: (() => void)[];
  desconectarBanco: () => Promise<unknown>;
  sair: (codigo: number) => void;
  prazoEmMs?: number;
};

export function criarEncerramento({ servidor, pararJobs, desconectarBanco, sair, prazoEmMs = 10_000 }: Partes) {
  let encerrando = false;

  return async function encerrar(sinal: string) {
    if (encerrando) return; // um segundo sinal não recomeça o processo
    encerrando = true;
    console.log(`${sinal} recebido: encerrando a API`);

    const prazo = setTimeout(() => sair(1), prazoEmMs);
    prazo.unref();
    try {
      for (const parar of pararJobs) parar();
      await new Promise<void>((resolve, reject) => servidor.close((erro) => (erro ? reject(erro) : resolve())));
      await desconectarBanco();
      sair(0);
    } catch (erro) {
      console.error("Falha ao encerrar:", erro);
      sair(1);
    } finally {
      clearTimeout(prazo);
    }
  };
}
