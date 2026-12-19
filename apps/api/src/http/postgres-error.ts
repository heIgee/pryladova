const MAPPED_POSTGRES_CODES = new Set(["23505", "23503", "40P01"]);

export const readPostgresErrorCode = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object" || !("code" in error)) {
    return undefined;
  }

  return typeof error.code === "string" ? error.code : undefined;
};

const isMappedPostgresError = (error: unknown): boolean => {
  const code = readPostgresErrorCode(error);
  return code !== undefined && MAPPED_POSTGRES_CODES.has(code);
};

export const rethrowIfMappedPostgresError = (error: unknown): void => {
  if (isMappedPostgresError(error)) {
    throw error;
  }
};
