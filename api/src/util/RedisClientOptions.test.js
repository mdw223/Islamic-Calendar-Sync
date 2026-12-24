import { jest } from "@jest/globals";

async function loadRedisOptions(env) {
  jest.resetModules();
  for (const [key, value] of Object.entries(env)) {
    if (value == null) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  return import("./RedisClientOptions.js");
}

describe("getRedisClientOptions", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
    jest.resetModules();
  });

  test("uses REDIS_HOST and REDIS_PORT when REDIS_URL is unset", async () => {
    const { getRedisClientOptions } = await loadRedisOptions({
      REDIS_URL: null,
      REDIS_HOST: "redis",
      REDIS_PORT: "6379",
    });

    expect(getRedisClientOptions()).toEqual({
      socket: { host: "redis", port: 6379 },
    });
  });

  test("prefers REDIS_URL when set", async () => {
    const { getRedisClientOptions } = await loadRedisOptions({
      REDIS_URL: "redis://red-example:6379",
      REDIS_HOST: "redis",
      REDIS_PORT: "6379",
    });

    expect(getRedisClientOptions()).toEqual({
      url: "redis://red-example:6379",
    });
  });
});
