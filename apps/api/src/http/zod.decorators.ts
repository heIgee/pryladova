import { Body, Query } from "@nestjs/common";
import type { z } from "zod";
import { ZodValidationPipe } from "./zod-validation.pipe.js";

export const ZodBody = (schema: z.ZodType): ParameterDecorator =>
  Body(new ZodValidationPipe(schema));

export const ZodQuery = (schema: z.ZodType): ParameterDecorator =>
  Query(new ZodValidationPipe(schema));
