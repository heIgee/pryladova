import { BadRequestException } from "@nestjs/common";
import { loginRequestSchema } from "@pryladova/shared";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ZodValidationPipe } from "./zod-validation.pipe.js";

describe("ZodValidationPipe", () => {
  it("returns parsed data", () => {
    const pipe = new ZodValidationPipe(loginRequestSchema);
    expect(pipe.transform({ password: "dev" })).toEqual({ password: "dev" });
  });

  it("throws BadRequestException with the Zod formatError shape", () => {
    const pipe = new ZodValidationPipe(loginRequestSchema);
    const parsed = loginRequestSchema.safeParse({});
    expect(parsed.success).toBe(false);
    if (parsed.success) {
      throw new Error("expected login schema to reject an empty body");
    }

    try {
      pipe.transform({});
      throw new Error("expected ZodValidationPipe to reject an empty body");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(BadRequestException);
      if (!(error instanceof BadRequestException)) {
        throw error;
      }
      expect(error.getResponse()).toEqual(z.formatError(parsed.error));
    }
  });
});
