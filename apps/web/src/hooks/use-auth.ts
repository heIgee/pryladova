import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useEffect, useState } from "react";
import { ApiUnavailableError } from "@/lib/api-fetch.js";
import { checkSession, login as loginRequest, logout as logoutRequest } from "@/lib/auth.js";
import { stopPanelStream, subscribePanelSessionLost } from "@/lib/panel-poll.js";
import { queryKeys } from "@/lib/query-keys.js";

export type AuthStatus = "loading" | "anonymous" | "authenticated";

type LoginActionState = {
  fieldError: string | null;
};

const initialLoginActionState: LoginActionState = { fieldError: null };

const SESSION_RETRY_BASE_MS = 500;
const SESSION_RETRY_MAX_MS = 5_000;

const loginFailureMessage = (loginError: unknown): string => {
  if (loginError instanceof ApiUnavailableError) {
    return "API is restarting — try again in a moment";
  }
  if (loginError instanceof Error) {
    return loginError.message;
  }
  return "Login failed";
};

const signOutFailureMessage = (logoutError: unknown): string => {
  if (logoutError instanceof ApiUnavailableError) {
    return "API is restarting — try again in a moment";
  }
  if (logoutError instanceof Error) {
    return logoutError.message;
  }
  return "Sign out failed";
};

export const useAuth = (): {
  status: AuthStatus;
  error: string | null;
  loginFieldError: string | null;
  loginFormAction: (payload: FormData) => void;
  loginPending: boolean;
  clearLoginError: () => void;
  signOut: () => void;
  signOutPending: boolean;
  signOutError: string | null;
} => {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [signOutPending, setSignOutPending] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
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
      setError(null);
      const raw = formData.get("password");
      if (typeof raw !== "string" || raw.length === 0) {
        return { fieldError: "Enter a password" };
      }

      try {
        await loginRequest(raw);
        stopPanelStream();
        queryClient.setQueryData(queryKeys.session, true);
        return { fieldError: null };
      } catch (loginError: unknown) {
        queryClient.setQueryData(queryKeys.session, false);
        return { fieldError: loginFailureMessage(loginError) };
      }
    },
    initialLoginActionState,
  );

  useEffect(
    () =>
      subscribePanelSessionLost(() => {
        const hadSession = queryClient.getQueryData(queryKeys.session) === true;
        queryClient.setQueryData(queryKeys.session, false);
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== queryKeys.session[0],
        });
        if (hadSession) {
          setError("Session expired. Sign in again.");
        }
      }),
    [queryClient],
  );

  const clearLoginError = (): void => {
    setError(null);
  };

  const signOut = (): void => {
    if (signOutPending) {
      return;
    }

    setSignOutPending(true);
    setSignOutError(null);
    void logoutRequest()
      .then(() => {
        stopPanelStream();
        queryClient.setQueryData(queryKeys.session, false);
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== queryKeys.session[0],
        });
        setError(null);
      })
      .catch((logoutError: unknown) => {
        setSignOutError(signOutFailureMessage(logoutError));
      })
      .finally(() => {
        setSignOutPending(false);
      });
  };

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
    clearLoginError,
    signOut,
    signOutPending,
    signOutError,
  };
};
