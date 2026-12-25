import { jest } from "@jest/globals";

async function loadConfig(env) {
  jest.resetModules();
  for (const [key, value] of Object.entries(env)) {
    if (value == null) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  return import("./Config.js");
}

describe("appConfig.PORT", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
    jest.resetModules();
  });

  test("prefers PORT over API_PORT", async () => {
    const { appConfig } = await loadConfig({
      PORT: "10000",
      API_PORT: "3000",
    });

    expect(Number(appConfig.PORT)).toBe(10000);
  });

  test("falls back to API_PORT when PORT is unset", async () => {
    const { appConfig } = await loadConfig({
      PORT: null,
      API_PORT: "3000",
    });

    expect(Number(appConfig.PORT)).toBe(3000);
  });
});
