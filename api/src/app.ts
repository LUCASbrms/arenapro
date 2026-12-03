import express from "express";
import { prisma } from "./lib/prisma";

const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/quadras", async (_req, res) => {
  const quadras = await prisma.quadra.findMany({ orderBy: { nome: "asc" } });
  res.json(quadras);
});

export default app;
