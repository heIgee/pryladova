import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { rethrowIfMappedPostgresError } from "./postgres-error.js";
import { mapPostgresException } from "./postgres-exception.filter.js";

describe("mapPostgresException", () => {
  it("maps unique and foreign-key violations to 409", () => {
    expect(mapPostgresException({ code: "23505" })).toBeInstanceOf(ConflictException);
    expect(mapPostgresException({ code: "23503" })).toBeInstanceOf(ConflictException);
  });

  it("maps deadlocks to 503", () => {
    expect(mapPostgresException({ code: "40P01" })).toBeInstanceOf(ServiceUnavailableException);
  });

  it("leaves other errors unchanged", () => {
    const error = { code: "08006", message: "connection reset" };
    expect(mapPostgresException(error)).toBe(error);
  });
});

describe("rethrowIfMappedPostgresError", () => {
  it("rethrows mapped Postgres codes", () => {
    const error = { code: "23505" };
    try {
      rethrowIfMappedPostgresError(error);
      throw new Error("expected mapped Postgres error to be rethrown");
    } catch (caught: unknown) {
      expect(caught).toBe(error);
    }
  });

  it("ignores unmapped errors", () => {
    expect(() => rethrowIfMappedPostgresError({ code: "08006" })).not.toThrow();
  });
});
