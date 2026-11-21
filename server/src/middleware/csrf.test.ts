import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireTrustedOrigin } from "./csrf.js";

const app = express();
app.use(requireTrustedOrigin("http://localhost:5173"));
app.post("/mutate", (_request, response) => response.sendStatus(204));
app.get("/read", (_request, response) => response.sendStatus(204));

const server = app.listen(0);
let baseUrl: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listening ? resolve() : server.once("listening", resolve));
  const serverAddress = server.address();
  if (!serverAddress || typeof serverAddress === "string") {
    throw new Error("Unable to start CSRF middleware test server.");
  }
  const port = serverAddress.port;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

describe("trusted-origin middleware", () => {
  it("rejects state-changing requests without an Origin header", async () => {
    const response = await fetch(`${baseUrl}/mutate`, { method: "POST" });

    expect(response.status).toBe(403);
  });

  it("rejects state-changing requests from a different origin", async () => {
    const response = await fetch(`${baseUrl}/mutate`, {
      method: "POST",
      headers: { Origin: "https://attacker.example" },
    });

    expect(response.status).toBe(403);
  });

  it("allows state-changing requests from the configured origin", async () => {
    const response = await fetch(`${baseUrl}/mutate`, {
      method: "POST",
      headers: { Origin: "http://localhost:5173" },
    });

    expect(response.status).toBe(204);
  });

  it("does not require an Origin header for safe requests", async () => {
    const response = await fetch(`${baseUrl}/read`);

    expect(response.status).toBe(204);
  });
});
