import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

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

/**
 * Crash-safe JSON file replay store using atomic write-then-rename.
 * Prevents BSC x402 transaction replay across server restarts with zero external database dependencies.
 */
export class FileReplayStore implements ReplayStore {
  private readonly filePath: string;
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;
  private entries: Record<string, number> = {};

  constructor(filePath: string, options?: { defaultTtlMs?: number; maxEntries?: number }) {
    this.filePath = filePath;
    this.defaultTtlMs = options?.defaultTtlMs ?? 24 * 60 * 60 * 1000;
    this.maxEntries = options?.maxEntries ?? 25_000;
    this.load();
  }

  private load(): void {
    if (!existsSync(this.filePath)) {
      this.entries = {};
      return;
    }
    try {
      const raw = JSON.parse(readFileSync(this.filePath, "utf8")) as Record<string, number>;
      this.entries = raw && typeof raw === "object" ? raw : {};
      this.prune(Date.now());
    } catch {
      this.entries = {};
    }
  }

  private prune(now: number): void {
    for (const key of Object.keys(this.entries)) {
      const exp = this.entries[key];
      if (exp === undefined || exp <= now) {
        delete this.entries[key];
      }
    }
  }

  private persist(): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(this.entries, null, 2), "utf8");
    renameSync(tmpPath, this.filePath);
  }

  has(key: string): boolean {
    const normalized = key.toLowerCase();
    const exp = this.entries[normalized];
    if (exp === undefined) return false;
    if (exp <= Date.now()) {
      delete this.entries[normalized];
      this.persist();
      return false;
    }
    return true;
  }

  consume(key: string, ttlMs?: number): void {
    const now = Date.now();
    this.prune(now);
    const keys = Object.keys(this.entries);
    if (keys.length >= this.maxEntries) {
      const oldest = keys[0];
      if (oldest !== undefined) delete this.entries[oldest];
    }
    this.entries[key.toLowerCase()] = now + (ttlMs ?? this.defaultTtlMs);
    this.persist();
  }

  size(): number {
    this.prune(Date.now());
    return Object.keys(this.entries).length;
  }
}
