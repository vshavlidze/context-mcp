/**
 * Cache Layer Tests
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LRUCache, ContextCache, CacheConfig } from '../../src/core/cache.js';

describe('LRUCache', () => {
  let cache: LRUCache<string>;

  beforeEach(() => {
    cache = new LRUCache<string>({
      maxSize: 1024,
      defaultTTL: 1000,
      cleanupInterval: 10000,
    });
  });

  afterEach(() => {
    cache.stop();
  });

  describe('Basic Operations', () => {
    it('should set and get values', () => {
      cache.set('key1', 'value1');
      expect(cache.get('key1')).toBe('value1');
    });

    it('should return null for missing keys', () => {
      expect(cache.get('nonexistent')).toBeNull();
    });

    it('should check if key exists', () => {
      cache.set('key1', 'value1');
      expect(cache.has('key1')).toBe(true);
      expect(cache.has('nonexistent')).toBe(false);
    });

    it('should delete entries', () => {
      cache.set('key1', 'value1');
      expect(cache.delete('key1')).toBe(true);
      expect(cache.get('key1')).toBeNull();
      expect(cache.delete('nonexistent')).toBe(false);
    });

    it('should clear all entries', () => {
      cache.set('key1', 'value1');
      cache.set('key2', 'value2');
      cache.clear();
      expect(cache.get('key1')).toBeNull();
      expect(cache.get('key2')).toBeNull();
    });
  });

  describe('TTL Expiration', () => {
    it('should expire entries after TTL', async () => {
      const shortCache = new LRUCache<string>({
        maxSize: 1024,
        defaultTTL: 50,
        cleanupInterval: 10000,
      });

      shortCache.set('key1', 'value1');
      expect(shortCache.get('key1')).toBe('value1');

      await new Promise(resolve => setTimeout(resolve, 100));

      expect(shortCache.get('key1')).toBeNull();
      shortCache.stop();
    });

    it('should allow custom TTL per entry', async () => {
      cache.set('short', 'value', 50);
      cache.set('long', 'value', 5000);

      await new Promise(resolve => setTimeout(resolve, 100));

      expect(cache.get('short')).toBeNull();
      expect(cache.get('long')).toBe('value');
    });

    it('should report correct has() for expired entries', async () => {
      const shortCache = new LRUCache<string>({
        maxSize: 1024,
        defaultTTL: 50,
        cleanupInterval: 10000,
      });

      shortCache.set('key1', 'value1');
      expect(shortCache.has('key1')).toBe(true);

      await new Promise(resolve => setTimeout(resolve, 100));

      expect(shortCache.has('key1')).toBe(false);
      shortCache.stop();
    });
  });

  describe('LRU Eviction', () => {
    it('should evict least recently used entries when full', () => {
      const smallCache = new LRUCache<string>({
        maxSize: 100,
        defaultTTL: 60000,
        cleanupInterval: 10000,
      });

      // Fill cache with entries
      for (let i = 0; i < 10; i++) {
        smallCache.set(`key${i}`, 'x'.repeat(20));
      }

      // First entries should be evicted
      expect(smallCache.get('key0')).toBeNull();
      expect(smallCache.get('key1')).toBeNull();

      // Later entries should still exist
      expect(smallCache.get('key9')).not.toBeNull();

      smallCache.stop();
    });

    it('should update LRU order on access', () => {
      const smallCache = new LRUCache<string>({
        maxSize: 140, // Enough for ~2 entries of 64 bytes each
        defaultTTL: 60000,
        cleanupInterval: 10000,
      });

      smallCache.set('key1', 'x'.repeat(30)); // ~64 bytes (32 chars * 2 for UTF-16)
      smallCache.set('key2', 'x'.repeat(30));

      // Access key1 to make it recently used
      smallCache.get('key1');

      // Add another entry to trigger eviction
      smallCache.set('key3', 'x'.repeat(30));

      // key2 should be evicted (LRU), key1 should remain (because it was accessed)
      expect(smallCache.get('key1')).not.toBeNull();
      expect(smallCache.get('key2')).toBeNull();

      smallCache.stop();
    });
  });

  describe('Statistics', () => {
    it('should track hits and misses', () => {
      cache.set('key1', 'value1');

      cache.get('key1'); // hit
      cache.get('key1'); // hit
      cache.get('nonexistent'); // miss

      const stats = cache.getStats();
      expect(stats.hits).toBe(2);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBeCloseTo(0.667, 2);
    });

    it('should track size and entry count', () => {
      cache.set('key1', 'value1');
      cache.set('key2', 'value2');

      const stats = cache.getStats();
      expect(stats.entryCount).toBe(2);
      expect(stats.size).toBeGreaterThan(0);
    });
  });

  describe('Pattern Invalidation', () => {
    it('should invalidate entries matching pattern', () => {
      cache.set('user:1', 'data1');
      cache.set('user:2', 'data2');
      cache.set('product:1', 'data3');

      const count = cache.invalidatePattern(/^user:/);
      expect(count).toBe(2);
      expect(cache.get('user:1')).toBeNull();
      expect(cache.get('user:2')).toBeNull();
      expect(cache.get('product:1')).toBe('data3');
    });
  });

  describe('getOrCompute', () => {
    it('should return cached value if exists', async () => {
      cache.set('key1', 'cached');

      const compute = vi.fn().mockResolvedValue('computed');
      const result = await cache.getOrCompute('key1', compute);

      expect(result).toBe('cached');
      expect(compute).not.toHaveBeenCalled();
    });

    it('should compute and cache value if not exists', async () => {
      const compute = vi.fn().mockResolvedValue('computed');
      const result = await cache.getOrCompute('key1', compute);

      expect(result).toBe('computed');
      expect(compute).toHaveBeenCalledTimes(1);
      expect(cache.get('key1')).toBe('computed');
    });

    it('should work synchronously with getOrComputeSync', () => {
      const compute = vi.fn().mockReturnValue('computed');
      const result = cache.getOrComputeSync('key1', compute);

      expect(result).toBe('computed');
      expect(compute).toHaveBeenCalledTimes(1);

      // Second call should use cache
      const result2 = cache.getOrComputeSync('key1', compute);
      expect(result2).toBe('computed');
      expect(compute).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cache Warming', () => {
    it('should warm cache with provided items', () => {
      cache.warmup([
        { key: 'key1', value: 'value1' },
        { key: 'key2', value: 'value2' },
        { key: 'key3', value: 'value3', ttl: 5000 },
      ]);

      expect(cache.get('key1')).toBe('value1');
      expect(cache.get('key2')).toBe('value2');
      expect(cache.get('key3')).toBe('value3');
    });

    it('should respect warmupEnabled config', () => {
      const disabledCache = new LRUCache<string>({
        maxSize: 1024,
        defaultTTL: 1000,
        cleanupInterval: 10000,
        warmupEnabled: false,
      });

      disabledCache.warmup([
        { key: 'key1', value: 'value1' },
      ]);

      expect(disabledCache.get('key1')).toBeNull();
      disabledCache.stop();
    });
  });
});

describe('ContextCache', () => {
  let contextCache: ContextCache;

  beforeEach(() => {
    contextCache = new ContextCache();
  });

  afterEach(() => {
    contextCache.stop();
  });

  describe('Query Cache', () => {
    it('should cache and retrieve queries', () => {
      const result = { entries: [], totalCount: 0 };
      contextCache.setCachedQuery('level:CORE', result);

      expect(contextCache.getCachedQuery('level:CORE')).toEqual(result);
      expect(contextCache.getCachedQuery('nonexistent')).toBeNull();
    });
  });

  describe('Snapshot Cache', () => {
    it('should cache and retrieve snapshots', () => {
      const snapshot = { version: 1, data: 'test' };
      contextCache.setCachedSnapshot(snapshot);

      expect(contextCache.getCachedSnapshot()).toEqual(snapshot);
    });

    it('should support custom TTL', () => {
      const snapshot = { version: 1, data: 'test' };
      contextCache.setCachedSnapshot(snapshot, 60000);

      expect(contextCache.getCachedSnapshot()).toEqual(snapshot);
    });
  });

  describe('Search Cache', () => {
    it('should cache and retrieve search results', () => {
      const results = { entries: [], totalCount: 0 };
      contextCache.setCachedSearch('test query', results);

      expect(contextCache.getCachedSearch('test query')).toEqual(results);
      expect(contextCache.getCachedSearch('TEST QUERY')).toEqual(results); // Case insensitive
    });
  });

  describe('Invalidation', () => {
    it('should invalidate all caches', () => {
      contextCache.setCachedQuery('query', { test: true });
      contextCache.setCachedSnapshot({ version: 1 });
      contextCache.setCachedSearch('search', { results: [] });

      contextCache.invalidateAll();

      expect(contextCache.getCachedQuery('query')).toBeNull();
      expect(contextCache.getCachedSnapshot()).toBeNull();
      expect(contextCache.getCachedSearch('search')).toBeNull();
    });

    it('should invalidate queries only', () => {
      contextCache.setCachedQuery('query', { test: true });
      contextCache.setCachedSnapshot({ version: 1 });

      contextCache.invalidateQueries();

      expect(contextCache.getCachedQuery('query')).toBeNull();
      expect(contextCache.getCachedSnapshot()).toEqual({ version: 1 });
    });

    it('should invalidate snapshot only', () => {
      contextCache.setCachedQuery('query', { test: true });
      contextCache.setCachedSnapshot({ version: 1 });

      contextCache.invalidateSnapshot();

      expect(contextCache.getCachedQuery('query')).toEqual({ test: true });
      expect(contextCache.getCachedSnapshot()).toBeNull();
    });

    it('should invalidate search only', () => {
      contextCache.setCachedSearch('search', { results: [] });
      contextCache.setCachedSnapshot({ version: 1 });

      contextCache.invalidateSearch();

      expect(contextCache.getCachedSearch('search')).toBeNull();
      expect(contextCache.getCachedSnapshot()).toEqual({ version: 1 });
    });
  });

  describe('Statistics', () => {
    it('should return stats for all caches', () => {
      contextCache.setCachedQuery('q1', {});
      contextCache.getCachedQuery('q1'); // hit
      contextCache.getCachedQuery('q2'); // miss

      const stats = contextCache.getStats();

      expect(stats.query).toBeDefined();
      expect(stats.snapshot).toBeDefined();
      expect(stats.search).toBeDefined();
      expect(stats.query.hits).toBe(1);
      expect(stats.query.misses).toBe(1);
    });
  });
});
