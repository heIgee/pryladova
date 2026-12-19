import { GOOGLE_CONNECT_ROUTE } from "@pryladova/shared";

/** POST so a cross-site navigation cannot start OAuth with the lax session cookie. */
export const GoogleConnectLink = ({
  label,
  reconnect = false,
}: {
  label: string;
  reconnect?: boolean;
}) => (
  <form
    method="post"
    action={reconnect ? `${GOOGLE_CONNECT_ROUTE}?reconnect=1` : GOOGLE_CONNECT_ROUTE}
  >
    <button
      type="submit"
      className="inline-flex h-8 w-fit items-center rounded-lg bg-primary px-3 text-caption font-medium text-primary-foreground transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
    </button>
  </form>
);
