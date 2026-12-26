import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarInadimplentes, listarNoShows } from "../api/relatorios";
import { Aviso } from "../componentes/Aviso";
import { formatarData, formatarReais } from "../lib/fuso";

// Relatórios do dono: quem está devendo (GET /relatorios/inadimplentes) e quem reservou e não
// apareceu (GET /relatorios/no-shows). A ordem já vem da API: atraso mais antigo primeiro e
// mais no-shows primeiro. O e-mail aparece porque é por ele que o dono entra em contato.

export function InadimplentesDoPainel() {
  const inadimplentes = useQuery({ queryKey: ["relatorios", "inadimplentes"], queryFn: listarInadimplentes });

  return (
    <Relatorio titulo="Inadimplentes" explicacao="Mensalidade sem pagamento mais de 5 dias depois do início do mês.">
      {inadimplentes.isPending && <p className="text-stone-600">Carregando inadimplentes…</p>}
      {inadimplentes.error && <Aviso tipo="erro">{mensagemDoErro(inadimplentes.error)}</Aviso>}
      {inadimplentes.data?.length === 0 && <p className="text-stone-600">Ninguém devendo.</p>}
      <Lista>
        {inadimplentes.data?.map((i) => (
          <Linha
            key={i.assinaturaId}
            cliente={i.cliente}
            detalhe={`${i.plano.nome} · vencido desde ${formatarData(i.vencidoDesde)}`}
            destaque={formatarReais(i.valorEmAberto)}
            apoio={i.mesesEmAberto === 1 ? "1 mês" : `${i.mesesEmAberto} meses`}
          />
        ))}
      </Lista>
    </Relatorio>
  );
}

export function NoShowsDoPainel() {
  const noShows = useQuery({ queryKey: ["relatorios", "no-shows"], queryFn: listarNoShows });

  return (
    <Relatorio titulo="Clientes com no-show" explicacao="Desde o início, não só na última semana.">
      {noShows.isPending && <p className="text-stone-600">Carregando no-shows…</p>}
      {noShows.error && <Aviso tipo="erro">{mensagemDoErro(noShows.error)}</Aviso>}
      {noShows.data?.length === 0 && <p className="text-stone-600">Nenhum no-show registrado.</p>}
      <Lista>
        {noShows.data?.map((n) => (
          <Linha
            key={n.cliente.id}
            cliente={n.cliente}
            detalhe={`Último: ${formatarData(n.ultimoNoShow)}`}
            destaque={String(n.quantidade)}
            apoio={n.quantidade === 1 ? "no-show" : "no-shows"}
          />
        ))}
      </Lista>
    </Relatorio>
  );
}

function Relatorio({ titulo, explicacao, children }: { titulo: string; explicacao: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">{titulo}</h2>
        <p className="text-sm text-stone-600">{explicacao}</p>
      </div>
      {children}
    </section>
  );
}

function Lista({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col gap-2">{children}</ul>;
}

type PropsLinha = { cliente: { nome: string; email: string }; detalhe: string; destaque: string; apoio: string };

function Linha({ cliente, detalhe, destaque, apoio }: PropsLinha) {
  return (
    <li className="flex items-start justify-between gap-3 rounded-2xl border border-areia-200 bg-white p-4">
      <div className="min-w-0">
        <p className="font-semibold">{cliente.nome}</p>
        <p className="break-words text-sm text-stone-600">{cliente.email}</p>
        <p className="text-sm text-stone-600">{detalhe}</p>
      </div>
      <p className="shrink-0 text-right">
        <span className="block font-semibold">{destaque}</span>
        <span className="text-xs text-stone-600">{apoio}</span>
      </p>
    </li>
  );
}
