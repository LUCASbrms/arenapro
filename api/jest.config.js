// Configuração do Jest.
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
  // @swc/jest compila o TypeScript dos testes (rápido e independente da versão do tsc)
  transform: {
    "^.+\\.ts$": ["@swc/jest", { jsc: { parser: { syntax: "typescript" }, target: "es2022" } }],
  },
  // O Prisma Client gerado importa arquivos com ".js" que na verdade são ".ts";
  // isto remove a extensão para o Jest encontrar o arquivo certo.
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  setupFilesAfterEnv: ["<rootDir>/tests/setup.ts"],
};
