import { Link } from "react-router";

// Qualquer endereço que não existe no app cai aqui.
export function NaoEncontrada() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Página não encontrada</h1>
      <Link to="/agenda" className="font-semibold text-mar-700 hover:underline">
        Voltar para a agenda
      </Link>
    </main>
  );
}
