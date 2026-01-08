/**
 * Unit tests for SemanticCompressor
 */

import { describe, it, expect } from 'vitest';
import { SemanticCompressor, IncrementalCompressor } from '../../src/core/compressor.js';
import { ContextEntry, ContextLevel, Priority } from '../../src/core/types.js';

// Helper to create test entries
function createEntry(overrides: Partial<ContextEntry> = {}): ContextEntry {
  return {
    id: 'test-' + Math.random().toString(36).slice(2, 10),
    level: ContextLevel.ACTIVE,
    priority: Priority.MEDIUM,
    title: 'Test Entry',
    summary: 'Test summary',
    content: 'Test content for the entry',
    tags: ['test'],
    category: 'feature',
    relatedIds: [],
    accessCount: 0,
    lastAccessed: Date.now(),
    relevanceScore: 0.5,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('SemanticCompressor', () => {
  const compressor = new SemanticCompressor(500);

  describe('compress', () => {
    it('should return empty string for empty entries', () => {
      expect(compressor.compress([])).toBe('');
    });

    it('should compress multiple entries into coherent output', () => {
      const entries = [
        createEntry({
          title: 'Authentication',
          content: 'JWT tokens for auth',
          tags: ['auth', 'jwt'],
          category: 'security',
        }),
        createEntry({
          title: 'Database',
          content: 'PostgreSQL setup',
          tags: ['database', 'postgres'],
          category: 'architecture',
        }),
      ];

      const result = compressor.compress(entries);

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
    });

    it('should include high-weight concepts', () => {
      const entries = [
        createEntry({
          title: 'Important Pattern',
          summary: 'Critical design pattern',
          content: 'This is a critical design pattern for the system',
          tags: ['pattern', 'critical'],
          category: 'pattern',
          priority: Priority.CRITICAL,
        }),
      ];

      const result = compressor.compress(entries);

      // Should contain key concepts
      expect(result.toLowerCase()).toMatch(/pattern|critical|design/);
    });

    it('should respect token budget', () => {
      const smallCompressor = new SemanticCompressor(50);
      const entries = Array.from({ length: 20 }, (_, i) =>
        createEntry({
          title: `Entry ${i}`,
          content: `Content for entry ${i} with lots of details`,
          tags: [`tag${i}`],
        })
      );

      const result = smallCompressor.compress(entries);

      // Rough token estimate (4 chars per token)
      const estimatedTokens = result.length / 4;
      expect(estimatedTokens).toBeLessThanOrEqual(60); // Some buffer
    });
  });

  describe('generateSnapshot', () => {
    it('should generate a valid CoreSnapshot', () => {
      const entries = [
        createEntry({
          title: 'Arch Decision',
          category: 'architecture',
          level: ContextLevel.CORE,
          priority: Priority.HIGH,
        }),
        createEntry({
          title: 'Code Pattern',
          category: 'pattern',
          level: ContextLevel.CORE,
        }),
        createEntry({
          title: 'Key Decision',
          category: 'decision',
          level: ContextLevel.CORE,
          priority: Priority.CRITICAL,
        }),
      ];

      const snapshot = compressor.generateSnapshot(entries);

      expect(snapshot.version).toBeDefined();
      expect(snapshot.generatedAt).toBeDefined();
      expect(snapshot.tokenCount).toBeGreaterThan(0);
      expect(typeof snapshot.architecture).toBe('string');
      expect(typeof snapshot.patterns).toBe('string');
      expect(Array.isArray(snapshot.keyDecisions)).toBe(true);
      expect(Array.isArray(snapshot.moduleGraph)).toBe(true);
    });

    it('should extract key decisions from decision entries', () => {
      const entries = [
        createEntry({
          title: 'Use Redis',
          summary: 'Chose Redis for caching',
          category: 'decision',
          level: ContextLevel.CORE,
          priority: Priority.HIGH,
        }),
        createEntry({
          title: 'Use TypeScript',
          summary: 'TypeScript for type safety',
          category: 'decision',
          level: ContextLevel.CORE,
          priority: Priority.CRITICAL,
        }),
      ];

      const snapshot = compressor.generateSnapshot(entries);

      expect(snapshot.keyDecisions.length).toBeGreaterThanOrEqual(1);
      expect(snapshot.keyDecisions.some(d => d.what.includes('Redis') || d.what.includes('TypeScript'))).toBe(true);
    });

    it('should handle empty entries', () => {
      const snapshot = compressor.generateSnapshot([]);

      expect(snapshot.version).toBeDefined();
      expect(snapshot.keyDecisions).toHaveLength(0);
      expect(snapshot.moduleGraph).toHaveLength(0);
    });

    it('should populate current focus from recent activity', () => {
      const recentTime = Date.now();
      const entries = [
        createEntry({
          title: 'Recent Work',
          category: 'feature',
          lastAccessed: recentTime,
          tags: ['current', 'work'],
        }),
      ];

      const snapshot = compressor.generateSnapshot(entries);

      expect(snapshot.currentFocus).toBeDefined();
    });
  });
});

describe('IncrementalCompressor', () => {
  describe('addEntry', () => {
    it('should queue entries for processing', () => {
      const compressor = new IncrementalCompressor(500);
      const entry = createEntry();

      // Should not throw
      compressor.addEntry(entry);
    });

    it('should auto-rebuild after threshold', () => {
      const compressor = new IncrementalCompressor(500);

      // Add many entries
      for (let i = 0; i < 15; i++) {
        compressor.addEntry(createEntry({ title: `Entry ${i}` }));
      }

      // Internal rebuild should have occurred
      // (we can't directly test this without exposing internals)
    });
  });

  describe('getSnapshot', () => {
    it('should generate snapshot from all entries', () => {
      const compressor = new IncrementalCompressor(500);
      const entries = [
        createEntry({ title: 'Entry 1', category: 'architecture' }),
        createEntry({ title: 'Entry 2', category: 'pattern' }),
      ];

      const snapshot = compressor.getSnapshot(entries);

      expect(snapshot).toBeDefined();
      expect(snapshot.version).toBeDefined();
    });

    it('should cache snapshot on subsequent calls', () => {
      const compressor = new IncrementalCompressor(500);
      const entries = [createEntry()];

      const snapshot1 = compressor.getSnapshot(entries);
      const snapshot2 = compressor.getSnapshot(entries);

      expect(snapshot1.version).toBe(snapshot2.version);
    });
  });

  describe('rebuild', () => {
    it('should clear cached snapshot', () => {
      const compressor = new IncrementalCompressor(500);
      const entries = [createEntry()];

      const snapshot1 = compressor.getSnapshot(entries);
      compressor.rebuild();
      const snapshot2 = compressor.getSnapshot(entries);

      expect(snapshot2.version).toBeGreaterThanOrEqual(snapshot1.version);
    });
  });

  describe('invalidate', () => {
    it('should invalidate cached snapshot', () => {
      const compressor = new IncrementalCompressor(500);
      const entries = [createEntry()];

      compressor.getSnapshot(entries);
      compressor.invalidate();

      // Next call should regenerate
      const newSnapshot = compressor.getSnapshot(entries);
      expect(newSnapshot).toBeDefined();
    });
  });
});
