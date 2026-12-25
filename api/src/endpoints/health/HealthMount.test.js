import { jest } from "@jest/globals";
import express from "express";

const loggerError = jest.fn();
const extractUserId = jest.fn(() => 77);
const poolQuery = jest.fn();

jest.unstable_mockModule("../../middleware/Logger.js", () => ({
  defaultLogger: { error: loggerError },
  extractUserId,
}));

jest.unstable_mockModule("../../model/db/DBConnection.js", () => ({
  pool: { query: poolQuery },
}));

jest.unstable_mockModule("redis", () => ({
  createClient: jest.fn(() => ({
    on: jest.fn().mockReturnThis(),
    connect: jest.fn().mockResolvedValue(undefined),
    sendCommand: jest.fn(),
  })),
}));

class InMemoryStore {
  constructor() {
    this.hits = new Map();
  }

  init() {}

  async increment(key) {
    const count = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, count);
    return {
      totalHits: count,
      resetTime: new Date(Date.now() + 15 * 60 * 1000),
    };
  }

  async decrement(key) {
    const count = this.hits.get(key) ?? 0;
    if (count > 0) this.hits.set(key, count - 1);
  }

  async resetKey(key) {
    this.hits.delete(key);
  }
}

const store = new InMemoryStore();

jest.unstable_mockModule("rate-limit-redis", () => ({
  RedisStore: jest.fn(() => store),
}));

process.env.RATE_LIMIT_MAX = "3";

const { default: healthRoutes } = await import("./Health.js");
const { rateLimiter } = await import("../../middleware/RateLimiter.js");
const { default: supertest } = await import("supertest");

function buildApp() {
  const app = express();
  app.set("trust proxy", true);
  app.use("/api/health", healthRoutes);
  app.use(rateLimiter);
  app.get("/test", (_req, res) => res.status(200).json({ ok: true }));
  return app;
}

describe("Health routes registered before the rate limiter", () => {
  beforeEach(() => {
    store.hits.clear();
    poolQuery.mockReset();
    poolQuery.mockResolvedValue({ rows: [] });
  });

  test.each(["/api/health", "/api/health/db"])(
    "%s stays available after the limiter is exhausted",
    async (path) => {
      const agent = supertest(buildApp());

      for (let i = 0; i < 3; i++) {
        expect((await agent.get("/test")).status).toBe(200);
      }
      expect((await agent.get("/test")).status).toBe(429);

      for (let i = 0; i < 4; i++) {
        expect((await agent.get(path)).status).toBe(200);
      }
    },
  );
});
