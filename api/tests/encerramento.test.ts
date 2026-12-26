import { criarEncerramento } from "../src/lib/encerramento";

// Encerramento limpo com partes falsas: confere a ordem sem encerrar o processo do Jest.
// O caminho real (docker stop -> SIGTERM -> código 0) é testado no job "imagem" do CI.

function montar(dados: { fechar?: (aoFechar: (erro?: Error) => void) => void; prazoEmMs?: number } = {}) {
  const passos: string[] = [];
  const encerrar = criarEncerramento({
    servidor: {
      close: (aoFechar) => {
        passos.push("servidor");
        (dados.fechar ?? ((pronto) => pronto()))(aoFechar);
      },
    },
    pararJobs: [() => passos.push("job 1"), () => passos.push("job 2")],
    desconectarBanco: async () => passos.push("banco"),
    sair: (codigo) => passos.push(`sair ${codigo}`),
    prazoEmMs: dados.prazoEmMs,
  });
  return { encerrar, passos };
}

beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("para os jobs, fecha o servidor, desconecta o banco e sai com 0", async () => {
  const { encerrar, passos } = montar();
  await encerrar("SIGTERM");
  expect(passos).toEqual(["job 1", "job 2", "servidor", "banco", "sair 0"]);
});

it("um segundo sinal é ignorado", async () => {
  const { encerrar, passos } = montar();
  await Promise.all([encerrar("SIGTERM"), encerrar("SIGINT")]);
  expect(passos.filter((p) => p === "servidor")).toHaveLength(1);
});

it("só fecha o banco depois que as requisições em andamento terminam", async () => {
  let terminarRequisicoes!: () => void;
  const { encerrar, passos } = montar({ fechar: (pronto) => (terminarRequisicoes = () => pronto()) });

  const fim = encerrar("SIGTERM");
  await new Promise((r) => setTimeout(r, 20));
  expect(passos).not.toContain("banco");

  terminarRequisicoes();
  await fim;
  expect(passos.slice(-2)).toEqual(["banco", "sair 0"]);
});

it("erro ao fechar o servidor: sai com 1", async () => {
  const { encerrar, passos } = montar({ fechar: (pronto) => pronto(new Error("falha fictícia")) });
  await encerrar("SIGTERM");
  expect(passos.at(-1)).toBe("sair 1");
});

it("requisição que nunca termina: sai com 1 depois do prazo", async () => {
  const { encerrar, passos } = montar({ fechar: () => {}, prazoEmMs: 20 });
  void encerrar("SIGTERM");
  await new Promise((r) => setTimeout(r, 60));
  expect(passos.at(-1)).toBe("sair 1");
});
