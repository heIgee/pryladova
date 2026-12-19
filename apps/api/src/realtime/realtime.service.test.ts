import { EventEmitter } from "node:events";
import { panelWsMessageSchema, type TelemetryState } from "@pryladova/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { type PanelSocket, RealtimeService } from "./realtime.service.js";
import {
  type ClosableSocket,
  WEBSOCKET_DRAIN_REASON,
  WEBSOCKET_DRAIN_TIMEOUT_MS,
  WEBSOCKET_GOING_AWAY,
} from "./websocket-drain.js";

const host = {
  idleMs: 0,
  cpuPercent: 10,
  ramPercent: 20,
  uptimeSec: 100,
  capturedAt: "2026-01-01T12:00:00.000Z",
  media: {
    title: "Track",
    artist: "Artist",
    albumTitle: null,
    appName: "Player",
    playbackStatus: "playing" as const,
    thumbnailDataUrl: "data:image/jpeg;base64,abc",
  },
};

const telemetry: TelemetryState = {
  appName: "Code",
  windowTitle: "app.tsx",
  capturedAt: "2026-01-01T12:00:00.000Z",
  receivedAt: "2026-01-01T12:00:00.100Z",
  classification: { category: "Coding", displayAppName: "VS Code", workRelated: "yes" },
  classificationStatus: "ready",
  host,
};

describe("RealtimeService", () => {
  it("builds empty panel messages", () => {
    const service = new RealtimeService();
    expect(service.buildPanelMessage(null)).toEqual({ type: "empty" });
  });

  it("emits panel messages that satisfy the shared WS contract", () => {
    const service = new RealtimeService();
    const messages = [
      service.buildPanelMessage(null),
      service.buildPanelMessage(telemetry),
      service.buildPanelHostMessage(host),
    ];

    for (const message of messages) {
      expect(panelWsMessageSchema.safeParse(JSON.parse(JSON.stringify(message))).success).toBe(
        true,
      );
    }
  });

  it("strips thumbnails from host-only panel messages", () => {
    const service = new RealtimeService();
    expect(
      service.buildPanelHostMessage({
        idleMs: 0,
        cpuPercent: 10,
        ramPercent: 20,
        uptimeSec: 100,
        capturedAt: "2026-01-01T12:00:00.000Z",
        media: {
          title: "Track",
          artist: "Artist",
          albumTitle: null,
          appName: "Player",
          playbackStatus: "playing",
          thumbnailDataUrl: "data:image/jpeg;base64,abc",
        },
      }),
    ).toEqual({
      type: "host",
      host: {
        idleMs: 0,
        cpuPercent: 10,
        ramPercent: 20,
        uptimeSec: 100,
        capturedAt: "2026-01-01T12:00:00.000Z",
        media: {
          title: "Track",
          artist: "Artist",
          albumTitle: null,
          appName: "Player",
          playbackStatus: "playing",
          thumbnailDataUrl: null,
        },
      },
    });
  });
});

type FakePanelSocket = PanelSocket & EventEmitter;
type FakeAgentSocket = ClosableSocket & EventEmitter;

const createPanelSocket = (options?: { autoClose?: boolean }): FakePanelSocket => {
  const socket: FakePanelSocket = Object.assign(new EventEmitter(), {
    readyState: WebSocket.OPEN,
    send: vi.fn<(data: string) => void>(),
    close: vi.fn<(code?: number, reason?: string) => void>(),
  });
  if (options?.autoClose !== false) {
    socket.close = vi.fn<(code?: number, reason?: string) => void>(() => {
      socket.emit("close");
    });
  }
  return socket;
};

const createAgentSocket = (options?: { autoClose?: boolean }): FakeAgentSocket => {
  const socket: FakeAgentSocket = Object.assign(new EventEmitter(), {
    close: vi.fn<(code?: number, reason?: string) => void>(),
  });
  if (options?.autoClose !== false) {
    socket.close = vi.fn<(code?: number, reason?: string) => void>(() => {
      socket.emit("close");
    });
  }
  return socket;
};

describe("RealtimeService drain", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("closes tracked panel and agent sockets with 1001 and waits for close", async () => {
    const service = new RealtimeService();
    const panel = createPanelSocket();
    const agent = createAgentSocket();
    service.addPanelClient(panel);
    service.addAgentClient(agent);

    await service.drain();

    expect(panel.close).toHaveBeenCalledWith(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
    expect(agent.close).toHaveBeenCalledWith(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
    expect(service.isShuttingDown()).toBe(true);
  });

  it("resolves immediately when no sockets are tracked", async () => {
    const service = new RealtimeService();
    await expect(service.drain()).resolves.toBeUndefined();
    expect(service.isShuttingDown()).toBe(true);
  });

  it("times out after 5s when sockets do not emit close", async () => {
    vi.useFakeTimers();
    const service = new RealtimeService();
    const panel = createPanelSocket({ autoClose: false });
    service.addPanelClient(panel);

    let settled = false;
    const pending = service.drain().then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(WEBSOCKET_DRAIN_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBe(true);
    expect(panel.close).toHaveBeenCalledWith(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
  });

  it("rejects new sockets after drain starts", async () => {
    const service = new RealtimeService();
    await service.drain();

    const panel = createPanelSocket();
    const agent = createAgentSocket();
    expect(service.addPanelClient(panel)).toBe(false);
    expect(service.addAgentClient(agent)).toBe(false);
    expect(service.closeIfShuttingDown(panel)).toBe(true);
    expect(panel.close).toHaveBeenCalledWith(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
    expect(agent.close).toHaveBeenCalledWith(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
  });

  it("is idempotent and runs from Nest shutdown hooks", async () => {
    const service = new RealtimeService();
    const panel = createPanelSocket();
    service.addPanelClient(panel);

    await service.onApplicationShutdown();
    await service.onModuleDestroy();
    await service.drain();

    expect(panel.close).toHaveBeenCalledTimes(1);
    expect(panel.close).toHaveBeenCalledWith(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
  });
});
