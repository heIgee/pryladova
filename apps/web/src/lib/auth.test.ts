import { afterEach, describe, expect, it, vi } from "vitest";
import { login, logout } from "./auth.js";

describe("login", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws Wrong password when the API rejects credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );

    await expect(login("wrong")).rejects.toThrow("Wrong password");
  });
});

describe("logout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts to the logout route", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await logout();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("throws when logout fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 500 })),
    );

    await expect(logout()).rejects.toThrow("Sign out failed (500)");
  });
});
