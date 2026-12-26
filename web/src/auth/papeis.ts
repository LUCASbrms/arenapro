import type { Papel } from "../api/tipos";

// O que cada papel vê no front: a tela inicial e os links do menu.
//
// IMPORTANTE: isto é só experiência de uso. Esconder um botão ou uma tela NÃO protege nada:
// qualquer um pode chamar a API direto (curl, Postman). Quem garante a permissão é a API,
// com autenticar + autorizar em cada rota (ex.: GET /turmas/minhas só aceita PROFESSOR,
// e o PATCH da chamada ainda confere se o professor é o da turma).

export type LinkDoMenu = { para: string; texto: string };

// No máximo 4 itens por papel: é o que cabe bem na barra de baixo do celular. Por isso os
// relatórios do ADMIN ficam dentro do Painel.
export const LINKS_DO_PAPEL: Record<Papel, LinkDoMenu[]> = {
  ALUNO: [
    { para: "/agenda", texto: "Agenda" },
    { para: "/minhas-reservas", texto: "Reservas" },
    { para: "/aulas", texto: "Aulas" },
    { para: "/plano", texto: "Plano" },
  ],
  PROFESSOR: [{ para: "/minhas-turmas", texto: "Minhas turmas" }],
  ADMIN: [
    { para: "/painel", texto: "Painel" },
    { para: "/agenda-do-dia", texto: "Agenda" },
    { para: "/quadras", texto: "Quadras" },
    { para: "/turmas", texto: "Turmas" },
  ],
};

// Para onde vai quem abre "/" ou tenta uma tela que não é do seu papel.
export const INICIO_DO_PAPEL: Record<Papel, string> = {
  ALUNO: "/agenda",
  PROFESSOR: "/minhas-turmas",
  ADMIN: "/painel",
};
