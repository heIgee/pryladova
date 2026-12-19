export const WEBSOCKET_GOING_AWAY = 1001;
export const WEBSOCKET_DRAIN_TIMEOUT_MS = 5_000;
export const WEBSOCKET_DRAIN_REASON = "Server shutting down";

export type ClosableSocket = {
  close(code?: number, reason?: string): void;
  on(event: "close", listener: () => void): void;
};

const waitForSocketClose = (socket: ClosableSocket): Promise<void> =>
  new Promise((resolve) => {
    socket.on("close", () => {
      resolve();
    });
  });

export const closeSocketsAndWait = async (
  sockets: readonly ClosableSocket[],
  timeoutMs: number = WEBSOCKET_DRAIN_TIMEOUT_MS,
): Promise<void> => {
  if (sockets.length === 0) {
    return;
  }

  const closed = Promise.all(sockets.map((socket) => waitForSocketClose(socket)));

  for (const socket of sockets) {
    socket.close(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<void>((resolve) => {
    timeoutId = setTimeout(resolve, timeoutMs);
  });

  try {
    await Promise.race([closed.then(() => undefined), timedOut]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
};
