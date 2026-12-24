import { jest } from "@jest/globals";

async function loadPgConfig(env) {
  jest.resetModules();
  for (const [key, value] of Object.entries(env)) {
    if (value == null) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  return import("./PgConfig.js");
}

describe("getPgPoolConfig", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
    jest.resetModules();
  });

  test("uses split DB vars when DATABASE_URL is unset", async () => {
    const { getPgPoolConfig } = await loadPgConfig({
      DATABASE_URL: null,
      DB_HOST: "database",
      POSTGRES_USER: "ics",
      POSTGRES_PASSWORD: "secret",
      POSTGRES_DB: "ics_dev",
      DB_PORT: "5432",
      DB_SSL: "false",
    });

    expect(getPgPoolConfig()).toEqual({
      host: "database",
      user: "ics",
      password: "secret",
      database: "ics_dev",
      port: 5432,
    });
  });

  test("prefers DATABASE_URL and enables TLS for sslmode=require", async () => {
    const { getPgPoolConfig } = await loadPgConfig({
      DATABASE_URL: "postgres://ics:secret@db.example/ics?sslmode=require",
      DB_HOST: "database",
      DB_SSL: null,
    });

    expect(getPgPoolConfig()).toEqual({
      connectionString: "postgres://ics:secret@db.example/ics?sslmode=require",
      ssl: { rejectUnauthorized: true },
    });
  });

  test("enables TLS for split vars when DB_SSL=true", async () => {
    const { getPgPoolConfig } = await loadPgConfig({
      DATABASE_URL: null,
      DB_HOST: "db.example",
      POSTGRES_USER: "ics",
      POSTGRES_PASSWORD: "secret",
      POSTGRES_DB: "ics",
      DB_PORT: "5432",
      DB_SSL: "true",
    });

    expect(getPgPoolConfig().ssl).toEqual({ rejectUnauthorized: true });
  });

  test("host override ignores DATABASE_URL for localhost fallback", async () => {
    const { getPgPoolConfig } = await loadPgConfig({
      DATABASE_URL: "postgres://ics:secret@database/ics",
      DB_HOST: "database",
      POSTGRES_USER: "ics",
      POSTGRES_PASSWORD: "secret",
      POSTGRES_DB: "ics",
      DB_PORT: "5432",
      DB_SSL: "false",
    });

    expect(getPgPoolConfig("localhost").host).toBe("localhost");
    expect(getPgPoolConfig("localhost").connectionString).toBeUndefined();
  });
});
