import { notifyManager, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import { useAuth } from "./use-auth.js";

let authApi: ReturnType<typeof useAuth> | null = null;
let sessionLostListener: (() => void) | null = null;

vi.mock("@/lib/panel-poll.js", () => ({
  subscribePanelSessionLost: (listener: () => void) => {
    sessionLostListener = listener;
    return () => {
      sessionLostListener = null;
    };
  },
  stopPanelStream: () => {},
}));

const AuthProbe = () => {
  authApi = useAuth();
  return createElement("p", { "data-testid": "status" }, authApi.status);
};

describe("useAuth", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    notifyManager.setScheduler((callback) => {
      act(() => {
        callback();
      });
    });
  });

  afterAll(() => {
    notifyManager.setScheduler((callback) => {
      setTimeout(callback, 0);
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    authApi = null;
    sessionLostListener = null;
  });

  const renderAuth = async (authenticated: boolean) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          authenticated,
        }),
      ),
    );

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const client = createQueryClient();

    await act(async () => {
      root.render(createElement(QueryClientProvider, { client }, createElement(AuthProbe)));
    });

    await vi.waitFor(() => {
      if (!authApi || authApi.status === "loading") {
        throw new Error("session check still loading");
      }
    });

    return client;
  };

  it("does not show session expired on a fresh anonymous visit", async () => {
    await renderAuth(false);

    expect(authApi?.status).toBe("anonymous");

    act(() => {
      sessionLostListener?.();
    });

    expect(authApi?.error).toBeNull();
    expect(authApi?.status).toBe("anonymous");
  });

  it("shows session expired after an authenticated session is lost", async () => {
    const client = await renderAuth(true);

    expect(authApi?.status).toBe("authenticated");
    expect(client.getQueryData(queryKeys.session)).toBe(true);

    act(() => {
      sessionLostListener?.();
    });

    expect(authApi?.status).toBe("anonymous");
    expect(authApi?.error).toBe("Session expired. Sign in again.");
  });
});
