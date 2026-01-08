/**
 * Unit tests for RelevanceScorer
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { RelevanceScorer, AdaptiveRelevance } from '../../src/core/relevance.js';
import { ContextEntry, ContextLevel, Priority, SessionContext } from '../../src/core/types.js';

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

describe('RelevanceScorer', () => {
  let scorer: RelevanceScorer;

  beforeEach(() => {
    scorer = new RelevanceScorer();
  });

  describe('calculateScore', () => {
    it('should return a score between 0 and 1', () => {
      const entry = createEntry();
      const score = scorer.calculateScore(entry);

      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    });

    it('should give higher scores to CRITICAL priority entries', () => {
      const critical = createEntry({ priority: Priority.CRITICAL });
      const low = createEntry({ priority: Priority.LOW });

      const criticalScore = scorer.calculateScore(critical);
      const lowScore = scorer.calculateScore(low);

      expect(criticalScore).toBeGreaterThan(lowScore);
    });

    it('should give higher scores to CORE level entries', () => {
      const core = createEntry({ level: ContextLevel.CORE });
      const archive = createEntry({ level: ContextLevel.ARCHIVE });

      const coreScore = scorer.calculateScore(core);
      const archiveScore = scorer.calculateScore(archive);

      expect(coreScore).toBeGreaterThan(archiveScore);
    });

    it('should give higher scores to recently accessed entries', () => {
      const recent = createEntry({ lastAccessed: Date.now() });
      const old = createEntry({ lastAccessed: Date.now() - 7 * 24 * 60 * 60 * 1000 }); // 1 week ago

      const recentScore = scorer.calculateScore(recent);
      const oldScore = scorer.calculateScore(old);

      expect(recentScore).toBeGreaterThan(oldScore);
    });
  });

  describe('recordAccess', () => {
    it('should track access for frequency scoring', () => {
      const entry = createEntry();

      // Record multiple accesses
      scorer.recordAccess(entry.id);
      scorer.recordAccess(entry.id);
      scorer.recordAccess(entry.id);

      // Frequency factor should increase score
      const factors = scorer.calculateFactors(entry);
      expect(factors.frequency).toBeGreaterThan(0);
    });
  });

  describe('setContext', () => {
    it('should affect context match scoring', () => {
      // Use config category (low popularity 0.5) to ensure context match improves score
      const entry = createEntry({
        category: 'config',
        tags: ['settings', 'env'],
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
      });

      // Calculate context match factor directly - without context uses category popularity (0.5)
      const factorsBefore = scorer.calculateFactors(entry);

      scorer.setContext({
        sessionId: 'test-session',
        startedAt: Date.now(),
        activeModules: ['settings'],
        activeCategories: ['config'],
        recentQueries: ['how to configure settings'],
        loadedEntryIds: new Set(),
        tokenBudget: 5000,
        tokensUsed: 0,
      });

      const factorsAfter = scorer.calculateFactors(entry);

      // Context match factor should increase when context matches
      // Before: 0.5 (category popularity for config)
      // After: should be higher due to category + module match
      expect(factorsAfter.contextMatch).toBeGreaterThan(factorsBefore.contextMatch);
    });
  });

  describe('calculateFactors', () => {
    it('should return all factor values', () => {
      const entry = createEntry();
      const factors = scorer.calculateFactors(entry);

      expect(factors).toHaveProperty('recency');
      expect(factors).toHaveProperty('frequency');
      expect(factors).toHaveProperty('contextMatch');
      expect(factors).toHaveProperty('priorityBoost');
      expect(factors).toHaveProperty('connectionBoost');

      // All should be numbers between 0 and 1
      Object.values(factors).forEach(value => {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      });
    });
  });

  describe('rankEntries', () => {
    it('should return entries sorted by relevance', () => {
      const entries = [
        createEntry({ priority: Priority.LOW, level: ContextLevel.ARCHIVE }),
        createEntry({ priority: Priority.CRITICAL, level: ContextLevel.CORE }),
        createEntry({ priority: Priority.MEDIUM, level: ContextLevel.ACTIVE }),
      ];

      const ranked = scorer.rankEntries(entries);

      expect(ranked[0].priority).toBe(Priority.CRITICAL);
    });

    it('should respect topN limit', () => {
      const entries = Array.from({ length: 10 }, () => createEntry());

      const ranked = scorer.rankEntries(entries, 3);

      expect(ranked).toHaveLength(3);
    });
  });

  describe('selectForCore', () => {
    it('should select entries within token budget', () => {
      const entries = [
        createEntry({ summary: 'Short', priority: Priority.CRITICAL }),
        createEntry({ summary: 'A'.repeat(200), priority: Priority.HIGH }),
        createEntry({ summary: 'B'.repeat(200), priority: Priority.MEDIUM }),
      ];

      const selected = scorer.selectForCore(entries, 100); // ~100 tokens

      expect(selected.length).toBeLessThan(entries.length);
      // Should prioritize higher priority entries
      expect(selected.some(e => e.priority === Priority.CRITICAL)).toBe(true);
    });

    it('should return empty array for zero budget', () => {
      const entries = [createEntry()];
      const selected = scorer.selectForCore(entries, 0);

      expect(selected).toHaveLength(0);
    });
  });

  describe('getRelevantToQuery', () => {
    it('should return entries relevant to query', () => {
      const entries = [
        createEntry({ title: 'Authentication System', tags: ['auth', 'security'] }),
        createEntry({ title: 'Database Schema', tags: ['database', 'postgres'] }),
        createEntry({ title: 'User Management', tags: ['user', 'auth'] }),
      ];

      const relevant = scorer.getRelevantToQuery(entries, 'authentication user', 2);

      expect(relevant).toHaveLength(2);
      expect(relevant.some(e => e.title === 'Authentication System')).toBe(true);
    });

    it('should respect limit parameter', () => {
      const entries = Array.from({ length: 20 }, (_, i) =>
        createEntry({ title: `Entry ${i}` })
      );

      const relevant = scorer.getRelevantToQuery(entries, 'Entry', 5);

      expect(relevant).toHaveLength(5);
    });
  });
});

describe('AdaptiveRelevance', () => {
  let adaptive: AdaptiveRelevance;

  beforeEach(() => {
    adaptive = new AdaptiveRelevance();
  });

  describe('recordFeedback', () => {
    it('should store feedback for entries', () => {
      adaptive.recordFeedback('entry-1', true, 'authentication');
      adaptive.recordFeedback('entry-1', false, 'different context');

      const insights = adaptive.getInsights();
      expect(insights.totalFeedback).toBe(2);
    });
  });

  describe('getAdjustedScore', () => {
    it('should return base score without feedback', () => {
      const entry = createEntry();
      const score = adaptive.getAdjustedScore(entry);

      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    });

    it('should increase score for entries with positive feedback', () => {
      const entry = createEntry();

      const baseLine = adaptive.getAdjustedScore(entry);

      // Record positive feedback
      adaptive.recordFeedback(entry.id, true, 'context1');
      adaptive.recordFeedback(entry.id, true, 'context2');
      adaptive.recordFeedback(entry.id, true, 'context3');

      const adjusted = adaptive.getAdjustedScore(entry);

      expect(adjusted).toBeGreaterThan(baseLine);
    });

    it('should decrease score for entries with negative feedback', () => {
      const entry = createEntry();

      const baseLine = adaptive.getAdjustedScore(entry);

      // Record negative feedback
      adaptive.recordFeedback(entry.id, false, 'context1');
      adaptive.recordFeedback(entry.id, false, 'context2');
      adaptive.recordFeedback(entry.id, false, 'context3');

      const adjusted = adaptive.getAdjustedScore(entry);

      expect(adjusted).toBeLessThan(baseLine);
    });
  });

  describe('getInsights', () => {
    it('should return correct statistics', () => {
      adaptive.recordFeedback('entry-1', true, 'ctx');
      adaptive.recordFeedback('entry-1', true, 'ctx');
      adaptive.recordFeedback('entry-2', false, 'ctx');

      const insights = adaptive.getInsights();

      expect(insights.totalFeedback).toBe(3);
      expect(insights.avgUsefulRatio).toBeCloseTo(2/3, 1);
    });

    it('should identify top useful entries', () => {
      // Entry 1: 100% useful
      adaptive.recordFeedback('entry-1', true, 'ctx');
      adaptive.recordFeedback('entry-1', true, 'ctx');
      adaptive.recordFeedback('entry-1', true, 'ctx');

      // Entry 2: 33% useful
      adaptive.recordFeedback('entry-2', true, 'ctx');
      adaptive.recordFeedback('entry-2', false, 'ctx');
      adaptive.recordFeedback('entry-2', false, 'ctx');

      const insights = adaptive.getInsights();

      expect(insights.topUsefulEntries).toContain('entry-1');
    });

    it('should handle empty feedback', () => {
      const insights = adaptive.getInsights();

      expect(insights.totalFeedback).toBe(0);
      expect(insights.avgUsefulRatio).toBe(0);
      expect(insights.topUsefulEntries).toHaveLength(0);
    });
  });
});
