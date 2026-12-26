import { NavLink, Outlet } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { LINKS_DO_PAPEL, type LinkDoMenu } from "../auth/papeis";

// Moldura das telas logadas. Mobile first (RNF02): no celular a navegação fica embaixo,
// perto do polegar; a partir de telas médias (md) ela sobe para o cabeçalho.
// Os links dependem do papel (aluno, professor ou admin). O menu só ESCONDE botões: quem garante
// a permissão é a API (ver auth/papeis.ts).
// O ADMIN ganha uma área mais larga: o dono costuma usar o painel no notebook.

export function Layout() {
  const { usuario, sair } = useAuth();
  const links = usuario ? LINKS_DO_PAPEL[usuario.papel] : [];
  const largura = usuario?.papel === "ADMIN" ? "max-w-6xl" : "max-w-3xl";

  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-10 border-b border-areia-200 bg-areia-50/95 backdrop-blur">
        <div className={`mx-auto flex ${largura} items-center justify-between gap-4 px-4 py-3`}>
          <span className="text-lg font-bold text-mar-700">ArenaPro</span>
          <Navegacao links={links} className="hidden md:flex" />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-stone-600 sm:inline">{usuario?.nome}</span>
            <button type="button" onClick={sair} className="min-h-11 font-semibold text-mar-700 hover:underline">
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className={`mx-auto ${largura} px-4 py-6`}>
        <Outlet />
      </main>

      <Navegacao links={links} className="fixed inset-x-0 bottom-0 flex border-t border-areia-200 bg-white md:hidden" />
    </div>
  );
}

function Navegacao({ links, className }: { links: LinkDoMenu[]; className: string }) {
  return (
    <nav aria-label="Principal" className={className}>
      {links.map((link) => (
        <NavLink
          key={link.para}
          to={link.para}
          className={({ isActive }) =>
            `flex min-h-14 flex-1 items-center justify-center px-3 text-center text-sm font-medium md:min-h-11 md:flex-none md:rounded-xl ${
              isActive ? "text-mar-700 md:bg-mar-50" : "text-stone-600 hover:text-mar-700"
            }`
          }
        >
          {link.texto}
        </NavLink>
      ))}
    </nav>
  );
}
