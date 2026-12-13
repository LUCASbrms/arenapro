import { diaDaSemanaIso } from "../src/lib/fuso";
import {
  capacidadeDaModalidade,
  chamadaLiberada,
  inicioDaAula,
  podeAlterarConfirmacao,
  proximasAulas,
} from "../src/modules/turmas/regras";

// Regras puras das turmas: recebem o "agora", então os limites exatos são testados sem
// relógio falso e sem banco. Datas fictícias em 2030 (12/03/2030 é uma terça-feira).

const ms = (iso: string) => new Date(iso);
const AULA = ms("2030-03-12T19:00:00-03:00"); // terça, 19h em Brasília
const TERCA_19H = { diaSemana: 2, hora: 19, vigenteDesde: ms("2030-01-01T00:00:00-03:00") };

describe("capacidadeDaModalidade", () => {
  it("8 alunos nas modalidades adultas e 6 no beach tennis kids", () => {
    expect(capacidadeDaModalidade("BEACH_TENNIS")).toBe(8);
    expect(capacidadeDaModalidade("VOLEI")).toBe(8);
    expect(capacidadeDaModalidade("FUTEVOLEI")).toBe(8);
    expect(capacidadeDaModalidade("FUNCIONAL")).toBe(8);
    expect(capacidadeDaModalidade("BEACH_TENNIS_KIDS")).toBe(6);
  });
});

describe("podeAlterarConfirmacao (até 2h antes do início)", () => {
  it("exatamente 2h antes ainda pode", () => {
    expect(podeAlterarConfirmacao(AULA, ms("2030-03-12T17:00:00.000-03:00"))).toBe(true);
  });

  it("1 ms depois das 2h antes já não pode", () => {
    expect(podeAlterarConfirmacao(AULA, ms("2030-03-12T17:00:00.001-03:00"))).toBe(false);
  });

  it("com folga pode; no início e depois não", () => {
    expect(podeAlterarConfirmacao(AULA, ms("2030-03-11T19:00:00-03:00"))).toBe(true);
    expect(podeAlterarConfirmacao(AULA, AULA)).toBe(false);
    expect(podeAlterarConfirmacao(AULA, ms("2030-03-12T21:00:00-03:00"))).toBe(false);
  });
});

describe("chamadaLiberada (a partir do início da aula)", () => {
  it("1 ms antes do início ainda não", () => {
    expect(chamadaLiberada(AULA, ms("2030-03-12T18:59:59.999-03:00"))).toBe(false);
  });

  it("exatamente no início já pode, e continua podendo depois (correção)", () => {
    expect(chamadaLiberada(AULA, AULA)).toBe(true);
    expect(chamadaLiberada(AULA, ms("2030-03-20T10:00:00-03:00"))).toBe(true);
  });
});

describe("diaDaSemanaIso", () => {
  it("segue o ISO 8601: 1 = segunda ... 7 = domingo", () => {
    expect(diaDaSemanaIso("2030-03-11")).toBe(1);
    expect(diaDaSemanaIso("2030-03-12")).toBe(2);
    expect(diaDaSemanaIso("2030-03-17")).toBe(7);
  });
});

describe("inicioDaAula", () => {
  it("no dia da semana da turma: a hora da turma no relógio de Brasília (resposta em UTC)", () => {
    expect(inicioDaAula(TERCA_19H, "2030-03-12")?.toISOString()).toBe("2030-03-12T22:00:00.000Z");
  });

  it("em outro dia da semana não há aula", () => {
    expect(inicioDaAula(TERCA_19H, "2030-03-13")).toBeNull();
  });

  it("antes de a turma existir não há aula; começando exatamente no vigenteDesde, há", () => {
    expect(inicioDaAula({ ...TERCA_19H, vigenteDesde: ms("2030-03-12T19:00:00.001-03:00") }, "2030-03-12")).toBeNull();
    expect(inicioDaAula({ ...TERCA_19H, vigenteDesde: AULA }, "2030-03-12")).toEqual(AULA);
  });
});

describe("proximasAulas", () => {
  it("1 ms antes da aula de hoje, ela é a primeira; depois, de 7 em 7 dias", () => {
    const aulas = proximasAulas(TERCA_19H, ms("2030-03-12T18:59:59.999-03:00"), 3);
    expect(aulas.map((a) => a.data)).toEqual(["2030-03-12", "2030-03-19", "2030-03-26"]);
    expect(aulas[0].fim.toISOString()).toBe("2030-03-12T23:00:00.000Z"); // 1 hora
  });

  it("no instante em que a aula começa, ela já não é 'próxima'", () => {
    const aulas = proximasAulas(TERCA_19H, AULA, 1);
    expect(aulas.map((a) => a.data)).toEqual(["2030-03-19"]);
  });

  it("atravessa a virada do ano", () => {
    // 30/12/2030 é segunda; a próxima quinta é 02/01/2031.
    const quinta = { diaSemana: 4, hora: 7, vigenteDesde: ms("2030-01-01T00:00:00-03:00") };
    expect(proximasAulas(quinta, ms("2030-12-30T12:00:00-03:00"), 1)[0].data).toBe("2031-01-02");
  });

  it("turma criada no meio da semana: começa na primeira ocorrência depois da criação", () => {
    const criadaQuarta = { ...TERCA_19H, vigenteDesde: ms("2030-03-13T10:00:00-03:00") };
    expect(proximasAulas(criadaQuarta, ms("2030-03-11T10:00:00-03:00"), 1)[0].data).toBe("2030-03-19");
  });
});
