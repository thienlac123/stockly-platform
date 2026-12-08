export function validateEnv(config: Record<string, unknown>) {
  const port = Number(config.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('PORT must be a positive integer');
  }
  if (!config.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }

  const secret = String(config.JWT_ACCESS_SECRET ?? '');
  if (secret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be at least 32 characters');
  }

  const accessTtl = Number(config.JWT_ACCESS_TTL_SECONDS ?? 900);
  if (!Number.isInteger(accessTtl) || accessTtl <= 0) {
    throw new Error('JWT_ACCESS_TTL_SECONDS must be a positive integer');
  }

  const refreshDays = Number(config.REFRESH_TOKEN_TTL_DAYS ?? 7);
  if (!Number.isInteger(refreshDays) || refreshDays <= 0) {
    throw new Error('REFRESH_TOKEN_TTL_DAYS must be a positive integer');
  }

  return {
    ...config,
    PORT: port,
    CORS_ORIGIN: config.CORS_ORIGIN ?? 'http://localhost:5173',
    JWT_ACCESS_TTL_SECONDS: accessTtl,
    REFRESH_TOKEN_TTL_DAYS: refreshDays,
  };
}
