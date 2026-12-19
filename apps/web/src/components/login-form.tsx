import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PageHeader, Shell } from "@/components/layout/shell";
import { Card, CardContent } from "@/components/ui/card";

type LoginFormProps = {
  error: string | null;
  fieldError: string | null;
  formAction: (payload: FormData) => void;
  pending: boolean;
  onClearError: () => void;
};

export const LoginForm = ({
  error,
  fieldError,
  formAction,
  pending,
  onClearError,
}: LoginFormProps) => {
  const [password, setPassword] = useState("");
  const [dismissedError, setDismissedError] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const shownError = pending || dismissedError ? null : (error ?? fieldError);

  useEffect(() => {
    if (shownError) {
      passwordRef.current?.focus();
    }
  }, [shownError]);

  return (
    <Shell centered>
      <div className="flex w-full max-w-sm flex-col gap-5">
        <PageHeader />
        <Card>
          <CardContent inset="login" className="flex flex-col gap-4">
            <form
              className="flex flex-col gap-4"
              action={(formData) => {
                setDismissedError(false);
                formAction(formData);
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="text-caption text-muted-foreground">Password</span>
                <input
                  ref={passwordRef}
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  aria-invalid={shownError ? true : undefined}
                  aria-describedby={shownError ? "login-error" : undefined}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setDismissedError(true);
                    onClearError();
                  }}
                  className="h-10 rounded-lg border border-border bg-background px-3 text-base ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
              {shownError ? (
                <p id="login-error" className="text-caption text-destructive" aria-live="polite">
                  {shownError}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={pending}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-50"
              >
                {pending ? (
                  <LoaderCircle
                    className="motion-reduce-allow-spinner size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Sign in
              </button>
            </form>
          </CardContent>
        </Card>
      </div>
    </Shell>
  );
};
