function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

export const env = {
  databaseUrl: requireEnv("DATABASE_URL"),
  jwtAccessSecret: requireEnv("JWT_ACCESS_SECRET"),
  jwtRefreshSecret: requireEnv("JWT_REFRESH_SECRET"),
  jwtAccessExpiresIn: process.env["JWT_ACCESS_EXPIRES_IN"] ?? "15m",
  jwtRefreshExpiresIn: process.env["JWT_REFRESH_EXPIRES_IN"] ?? "30d",
  awsRegion: process.env["AWS_REGION"] ?? "us-east-1",
  awsKmsKeyId: process.env["AWS_KMS_KEY_ID"] ?? "",
  port: Number(process.env["PORT"] ?? 3000),
  nodeEnv: process.env["NODE_ENV"] ?? "development",
  sentryDsn: process.env["SENTRY_DSN"] ?? "",
};
