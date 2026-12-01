import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useEffect, useState } from "react";
import { ApiUnavailableError } from "@/lib/api-fetch.js";
import { checkSession, login as loginRequest } from "@/lib/auth.js";
import { subscribePanelSessionLost } from "@/lib/panel-poll.js";
import { queryKeys } from "@/lib/query-keys.js";

export type AuthStatus = "loading" | "anonymous" | "authenticated";

type LoginActionState = {
  fieldError: string | null;
};

const initialLoginActionState: LoginActionState = { fieldError: null };

const SESSION_RETRY_BASE_MS = 500;
const SESSION_RETRY_MAX_MS = 5_000;

export const useAuth = (): {
  status: AuthStatus;
  error: string | null;
  loginFieldError: string | null;
  loginFormAction: (payload: FormData) => void;
  loginPending: boolean;
} => {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const sessionQuery = useQuery({
    queryKey: queryKeys.session,
    queryFn: checkSession,
    staleTime: Number.POSITIVE_INFINITY,
    retry: (_failureCount, sessionError) => sessionError instanceof ApiUnavailableError,
    retryDelay: (failureCount) =>
      Math.min(SESSION_RETRY_BASE_MS * 2 ** failureCount, SESSION_RETRY_MAX_MS),
  });
  const [loginActionState, loginFormAction, loginPending] = useActionState(
    async (_previous: LoginActionState, formData: FormData): Promise<LoginActionState> => {
      const raw = formData.get("password");
      if (typeof raw !== "string" || raw.length === 0) {
        return { fieldError: "Enter a password" };
      }

      setError(null);
      try {
        await loginRequest(raw);
        queryClient.setQueryData(queryKeys.session, true);
        return { fieldError: null };
      } catch (loginError: unknown) {
        let message = "Login failed";
        if (loginError instanceof ApiUnavailableError) {
          message = "API is restarting — try again in a moment";
        } else if (loginError instanceof Error) {
          message = loginError.message;
        }
        setError(message);
        queryClient.setQueryData(queryKeys.session, false);
        return { fieldError: null };
      }
    },
    initialLoginActionState,
  );

  useEffect(
    () =>
      subscribePanelSessionLost(() => {
        queryClient.setQueryData(queryKeys.session, false);
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== queryKeys.session[0],
        });
        setError("Session expired. Sign in again.");
      }),
    [queryClient],
  );

  let status: AuthStatus = "loading";
  if (sessionQuery.isSuccess) {
    status = sessionQuery.data ? "authenticated" : "anonymous";
  } else if (sessionQuery.isError) {
    status = "anonymous";
  }

  return {
    status,
    error,
    loginFieldError: loginActionState.fieldError,
    loginFormAction,
    loginPending,
  };
};
