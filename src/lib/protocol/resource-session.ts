import { ProtocolClient } from './client';
import { CMD, OP_MUSIC, RES_ACTION, resourceSession, type Command } from './xmos';

/**
 * One shared queue for edits and keepalive. START must ACK before a Tile 0 write;
 * reads never open a session (START puts the guitar screen into "loading"),
 * and the session is released with END1→END2 once writes go idle.
 */
export class ResourceSessionTransport {
  private tail: Promise<unknown> = Promise.resolve();
  private sessionId = 1;
  private active = false;
  private closing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private client: ProtocolClient, private onError: (error: Error) => void, private keepaliveMs = 3000, private releaseMs = 400) {}

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.catch(() => {});
    return result;
  }

  private stopTimer() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private scheduleKeepalive() {
    this.stopTimer();
    if (!this.active || this.closing) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enqueue(async () => {
        if (!this.active || this.closing) return;
        try {
          await this.client.request(resourceSession(RES_ACTION.KEEPALIVE, this.sessionId));
          this.scheduleKeepalive();
        } catch (error) {
          // Do not assume the session is still writable after a failed heartbeat.
          this.active = false;
          this.sessionId = this.sessionId % 255 + 1;
          this.onError(error instanceof Error ? error : new Error(String(error)));
        }
      });
    }, this.keepaliveMs);
  }

  private async ensureSession() {
    if (this.active) return;
    await this.client.request(resourceSession(RES_ACTION.START, this.sessionId));
    this.active = true;
    this.scheduleKeepalive();
  }

  private scheduleRelease() {
    if (this.releaseTimer !== null) clearTimeout(this.releaseTimer);
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      void this.enqueue(() => this.endSession()).catch(error => this.onError(error instanceof Error ? error : new Error(String(error))));
    }, this.releaseMs);
  }

  private async endSession() {
    if (!this.active) return;
    this.stopTimer();
    try {
      await this.client.request(resourceSession(RES_ACTION.END1, this.sessionId));
    } finally {
      try { await this.client.request(resourceSession(RES_ACTION.END2, this.sessionId)); }
      finally { this.active = false; this.sessionId = this.sessionId % 255 + 1; }
    }
  }

  batch(commands: Command[]): Promise<Uint8Array[]> {
    if (this.closing) return Promise.reject(new Error('串口正在断开'));
    return this.enqueue(async () => {
      const responses: Uint8Array[] = [];
      for (const command of commands) {
        const op = command.op ?? OP_MUSIC;
        if (op === OP_MUSIC && [CMD.T0_SET, CMD.T0_REFRESH].some(cmd => cmd === command.cmd)) {
          if (this.releaseTimer !== null) { clearTimeout(this.releaseTimer); this.releaseTimer = null; }
          await this.ensureSession();
        }
        responses.push(await this.client.request(command));
      }
      if (this.active) this.scheduleRelease();
      return responses;
    });
  }

  async request(command: Command): Promise<Uint8Array> {
    const response = (await this.batch([command]))[0];
    if (!response) throw new Error('设备未返回应答');
    return response;
  }

  /** USE scene: finish writes (END1), then final cleanup (END2); no RESTORE. */
  close(): Promise<void> {
    this.closing = true;
    this.stopTimer();
    if (this.releaseTimer !== null) { clearTimeout(this.releaseTimer); this.releaseTimer = null; }
    return this.enqueue(() => this.endSession());
  }

  /** Physical disconnection cannot send cleanup; cancel all future heartbeats. */
  abort() { this.closing = true; this.active = false; this.stopTimer(); if (this.releaseTimer !== null) clearTimeout(this.releaseTimer); this.releaseTimer = null; }
}