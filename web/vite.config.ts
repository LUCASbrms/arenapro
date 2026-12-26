import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { verificarAmbienteDeBuild } from "./src/build/verificarAmbiente.ts";

// Na Vercel, o build falha se faltar a VITE_API_URL (ver src/build/verificarAmbiente.ts).
verificarAmbienteDeBuild(process.env);

// Configuração do Vite (servidor de desenvolvimento e build) e do Vitest (testes) num lugar só.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Porta fixa: é a mesma origem liberada no CORS_ORIGIN da API.
    port: 5173,
    strictPort: true,
  },
  test: {
    // jsdom simula o navegador (DOM, localStorage) dentro do Node.
    environment: "jsdom",
    setupFiles: ["./src/testes/setup.ts"],
    // Os testes não dependem do .env de quem roda: a URL da API é fixa e fictícia, e o login de
    // demonstração começa desligado (os testes dele ligam com vi.stubEnv).
    env: { VITE_API_URL: "http://api.teste", VITE_LOGIN_DEMO: "" },
  },
});
