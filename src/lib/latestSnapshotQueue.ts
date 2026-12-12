/** Coalesce unsent snapshots; never interrupt or interleave an in-flight transaction. */
export class LatestSnapshotQueue<T> {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: { value: T; resolve: (() => void)[]; reject: ((error: unknown) => void)[] } | null = null;
  private running = false;
  private closed = false;
  private jobs = new Set<Promise<void>>();
  constructor(private write: (value: T) => Promise<void>, private delay = 50) {}
  submit(value: T): Promise<void> {
    if (this.closed) return Promise.reject(new Error('串口已断开'));
    const result = new Promise<void>((resolve, reject) => {
      const previous = this.pending;
      this.pending = { value, resolve: [...(previous?.resolve ?? []), resolve], reject: [...(previous?.reject ?? []), reject] };
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.timer = null; void this.drain(); }, this.delay);
    });
    this.jobs.add(result);
    void result.then(() => this.jobs.delete(result), () => this.jobs.delete(result));
    return result;
  }
  /** Other serial actions must wait for accepted chain edits to finish first. */
  async settled() { await Promise.all([...this.jobs]); }
  private async drain() {
    if (this.running || this.closed || !this.pending) return;
    this.running = true;
    const job = this.pending;
    this.pending = null;
    try { await this.write(job.value); job.resolve.forEach(resolve => resolve()); }
    catch (error) { job.reject.forEach(reject => reject(error)); this.cancel(error); }
    finally { this.running = false; }
    if (!this.timer) void this.drain();
  }
  cancel(error: unknown = new Error('串口已断开')) {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending?.reject.forEach(reject => reject(error));
    this.pending = null;
  }
}