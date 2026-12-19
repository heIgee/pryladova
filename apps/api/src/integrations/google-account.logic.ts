import { z } from "zod";
import { createCircuitBreaker, fetchUpstream } from "../upstream/upstream.logic.js";

export const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

const googleUserInfoBreaker = createCircuitBreaker();

const googleUserInfoSchema = z.object({
  email: z.string().email().optional(),
});

const googleIdTokenPayloadSchema = z.object({
  email: z.string().email().optional(),
});

export const parseGoogleIdTokenEmail = (idToken: string | undefined): string | null => {
  if (!idToken) {
    return null;
  }

  const parts = idToken.split(".");
  const payloadPart = parts[1];
  if (parts.length !== 3 || payloadPart === undefined) {
    return null;
  }

  try {
    const payload = googleIdTokenPayloadSchema.parse(
      JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8")),
    );
    return payload.email ?? null;
  } catch {
    return null;
  }
};

export const fetchGoogleAccountEmail = async (accessToken: string): Promise<string | null> => {
  const response = await fetchUpstream(
    GOOGLE_USERINFO_URL,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    { breaker: googleUserInfoBreaker },
  );

  if (!response.ok) {
    throw new Error(`Google userinfo HTTP ${response.status}`);
  }

  const json: unknown = await response.json();
  const parsed = googleUserInfoSchema.parse(json);
  return parsed.email ?? null;
};
