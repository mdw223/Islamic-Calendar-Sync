import { redisConfig } from "../Config.js";

// Prefer REDIS_URL when a host provides a full Redis/Valkey URL (Render, Fly).
// Fall back to REDIS_HOST/REDIS_PORT for local Docker Compose.
export function getRedisClientOptions() {
  if (redisConfig.URL) {
    return { url: redisConfig.URL };
  }

  return {
    socket: {
      host: redisConfig.HOST,
      port: Number(redisConfig.PORT) || 6379,
    },
  };
}
