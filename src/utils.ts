export class Queue<T> {
  private inbox: T[] = [];
  private outbox: T[] = [];

  enqueue(item: T): void {
    this.inbox.push(item);
  }

  dequeue(): T | undefined {
    if (this.outbox.length === 0) {
      while (this.inbox.length > 0) {
        this.outbox.push(this.inbox.pop()!);
      }
    }
    return this.outbox.pop();
  }

  peek(): T | undefined {
    if (this.outbox.length === 0) {
      while (this.inbox.length > 0) {
        this.outbox.push(this.inbox.pop()!);
      }
    }
    return this.outbox[this.outbox.length - 1];
  }

  isEmpty(): boolean {
    return this.inbox.length === 0 && this.outbox.length === 0;
  }

  size(): number {
    return this.inbox.length + this.outbox.length;
  }
}

type Waiter<T> = {
  resolve: (item: T) => void;
  reject: (err: Error) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
};

export class AsyncSet<T> {
  private _set = new Set<T>();
  private _waiters = new Queue<Waiter<T>>();

  add(item: T): void {
    while (true) {
      const waiter = this._waiters.dequeue();
      if (!waiter) {
        this._set.add(item);
        return;
      }

      // skip aborted waiters
      if (waiter.signal?.aborted) {
        continue;
      }

      // first live waiter gets the item
      waiter.resolve(item);
      return;
    }
  }

  popAny(signal?: AbortSignal): Promise<T> {
    if (this._set.size > 0) {
      const it = this._set.values().next().value!;
      this._set.delete(it);
      return Promise.resolve(it);
    }

    // otherwise enqueue a waiter
    return new Promise<T>((resolve, reject) => {
      const waiter: Waiter<T> = { resolve, reject, signal };

      if (signal) {
        waiter.onAbort = () => {
          const temp: Waiter<T>[] = [];
          while (!this._waiters.isEmpty()) {
            const w = this._waiters.dequeue()!;
            if (w !== waiter) temp.push(w);
          }
          temp.forEach((w) => this._waiters.enqueue(w));

          reject(new Error("Operation aborted"));
        };

        if (signal.aborted) {
          waiter.onAbort();
          return;
        }

        signal.addEventListener("abort", waiter.onAbort);
      }

      this._waiters.enqueue(waiter);
    });
  }

  has(item: T): boolean {
    return this._set.has(item);
  }

  delete(item: T): boolean {
    return this._set.delete(item);
  }

  clear(rejectWaiters = true): void {
    this._set.clear();

    if (rejectWaiters) {
      while (!this._waiters.isEmpty()) {
        const w = this._waiters.dequeue()!;

        if (w.signal && w.onAbort) {
          w.signal.removeEventListener("abort", w.onAbort);
        }

        w.reject(new Error("AsyncSet cleared"));
      }
    }
  }

  get size(): number {
    return this._set.size;
  }

  get set(): Set<T> {
    return this._set;
  }
}
