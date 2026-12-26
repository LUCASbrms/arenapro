import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { buscarResumoSemanal } from "../api/relatorios";
import type { ResumoSemanal, StatusReserva } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarDia, formatarReais } from "../lib/fuso";
import { NOMES_STATUS_RESERVA } from "../lib/rotulos";

// Resumo da última semana completa (GET /relatorios/resumo-semanal).
// Os números dos cards são a fonte de verdade (calculados pela API no banco); o texto só os
// comenta. O selo diz quem escreveu o texto: a IA ou o modelo automático (geradoPorIa).
//
// Sem gráfico de propósito: é uma semana só, sem série para comparar. Um número grande por
// card responde mais rápido do que uma barra sozinha.

const TRINTA_MINUTOS = 30 * 60 * 1000;
const formatoNumero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function ResumoDaSemana() {
  const resumo = useQuery({
    queryKey: ["relatorios", "resumo"],
    queryFn: buscarResumoSemanal,
    // Esta rota pode chamar a IA (paga e lenta). Por isso, ao contrário das outras telas, não
    // busca de novo a cada volta para a aba: vale por 30 min ou até clicar em "Atualizar".
    // (A API também guarda o texto da IA enquanto os números forem os mesmos.)
    staleTime: TRINTA_MINUTOS,
    gcTime: TRINTA_MINUTOS,
    refetchOnWindowFocus: false,
  });

  return (
    <section aria-labelledby="titulo-resumo" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="titulo-resumo" className="text-lg font-semibold">
            Resumo da semana
          </h2>
          {resumo.data && (
            <p className="text-sm text-stone-600">
              {formatarDia(resumo.data.numeros.periodo.inicio)} a {formatarDia(resumo.data.numeros.periodo.fim)}
            </p>
          )}
        </div>
        {!resumo.isPending && (
          <Botao variante="secundario" onClick={() => resumo.refetch()} disabled={resumo.isFetching}>
            {resumo.isFetching ? "Atualizando…" : "Atualizar"}
          </Botao>
        )}
      </div>

      {resumo.isPending && <p className="text-stone-600">Preparando o resumo… pode levar alguns segundos.</p>}
      {resumo.error && <Aviso tipo="erro">{mensagemDoErro(resumo.error)}</Aviso>}
      {resumo.data && <Conteudo resumo={resumo.data} />}
    </section>
  );
}

function Conteudo({ resumo: { numeros, texto, geradoPorIa } }: { resumo: ResumoSemanal }) {
  const { reservas, ocupacao, noShows, receita, inadimplentes } = numeros;
  const status = Object.keys(NOMES_STATUS_RESERVA) as StatusReserva[];

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <CartaoNumero
          className="col-span-2 lg:col-span-1"
          rotulo="Receita líquida"
          valor={formatarReais(receita.liquida)}
          detalhe={`Reservas ${formatarReais(receita.reservas)} · Mensalidades ${formatarReais(receita.mensalidades)} · Reembolsos ${formatarReais(receita.reembolsos)}`}
        />
        <CartaoNumero rotulo="Reservas" valor={String(reservas.total)} detalhe="com jogo na semana" />
        <CartaoNumero
          rotulo="Ocupação"
          valor={`${formatoNumero.format(ocupacao.percentual)}%`}
          detalhe={`${formatoNumero.format(ocupacao.horasOcupadas)}h de ${formatoNumero.format(ocupacao.horasDisponiveis)}h, com as aulas`}
        />
        <CartaoNumero rotulo="No-shows" valor={String(noShows)} detalhe="não compareceram" />
        <CartaoNumero
          rotulo="Inadimplentes hoje"
          valor={String(inadimplentes.quantidade)}
          detalhe={`${formatarReais(inadimplentes.valorEmAberto)} em aberto`}
        />
      </dl>

      <div className="grid items-start gap-3 lg:grid-cols-3">
        <article aria-label="Texto do resumo" className="flex flex-col gap-3 rounded-2xl border border-areia-200 bg-white p-4 lg:col-span-2">
          <span
            className={`self-start rounded-full px-3 py-1 text-xs font-medium ${
              geradoPorIa ? "bg-mar-100 text-mar-800" : "bg-stone-100 text-stone-700"
            }`}
          >
            {geradoPorIa ? "Escrito pela IA" : "Texto automático"}
          </span>
          <p className="whitespace-pre-line leading-relaxed">{texto}</p>
          <p className="text-xs text-stone-600">Os números dos cards vêm do banco de dados. Se o texto disser outra coisa, valem os cards.</p>
        </article>

        <div className="rounded-2xl border border-areia-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-medium text-stone-700">Reservas por situação</h3>
          <dl className="flex flex-col gap-1 text-sm">
            {status.map((s) => (
              <div key={s} className="flex justify-between gap-3">
                <dt className="text-stone-600">{NOMES_STATUS_RESERVA[s]}</dt>
                <dd className="font-semibold tabular-nums">{reservas.porStatus[s]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </>
  );
}

function CartaoNumero({ rotulo, valor, detalhe, className = "" }: { rotulo: string; valor: string; detalhe: string; className?: string }) {
  return (
    <div className={`flex flex-col gap-1 rounded-2xl border border-areia-200 bg-white p-4 ${className}`}>
      <dt className="text-sm text-stone-600">{rotulo}</dt>
      <dd className="text-2xl font-semibold">{valor}</dd>
      <dd className="text-xs text-stone-600">{detalhe}</dd>
    </div>
  );
}
