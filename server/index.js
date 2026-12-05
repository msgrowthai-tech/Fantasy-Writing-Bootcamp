import express from "express";
import fs from "node:fs/promises";
import { createApp } from "./app.js";

const required =
  process.env.AUTH_REQUIRED === "true" ||
  process.env.NODE_ENV === "production" ||
  !["127.0.0.1", "localhost", "::1"].includes(process.env.HOST || "127.0.0.1");
const app = createApp({
  env: process.env,
  required,
  secure: process.env.NODE_ENV === "production",
  loadLocalSource: async () =>
    JSON.parse(
      await fs.readFile(
        new URL("../.local/source.json", import.meta.url),
        "utf8",
      ),
    ),
});
app.use(express.static("dist"));
app.get("/{*path}", (req, res) =>
  res.sendFile(new URL("../dist/index.html", import.meta.url).pathname),
);
app.listen(process.env.PORT || 3001, process.env.HOST || "127.0.0.1", () =>
  console.log("Private demo API ready on port", process.env.PORT || 3001),
);
