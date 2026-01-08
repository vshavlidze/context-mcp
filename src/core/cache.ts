/**
 * Intelligent Caching Layer
 *
 * OPTIMIZATIONS:
 * 1. LRU Cache for frequent queries
 * 2. TTL-based invalidation
 * 3. Smart cache warming
 * 4. Memory-efficient storage
 */

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  accessCount: number;
  lastAccessed: number;
  size: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  size: number;
  entryCount: number;
  hitRate: number;
}

export interface CacheConfig {
  maxSize: number;          // Max memory in bytes
  defaultTTL: number;       // Default TTL in ms
  cleanupInterval: number;  // Cleanup interval in ms
  warmupEnabled: boolean;   // Enable cache warming
}

const DEFAULT_CONFIG: CacheConfig = {
  maxSize: 10 * 1024 * 1024, // 10MB
  defaultTTL: 5 * 60 * 1000,  // 5 minutes
  cleanupInterval: 60 * 1000, // 1 minute
  warmupEnabled: true,
};

export class LRUCache<T> {
  private cache = new Map<string, CacheEntry<T>>();
  private config: CacheConfig;
  private stats = { hits: 0, misses: 0 };
  private currentSize = 0;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(config: Partial<CacheConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.startCleanup();
  }

  /**
   * Get value from cache
   */
  get(key: string): T | null {
    const entry = this.cache.get(key);

    if (!entry) {
      this.stats.misses++;
      return null;
    }

    // Check expiration
    if (Date.now() > entry.expiresAt) {
      this.delete(key);
      this.stats.misses++;
      return null;
    }

    // Update access stats
    entry.accessCount++;
    entry.lastAccessed = Date.now();
    this.stats.hits++;

    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, entry);

    return entry.value;
  }

  /**
   * Set value in cache
   */
  set(key: string, value: T, ttl?: number): void {
    const size = this.estimateSize(value);
    const expiresAt = Date.now() + (ttl ?? this.config.defaultTTL);

    // Remove existing entry if present
    if (this.cache.has(key)) {
      this.delete(key);
    }

    // Evict if necessary
    while (this.currentSize + size > this.config.maxSize && this.cache.size > 0) {
      this.evictLRU();
    }

    const entry: CacheEntry<T> = {
      value,
      expiresAt,
      accessCount: 1,
      lastAccessed: Date.now(),
      size,
    };

    this.cache.set(key, entry);
    this.currentSize += size;
  }

  /**
   * Check if key exists and is valid
   */
  has(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      this.delete(key);
      return false;
    }
    return true;
  }

  /**
   * Delete entry from cache
   */
  delete(key: string): boolean {
    const entry = this.cache.get(key);
    if (entry) {
      this.currentSize -= entry.size;
      return this.cache.delete(key);
    }
    return false;
  }

  /**
   * Clear all entries
   */
  clear(): void {
    this.cache.clear();
    this.currentSize = 0;
  }

  /**
   * Invalidate entries matching pattern
   */
  invalidatePattern(pattern: RegExp): number {
    let count = 0;
    for (const key of this.cache.keys()) {
      if (pattern.test(key)) {
        this.delete(key);
        count++;
      }
    }
    return count;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const total = this.stats.hits + this.stats.misses;
    return {
      hits: this.stats.hits,
      misses: this.stats.misses,
      size: this.currentSize,
      entryCount: this.cache.size,
      hitRate: total > 0 ? this.stats.hits / total : 0,
    };
  }

  /**
   * Get or compute value
   */
  async getOrCompute(key: string, compute: () => Promise<T>, ttl?: number): Promise<T> {
    const cached = this.get(key);
    if (cached !== null) {
      return cached;
    }

    const value = await compute();
    this.set(key, value, ttl);
    return value;
  }

  /**
   * Get or compute value (sync version)
   */
  getOrComputeSync(key: string, compute: () => T, ttl?: number): T {
    const cached = this.get(key);
    if (cached !== null) {
      return cached;
    }

    const value = compute();
    this.set(key, value, ttl);
    return value;
  }

  /**
   * Warm cache with frequently accessed items
   */
  warmup(items: Array<{ key: string; value: T; ttl?: number }>): void {
    if (!this.config.warmupEnabled) return;

    for (const item of items) {
      this.set(item.key, item.value, item.ttl);
    }
  }

  /**
   * Stop the cache (cleanup timer)
   */
  stop(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  // ============ Private Methods ============

  private evictLRU(): void {
    // Find least recently used entry
    let lruKey: string | null = null;
    let lruTime = Infinity;

    for (const [key, entry] of this.cache) {
      if (entry.lastAccessed < lruTime) {
        lruTime = entry.lastAccessed;
        lruKey = key;
      }
    }

    if (lruKey) {
      this.delete(lruKey);
    }
  }

  private startCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpired();
    }, this.config.cleanupInterval);

    // Don't keep process alive just for cleanup
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache) {
      if (now > entry.expiresAt) {
        this.delete(key);
      }
    }
  }

  private estimateSize(value: T): number {
    // Rough estimation based on JSON size
    try {
      return JSON.stringify(value).length * 2; // UTF-16
    } catch {
      return 1024; // Default 1KB for non-serializable
    }
  }
}

/**
 * Specialized cache for context queries
 */
export class ContextCache {
  private queryCache: LRUCache<any>;
  private snapshotCache: LRUCache<any>;
  private searchCache: LRUCache<any>;

  constructor() {
    this.queryCache = new LRUCache({
      maxSize: 5 * 1024 * 1024, // 5MB
      defaultTTL: 60 * 1000,    // 1 minute
    });

    this.snapshotCache = new LRUCache({
      maxSize: 1 * 1024 * 1024, // 1MB
      defaultTTL: 5 * 60 * 1000, // 5 minutes
    });

    this.searchCache = new LRUCache({
      maxSize: 2 * 1024 * 1024, // 2MB
      defaultTTL: 30 * 1000,    // 30 seconds
    });
  }

  // Query cache
  getCachedQuery(queryKey: string): any | null {
    return this.queryCache.get(`query:${queryKey}`);
  }

  setCachedQuery(queryKey: string, result: any): void {
    this.queryCache.set(`query:${queryKey}`, result);
  }

  // Snapshot cache
  getCachedSnapshot(): any | null {
    return this.snapshotCache.get('core-snapshot');
  }

  setCachedSnapshot(snapshot: any, ttl?: number): void {
    this.snapshotCache.set('core-snapshot', snapshot, ttl);
  }

  // Search cache
  getCachedSearch(query: string): any | null {
    return this.searchCache.get(`search:${query.toLowerCase()}`);
  }

  setCachedSearch(query: string, results: any): void {
    this.searchCache.set(`search:${query.toLowerCase()}`, results);
  }

  // Invalidation
  invalidateAll(): void {
    this.queryCache.clear();
    this.snapshotCache.clear();
    this.searchCache.clear();
  }

  invalidateQueries(): void {
    this.queryCache.clear();
  }

  invalidateSnapshot(): void {
    this.snapshotCache.clear();
  }

  invalidateSearch(): void {
    this.searchCache.clear();
  }

  // Stats
  getStats(): {
    query: CacheStats;
    snapshot: CacheStats;
    search: CacheStats;
  } {
    return {
      query: this.queryCache.getStats(),
      snapshot: this.snapshotCache.getStats(),
      search: this.searchCache.getStats(),
    };
  }

  stop(): void {
    this.queryCache.stop();
    this.snapshotCache.stop();
    this.searchCache.stop();
  }
}
