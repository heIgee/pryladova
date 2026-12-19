import { randomUUID } from "node:crypto";

export const CORRELATION_HEADER = "x-correlation-id";

const MAX_CORRELATION_ID_LENGTH = 128;

export const resolveCorrelationId = (header: unknown): string => {
  if (typeof header === "string") {
    const trimmed = header.trim();
    if (trimmed.length > 0 && trimmed.length <= MAX_CORRELATION_ID_LENGTH) {
      return trimmed;
    }
  }

  if (Array.isArray(header)) {
    const first = header[0];
    if (typeof first === "string") {
      return resolveCorrelationId(first);
    }
  }

  return randomUUID();
};
