export interface ReplayStore {
  has(key: string): boolean;
  consume(key: string, ttlMs?: number): void;
  size(): number;
}

export class InMemoryReplayStore implements ReplayStore {
  private readonly entries = new Map<string, number>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;

  constructor(options?: { maxEntries?: number; defaultTtlMs?: number }) {
    this.maxEntries = options?.maxEntries ?? 10_000;
    this.defaultTtlMs = options?.defaultTtlMs ?? 24 * 60 * 60 * 1000;
  }

  private prune(now: number): void {
    for (const [key, expiresAt] of this.entries) {
      if (expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }

  has(key: string): boolean {
    const normalized = key.toLowerCase();
    const exp = this.entries.get(normalized);
    if (exp === undefined) return false;
    if (exp <= Date.now()) {
      this.entries.delete(normalized);
      return false;
    }
    return true;
  }

  consume(key: string, ttlMs?: number): void {
    const now = Date.now();
    if (this.entries.size >= this.maxEntries) {
      this.prune(now);
    }
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key.toLowerCase(), now + (ttlMs ?? this.defaultTtlMs));
  }

  size(): number {
    this.prune(Date.now());
    return this.entries.size;
  }
}
