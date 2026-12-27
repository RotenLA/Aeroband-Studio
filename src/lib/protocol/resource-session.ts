import type { SceneStep } from '../guitarScene';
import { ProtocolClient } from './client';
import { CMD, OP_MUSIC, RES_ACTION, RES_SCENE, resourceSession, type Command } from './xmos';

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
  private queuedJobs = 0;

  constructor(
    private client: ProtocolClient,
    private onError: (error: Error) => void = () => {},
    private pacing = { afterStart: 80, between: 20, beforeEnd2: 30, cooldown: 50, retry: 50 },
  ) {}

  private wait(ms: number) { return ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve(); }

  /** One retry after a short back-off: the MCU may still be finishing its START backup. */
  private async requestWithRetry(command: Command) {
    try { return await this.client.request(command); }
    catch { await this.wait(this.pacing.retry); return this.client.request(command); }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    this.queuedJobs++;
    const result = this.tail.then(() => { if (this.closing) throw new Error('串口已断开，取消待发送配置'); return task(); }).finally(() => { this.queuedJobs--; });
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
        for (const command of commands) { if(this.closing) throw new Error('串口已断开'); responses.push(await this.client.request(command)); await this.wait(25); }
        return responses;
      }
      const id = this.sessionId;
      this.sessionId = id % 255 + 1;
      await this.client.request(resourceSession(RES_ACTION.START, id));
      let failure: unknown = null;
      try {
        await this.wait(this.pacing.afterStart);
        for (const [i, command] of commands.entries()) {
          if (i > 0) await this.wait(this.pacing.between);
          responses.push(await this.requestWithRetry(command));
        }
        await this.client.request(resourceSession(RES_ACTION.END1, id));
      } catch (error) { failure = error; }
      await this.wait(this.pacing.beforeEnd2);
      try { await this.client.request(resourceSession(RES_ACTION.END2, id)); }
      catch (error) { failure ??= error; }
      await this.wait(this.pacing.cooldown);
      if (failure) {
        const error = failure instanceof Error ? failure : new Error(String(failure));
        this.onError(error);
        throw error;
      }
      return responses;
    });
  }

  /**
   * STORE to guitar, per the firmware log: one IMPORT-scene session
   * START → tone, slots, names, save… → END1 → RESTORE → END2. Several saves may share one session.
   */
  store(commands: Command[]): Promise<Uint8Array[]> {
    if (this.closing) return Promise.reject(new Error('串口正在断开'));
    return this.enqueue(async () => {
      const id = this.sessionId; this.sessionId = id % 255 + 1;
      const S = RES_SCENE.IMPORT; const responses: Uint8Array[] = [];
      await this.client.request(resourceSession(RES_ACTION.START, id, S));
      let failure: unknown = null;
      try {
        await this.wait(this.pacing.afterStart);
        for (const [i, command] of commands.entries()) {
          if (i > 0) await this.wait(this.pacing.between);
          responses.push(await this.requestWithRetry(command));
        }
        await this.client.request(resourceSession(RES_ACTION.END1, id, S));
        await this.wait(this.pacing.beforeEnd2);
        await this.client.request(resourceSession(RES_ACTION.RESTORE, id, S));
      } catch (error) { failure = error; }
      await this.wait(this.pacing.beforeEnd2);
      try { await this.client.request(resourceSession(RES_ACTION.END2, id, S)); }
      catch (error) { failure ??= error; }
      await this.wait(this.pacing.cooldown);
      if (failure) { const error = failure instanceof Error ? failure : new Error(String(failure)); this.onError(error); throw error; }
      return responses;
    });
  }

  /** Drum/style resources always need a session, even without a Tile0 command. No blind retries: ordinal chunks and Flash saves are acknowledged exactly once. */
  resource(commands: Command[], flash: boolean, progress: (done: number, total: number) => void = () => {}): Promise<void> {
    return this.enqueue(async () => {
      const id = this.sessionId; this.sessionId = id % 255 + 1;
      const scene = flash ? RES_SCENE.IMPORT : RES_SCENE.USE;
      const total = commands.length + (flash ? 4 : 3); let done = 0;
      const send = async (command: Command) => {
        if (this.closing) throw new Error('串口已断开，写入中止');
        await this.client.request(command); progress(++done, total);
      };
      progress(0, total);
      await send(resourceSession(RES_ACTION.START, id, scene));
      let failure: unknown = null;
      try {
        await this.wait(this.pacing.afterStart);
        for (const command of commands) { await send(command); await this.wait(this.pacing.between); }
        await send(resourceSession(RES_ACTION.END1, id, scene));
      } catch (error) { failure = error; }
      if (flash && !this.closing) {
        await this.wait(this.pacing.beforeEnd2);
        try { await send(resourceSession(RES_ACTION.RESTORE, id, scene)); } catch (error) { failure ??= error; }
      }
      if (!this.closing) {
        await this.wait(this.pacing.beforeEnd2);
        try { await send(resourceSession(RES_ACTION.END2, id, scene)); } catch (error) { failure ??= error; }
      } else failure ??= new Error('串口已断开，写入中止');
      await this.wait(this.pacing.cooldown);
      if (failure) throw failure;
    });
  }

  /** Diagnostic heartbeat is best-effort: never queue behind edits or enter a resource session. */
  requestIfIdle(command: Command): Promise<Uint8Array | null> {
    if (this.closing || this.queuedJobs > 0) return Promise.resolve(null);
    return this.enqueue(() => this.client.request(command));
  }

  async request(command: Command): Promise<Uint8Array> {
    const response = (await this.batch([command]))[0];
    if (!response) throw new Error('设备未返回应答');
    return response;
  }

  /** Atomic scene/raw job shares the FX/STORE queue; never interleave raw bytes with an AG02 request. */
  sequence(steps: SceneStep[], write: (bytes: Uint8Array) => Promise<void>, progress: (text: string) => void = () => {}): Promise<void> {
    return this.enqueue(async () => {
      for (const step of steps) {
        if(this.closing) throw new Error('串口已断开，场景同步已取消');
        if(step.label) progress(step.label);
        if(step.command) await this.client.request(step.command);
        if(step.raw) await write(step.raw);
        await this.wait(step.wait);
      }
      if(this.closing) throw new Error('串口已断开，场景同步已取消');
    });
  }

  /** Each transaction already ended with END2; just drain the queue. */
  close(): Promise<void> {
    this.closing = true;
    return this.tail.then(() => {});
  }

  abort() { this.closing = true; }
}
