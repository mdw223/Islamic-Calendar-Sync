import { dbConfig } from "../../Config.js";

function sslModeFromUrl(connectionString) {
  if (!connectionString) return "";
  try {
    return new URL(connectionString).searchParams.get("sslmode") || "";
  } catch {
    return "";
  }
}

function resolveSsl(connectionString) {
  const sslFlag = String(dbConfig.SSL ?? "").toLowerCase();
  const sslMode = sslModeFromUrl(connectionString).toLowerCase();

  // URL sslmode wins when present. Render external URLs include sslmode=require.
  if (sslMode === "disable") {
    return undefined;
  }
  if (
    sslMode === "require" ||
    sslMode === "verify-ca" ||
    sslMode === "verify-full"
  ) {
    return { rejectUnauthorized: true };
  }

  if (sslFlag === "true") {
    return { rejectUnauthorized: true };
  }

  return undefined;
}

// Shared by the API pool and the migration runner.
// hostOverride is used only for the local "database" -> localhost fallback.
export function getPgPoolConfig(hostOverride) {
  if (dbConfig.URL && !hostOverride) {
    const config = { connectionString: dbConfig.URL };
    const ssl = resolveSsl(dbConfig.URL);
    if (ssl) config.ssl = ssl;
    return config;
  }

  const config = {
    host: hostOverride || dbConfig.HOST,
    user: dbConfig.USER,
    password: dbConfig.PASSWORD,
    database: dbConfig.DATABASE,
    port: Number(dbConfig.PORT) || 5432,
  };
  const ssl = resolveSsl();
  if (ssl) config.ssl = ssl;
  return config;
}
