import { ProtocolClient } from './client';
import { CMD, OP_MUSIC, RES_ACTION, resourceSession, type Command } from './xmos';

/**
 * Per the firmware "资源写入 APP 时序图" (USE scene): every batch that writes Tile 0
 * runs as one transaction START → 0x22… → END1 → END2 with the same session_id.
 * END2 commits the edit to the running state and releases the guitar screen; the ID
 * then rotates. No KEEPALIVE, no RESTORE. Reads never open a session.
 */
export class ResourceSessionTransport {
  private tail: Promise<unknown> = Promise.resolve();
  private sessionId = 1;
  private closing = false;

  constructor(private client: ProtocolClient, private onError: (error: Error) => void = () => {}) {}

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.catch(() => {});
    return result;
  }

  private needsSession(command: Command) {
    return (command.op ?? OP_MUSIC) === OP_MUSIC && [CMD.T0_SET, CMD.T0_REFRESH, 0x20].some(cmd => cmd === command.cmd);
  }

  batch(commands: Command[]): Promise<Uint8Array[]> {
    if (this.closing) return Promise.reject(new Error('串口正在断开'));
    return this.enqueue(async () => {
      const responses: Uint8Array[] = [];
      if (!commands.some(c => this.needsSession(c))) {
        for (const command of commands) responses.push(await this.client.request(command));
        return responses;
      }
      const id = this.sessionId;
      this.sessionId = id % 255 + 1;
      await this.client.request(resourceSession(RES_ACTION.START, id));
      let failure: unknown = null;
      try {
        for (const command of commands) responses.push(await this.client.request(command));
        await this.client.request(resourceSession(RES_ACTION.END1, id));
      } catch (error) { failure = error; }
      try { await this.client.request(resourceSession(RES_ACTION.END2, id)); }
      catch (error) { failure ??= error; }
      if (failure) {
        const error = failure instanceof Error ? failure : new Error(String(failure));
        this.onError(error);
        throw error;
      }
      return responses;
    });
  }

  async request(command: Command): Promise<Uint8Array> {
    const response = (await this.batch([command]))[0];
    if (!response) throw new Error('设备未返回应答');
    return response;
  }

  /** Each transaction already ended with END2; just drain the queue. */
  close(): Promise<void> {
    this.closing = true;
    return this.enqueue(async () => {});
  }

  abort() { this.closing = true; }
}
