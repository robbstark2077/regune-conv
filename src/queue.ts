export type Task = { id: string; run: (signal: AbortSignal) => Promise<void> }

/** Очередь с ограничением параллелизма и отменой (в очереди и в процессе). */
export class TaskQueue {
  private q: Task[] = []
  private active = new Map<string, AbortController>()
  constructor(private concurrency = 1) {}
  push(t: Task) { this.q.push(t); this.pump() }
  cancel(id: string) { this.q = this.q.filter(t => t.id !== id); this.active.get(id)?.abort() }
  cancelAll() { this.q = []; this.active.forEach(c => c.abort()) }
  isQueued(id: string) { return this.q.some(t => t.id === id) }
  private pump() {
    while (this.active.size < this.concurrency && this.q.length) {
      const t = this.q.shift()!
      const c = new AbortController()
      this.active.set(t.id, c)
      t.run(c.signal).catch(() => {}).finally(() => { this.active.delete(t.id); this.pump() })
    }
  }
}
