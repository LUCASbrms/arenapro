import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { API, erroDaApi, servidor } from "../testes/servidor";
import { lerToken, salvarToken } from "../auth/armazenamento";
import { ErroApi, MENSAGEM_SESSAO_EXPIRADA, definirAoExpirarSessao, requisicao } from "./cliente";

afterEach(() => definirAoExpirarSessao(null));

// Pega o erro lançado para conferir os campos.
async function erroDe(promessa: Promise<unknown>) {
  try {
    await promessa;
  } catch (erro) {
    return erro as ErroApi;
  }
  throw new Error("era para ter dado erro");
}

describe("cliente HTTP", () => {
  it("envia o token no header Authorization e devolve o JSON", async () => {
    salvarToken("token-ficticio");
    let header: string | null = null;
    servidor.use(
      http.get(`${API}/eco`, ({ request }) => {
        header = request.headers.get("Authorization");
        return HttpResponse.json({ ok: true });
      }),
    );

    await expect(requisicao("/eco")).resolves.toEqual({ ok: true });
    expect(header).toBe("Bearer token-ficticio");
  });

  it("transforma { erro: { codigo, mensagem } } em ErroApi com a mensagem da API", async () => {
    servidor.use(http.post(`${API}/eco`, () => erroDaApi(422, "HORARIO_NO_PASSADO", "Não dá para reservar no passado")));

    const erro = await erroDe(requisicao("/eco", { metodo: "POST", corpo: {} }));

    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro.status).toBe(422);
    expect(erro.codigo).toBe("HORARIO_NO_PASSADO");
    expect(erro.mensagem).toBe("Não dá para reservar no passado");
  });

  it("401 numa rota autenticada: apaga o token e avisa que a sessão expirou", async () => {
    salvarToken("token-vencido");
    const aoExpirar = vi.fn();
    definirAoExpirarSessao(aoExpirar);
    servidor.use(http.get(`${API}/eco`, () => erroDaApi(401, "NAO_AUTENTICADO", "Token inválido ou expirado")));

    const erro = await erroDe(requisicao("/eco"));

    expect(erro.codigo).toBe("SESSAO_EXPIRADA");
    expect(erro.mensagem).toBe(MENSAGEM_SESSAO_EXPIRADA);
    expect(lerToken()).toBeNull();
    expect(aoExpirar).toHaveBeenCalledOnce();
  });

  it("401 numa rota pública (login): mostra a mensagem da API, sem 'sessão expirada' e sem mandar token", async () => {
    salvarToken("token-de-outra-sessao");
    const aoExpirar = vi.fn();
    definirAoExpirarSessao(aoExpirar);
    let header: string | null = "não lido";
    servidor.use(
      http.post(`${API}/auth/login`, ({ request }) => {
        header = request.headers.get("Authorization");
        return erroDaApi(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos");
      }),
    );

    const erro = await erroDe(requisicao("/auth/login", { metodo: "POST", corpo: {}, autenticada: false }));

    expect(erro.mensagem).toBe("E-mail ou senha inválidos");
    expect(header).toBeNull();
    expect(aoExpirar).not.toHaveBeenCalled();
    expect(lerToken()).toBe("token-de-outra-sessao");
  });

  it("sem conexão: mensagem amigável com status 0", async () => {
    servidor.use(http.get(`${API}/eco`, () => HttpResponse.error()));

    const erro = await erroDe(requisicao("/eco"));

    expect(erro.status).toBe(0);
    expect(erro.mensagem).toMatch(/Não foi possível falar com o servidor/);
  });

  it("erro sem o formato da API (ex.: HTML de um proxy): mensagem genérica com o status", async () => {
    servidor.use(http.get(`${API}/eco`, () => new HttpResponse("<h1>Bad Gateway</h1>", { status: 502 })));

    const erro = await erroDe(requisicao("/eco"));

    expect(erro.mensagem).toMatch(/erro 502/);
  });
});
