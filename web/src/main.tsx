import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// Entrada do front: o Vite carrega este arquivo (ver index.html) e o React desenha o App
// dentro da <div id="root">. O StrictMode ajuda a achar problemas só em desenvolvimento.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
