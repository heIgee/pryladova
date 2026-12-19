import { Injectable, type OnApplicationShutdown, type OnModuleDestroy } from "@nestjs/common";
import {
  type HostPayload,
  hostPayloadForPanelWs,
  type PanelWsMessage,
  parseTelemetryState,
  type TelemetryState,
} from "@pryladova/shared";
import WebSocket from "ws";
import {
  type ClosableSocket,
  closeSocketsAndWait,
  WEBSOCKET_DRAIN_REASON,
  WEBSOCKET_GOING_AWAY,
} from "./websocket-drain.js";

export type PanelSocket = ClosableSocket & {
  readyState: number;
  send(data: string): void;
};

@Injectable()
export class RealtimeService implements OnModuleDestroy, OnApplicationShutdown {
  private readonly panelClients = new Set<PanelSocket>();
  private readonly agentClients = new Set<ClosableSocket>();
  private shuttingDown = false;
  private drainPromise: Promise<void> | null = null;

  isShuttingDown(): boolean {
    return this.shuttingDown;
  }

  closeIfShuttingDown(client: { close(code?: number, reason?: string): void }): boolean {
    if (!this.shuttingDown) {
      return false;
    }
    client.close(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
    return true;
  }

  addPanelClient(client: PanelSocket): boolean {
    if (this.shuttingDown) {
      client.close(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
      return false;
    }
    this.panelClients.add(client);
    return true;
  }

  removePanelClient(client: PanelSocket): void {
    this.panelClients.delete(client);
  }

  addAgentClient(client: ClosableSocket): boolean {
    if (this.shuttingDown) {
      client.close(WEBSOCKET_GOING_AWAY, WEBSOCKET_DRAIN_REASON);
      return false;
    }
    this.agentClients.add(client);
    return true;
  }

  removeAgentClient(client: ClosableSocket): void {
    this.agentClients.delete(client);
  }

  broadcastPanelState(state: TelemetryState | null): void {
    this.broadcastPanelMessage(this.buildPanelMessage(state));
  }

  broadcastPanelHost(host: HostPayload): void {
    this.broadcastPanelMessage(this.buildPanelHostMessage(host));
  }

  private broadcastPanelMessage(message: PanelWsMessage): void {
    const payload = JSON.stringify(message);

    for (const client of this.panelClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  buildPanelMessage(state: TelemetryState | null): PanelWsMessage {
    if (!state) {
      return { type: "empty" };
    }

    return {
      type: "state",
      telemetry: parseTelemetryState(state),
    };
  }

  buildPanelHostMessage(host: HostPayload): PanelWsMessage {
    return {
      type: "host",
      host: hostPayloadForPanelWs(host),
    };
  }

  async drain(): Promise<void> {
    this.shuttingDown = true;
    if (!this.drainPromise) {
      this.drainPromise = closeSocketsAndWait([...this.panelClients, ...this.agentClients]);
    }
    await this.drainPromise;
  }

  async onModuleDestroy(): Promise<void> {
    await this.drain();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.drain();
  }
}
