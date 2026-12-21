import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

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
    // Os testes não dependem do .env de quem roda: a URL da API é fixa e fictícia.
    env: { VITE_API_URL: "http://api.teste" },
  },
});
