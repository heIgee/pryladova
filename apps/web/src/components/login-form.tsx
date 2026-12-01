import { useEffect, useRef, useState } from "react";
import { PageHeader, Shell } from "@/components/layout/shell";
import { Card, CardContent } from "@/components/ui/card";

type LoginFormProps = {
  error: string | null;
  fieldError: string | null;
  formAction: (payload: FormData) => void;
  pending: boolean;
};

export const LoginForm = ({ error, fieldError, formAction, pending }: LoginFormProps) => {
  const [password, setPassword] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);
  const shownError = error ?? (password.length === 0 ? fieldError : null);

  useEffect(() => {
    if (error || fieldError) {
      passwordRef.current?.focus();
    }
  }, [error, fieldError]);

  return (
    <Shell centered>
      <div className="flex w-full max-w-sm flex-col gap-5">
        <PageHeader />
        <Card>
          <CardContent inset="login" className="flex flex-col gap-4">
            <form className="flex flex-col gap-4" action={formAction}>
              <label className="flex flex-col gap-2">
                <span className="text-caption text-muted-foreground">Password</span>
                <input
                  ref={passwordRef}
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                  }}
                  className="h-10 rounded-lg border border-border bg-background px-3 text-base ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
              {shownError ? (
                <p className="text-caption text-destructive" aria-live="polite">
                  {shownError}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={pending}
                className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-50"
              >
                Sign in
              </button>
            </form>
          </CardContent>
        </Card>
      </div>
    </Shell>
  );
};
