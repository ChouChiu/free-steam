export interface TtlLruOptions<V> {
  max?: number;
  maxSize?: number;
  sizeCalculation?: (value: V) => number;
  ttl?: number;
}

interface CacheEntry<V> {
  value: V;
  size: number;
  expiresAt: number;
}

export class TtlLruCache<K, V> {
  private readonly map = new Map<K, CacheEntry<V>>();
  private readonly max: number;
  private readonly maxSize: number;
  private readonly sizeCalculation?: (value: V) => number;
  private readonly ttl: number;
  private totalSize = 0;

  constructor(options: TtlLruOptions<V> = {}) {
    this.max = options.max ?? Number.POSITIVE_INFINITY;
    this.maxSize = options.maxSize ?? Number.POSITIVE_INFINITY;
    this.sizeCalculation = options.sizeCalculation;
    this.ttl = options.ttl ?? 0;
  }

  get size(): number {
    return this.map.size;
  }

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.deleteEntry(key, entry);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  has(key: K): boolean {
    const entry = this.map.get(key);
    if (!entry) return false;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.deleteEntry(key, entry);
      return false;
    }
    return true;
  }

  set(key: K, value: V): this {
    const itemSize = this.sizeCalculation
      ? Math.max(1, this.sizeCalculation(value))
      : 1;
    if (itemSize > this.maxSize) {
      this.delete(key);
      return this;
    }

    const existing = this.map.get(key);
    if (existing) this.deleteEntry(key, existing);

    const expiresAt = this.ttl > 0 ? Date.now() + this.ttl : 0;
    this.map.set(key, { value, size: itemSize, expiresAt });
    this.totalSize += itemSize;
    this.evictIfNeeded();
    return this;
  }

  delete(key: K): boolean {
    const entry = this.map.get(key);
    if (!entry) return false;
    this.deleteEntry(key, entry);
    return true;
  }

  clear(): void {
    this.map.clear();
    this.totalSize = 0;
  }

  pruneExpired(now = Date.now()): void {
    if (this.ttl <= 0) return;
    for (const [key, entry] of this.map) {
      if (entry.expiresAt <= now) this.deleteEntry(key, entry);
    }
  }

  private deleteEntry(key: K, entry: CacheEntry<V>): void {
    this.map.delete(key);
    this.totalSize -= entry.size;
  }

  private evictIfNeeded(): void {
    if (this.ttl > 0) {
      const now = Date.now();
      for (const [key, entry] of this.map) {
        if (entry.expiresAt > now) break;
        this.deleteEntry(key, entry);
      }
    }
    while (this.map.size > this.max || this.totalSize > this.maxSize) {
      const oldest = this.map.entries().next().value;
      if (!oldest) break;
      this.deleteEntry(oldest[0], oldest[1]);
    }
  }
}
