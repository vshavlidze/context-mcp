/**
 * Unit tests for utility helpers
 */

import { describe, it, expect } from 'vitest';
import {
  generateId,
  estimateTokens,
  compressText,
  extractKeywords,
  textSimilarity,
  formatContextForLLM,
  parseTimeReference,
  truncate,
} from '../../src/utils/helpers.js';

describe('helpers', () => {
  describe('generateId', () => {
    it('should generate a unique 16-character hex string', () => {
      const id = generateId();
      expect(id).toHaveLength(16);
      expect(/^[0-9a-f]+$/.test(id)).toBe(true);
    });

    it('should generate unique IDs', () => {
      const ids = new Set(Array.from({ length: 100 }, () => generateId()));
      expect(ids.size).toBe(100);
    });
  });

  describe('estimateTokens', () => {
    it('should estimate tokens based on character count', () => {
      expect(estimateTokens('')).toBe(0);
      expect(estimateTokens('hello')).toBe(2); // 5 chars / 4 = 1.25 -> 2
      expect(estimateTokens('hello world')).toBe(3); // 11 chars / 4 = 2.75 -> 3
    });

    it('should handle long text', () => {
      const longText = 'a'.repeat(1000);
      expect(estimateTokens(longText)).toBe(250);
    });
  });

  describe('compressText', () => {
    it('should return original text if under token limit', () => {
      const text = 'Short text.';
      expect(compressText(text, 100)).toBe(text);
    });

    it('should compress long text', () => {
      const text = 'First sentence. Second sentence. Third sentence. Fourth sentence. Fifth sentence.';
      const compressed = compressText(text, 10);
      expect(compressed.length).toBeLessThan(text.length);
    });

    it('should keep first and last sentences', () => {
      const text = 'First sentence. Middle stuff here. Last sentence.';
      const compressed = compressText(text, 15);
      expect(compressed).toContain('First sentence');
    });

    it('should prioritize sentences with key words', () => {
      const text = 'Normal sentence. This is critical information. Another sentence. Final point.';
      const compressed = compressText(text, 20);
      expect(compressed).toContain('critical');
    });
  });

  describe('extractKeywords', () => {
    it('should extract keywords from text', () => {
      const keywords = extractKeywords('The quick brown fox jumps over the lazy dog');
      expect(keywords).toContain('quick');
      expect(keywords).toContain('brown');
      expect(keywords).toContain('jumps');
    });

    it('should filter out stop words', () => {
      const keywords = extractKeywords('The is a an of the for');
      expect(keywords).toHaveLength(0);
    });

    it('should limit number of keywords', () => {
      const longText = 'word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11';
      const keywords = extractKeywords(longText, 5);
      expect(keywords.length).toBeLessThanOrEqual(5);
    });

    it('should handle empty text', () => {
      expect(extractKeywords('')).toHaveLength(0);
    });

    it('should return keywords sorted by frequency', () => {
      const text = 'apple banana apple cherry apple banana';
      const keywords = extractKeywords(text, 3);
      expect(keywords[0]).toBe('apple');
    });
  });

  describe('textSimilarity', () => {
    it('should return 1 for identical texts', () => {
      const text = 'The quick brown fox';
      expect(textSimilarity(text, text)).toBeGreaterThan(0.9);
    });

    it('should return 0 for completely different texts', () => {
      expect(textSimilarity('apple orange banana', 'car bike train')).toBe(0);
    });

    it('should return partial similarity for overlapping texts', () => {
      const similarity = textSimilarity(
        'JavaScript programming language',
        'Python programming language'
      );
      expect(similarity).toBeGreaterThan(0);
      expect(similarity).toBeLessThan(1);
    });

    it('should handle empty texts', () => {
      expect(textSimilarity('', 'some text')).toBe(0);
      expect(textSimilarity('some text', '')).toBe(0);
    });
  });

  describe('formatContextForLLM', () => {
    it('should format sections as markdown', () => {
      const result = formatContextForLLM('Test Title', [
        { heading: 'Section 1', content: 'Content 1' },
        { heading: 'Section 2', content: 'Content 2' },
      ]);

      expect(result).toContain('## Test Title');
      expect(result).toContain('### Section 1');
      expect(result).toContain('Content 1');
      expect(result).toContain('### Section 2');
      expect(result).toContain('Content 2');
    });

    it('should skip empty sections', () => {
      const result = formatContextForLLM('Title', [
        { heading: 'Empty', content: '' },
        { heading: 'Filled', content: 'Has content' },
      ]);

      expect(result).not.toContain('### Empty');
      expect(result).toContain('### Filled');
    });
  });

  describe('parseTimeReference', () => {
    it('should parse "X minutes ago"', () => {
      const result = parseTimeReference('5 minutes ago');
      expect(result).toBeDefined();
      expect(Date.now() - result!).toBeCloseTo(5 * 60 * 1000, -3);
    });

    it('should parse "X hours ago"', () => {
      const result = parseTimeReference('2 hours ago');
      expect(result).toBeDefined();
      expect(Date.now() - result!).toBeCloseTo(2 * 60 * 60 * 1000, -3);
    });

    it('should parse "X days ago"', () => {
      const result = parseTimeReference('3 days ago');
      expect(result).toBeDefined();
      expect(Date.now() - result!).toBeCloseTo(3 * 24 * 60 * 60 * 1000, -3);
    });

    it('should parse "last week"', () => {
      const result = parseTimeReference('last week');
      expect(result).toBeDefined();
      expect(Date.now() - result!).toBeCloseTo(7 * 24 * 60 * 60 * 1000, -3);
    });

    it('should parse "today"', () => {
      const result = parseTimeReference('today');
      expect(result).toBeDefined();
    });

    it('should return null for invalid input', () => {
      expect(parseTimeReference('invalid')).toBeNull();
      expect(parseTimeReference('')).toBeNull();
    });
  });

  describe('truncate', () => {
    it('should not truncate short text', () => {
      expect(truncate('short', 10)).toBe('short');
    });

    it('should truncate long text with ellipsis', () => {
      expect(truncate('This is a long text', 10)).toBe('This is...');
    });

    it('should handle exact length', () => {
      expect(truncate('exact', 5)).toBe('exact');
    });
  });
});
