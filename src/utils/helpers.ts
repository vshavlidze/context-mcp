/**
 * Utility functions for Context-MCP
 */

import { randomBytes } from 'crypto';

// Generate unique ID
export function generateId(): string {
  return randomBytes(8).toString('hex');
}

// Estimate token count for text
export function estimateTokens(text: string): number {
  // Average ~4 characters per token for mixed content
  return Math.ceil(text.length / 4);
}

// Compress text while preserving meaning
export function compressText(text: string, maxTokens: number): string {
  const estimated = estimateTokens(text);
  if (estimated <= maxTokens) return text;

  // Strategy: Keep first sentence, key points, last sentence
  const sentences = text.split(/(?<=[.!?])\s+/);
  if (sentences.length <= 3) {
    return text.slice(0, maxTokens * 4);
  }

  const first = sentences[0];
  const last = sentences[sentences.length - 1];
  const middleTokens = maxTokens - estimateTokens(first) - estimateTokens(last);

  if (middleTokens <= 0) {
    return first;
  }

  // Extract key sentences from middle (those with important words)
  const keyWords = ['important', 'critical', 'must', 'should', 'never', 'always', 'key', 'main'];
  const middleSentences = sentences.slice(1, -1);

  const scoredMiddle = middleSentences.map(s => ({
    sentence: s,
    score: keyWords.reduce((score, word) =>
      score + (s.toLowerCase().includes(word) ? 1 : 0), 0)
  })).sort((a, b) => b.score - a.score);

  let result = first;
  let usedTokens = estimateTokens(first);

  for (const { sentence } of scoredMiddle) {
    const sentenceTokens = estimateTokens(sentence);
    if (usedTokens + sentenceTokens + estimateTokens(last) > maxTokens) break;
    result += ' ' + sentence;
    usedTokens += sentenceTokens;
  }

  result += ' ' + last;
  return result;
}

// Extract keywords from text
export function extractKeywords(text: string, maxKeywords = 10): string[] {
  const stopWords = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'must', 'shall', 'can', 'need', 'dare',
    'ought', 'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
    'from', 'as', 'into', 'through', 'during', 'before', 'after', 'above',
    'below', 'between', 'under', 'again', 'further', 'then', 'once', 'and',
    'but', 'or', 'nor', 'so', 'yet', 'both', 'either', 'neither', 'not',
    'only', 'own', 'same', 'than', 'too', 'very', 'just', 'this', 'that',
    'these', 'those', 'it', 'its', 'we', 'our', 'you', 'your', 'they', 'their'
  ]);

  const words = text.toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !stopWords.has(w));

  // Count frequency
  const freq = new Map<string, number>();
  for (const word of words) {
    freq.set(word, (freq.get(word) || 0) + 1);
  }

  // Return top keywords
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxKeywords)
    .map(([word]) => word);
}

// Calculate similarity between two texts (simple word overlap)
export function textSimilarity(text1: string, text2: string): number {
  const words1 = new Set(extractKeywords(text1, 50));
  const words2 = new Set(extractKeywords(text2, 50));

  if (words1.size === 0 || words2.size === 0) return 0;

  const intersection = [...words1].filter(w => words2.has(w)).length;
  const union = new Set([...words1, ...words2]).size;

  return intersection / union; // Jaccard similarity
}

// Format context for LLM consumption
export function formatContextForLLM(
  title: string,
  sections: Array<{ heading: string; content: string }>
): string {
  let result = `## ${title}\n\n`;

  for (const section of sections) {
    if (section.content.trim()) {
      result += `### ${section.heading}\n${section.content}\n\n`;
    }
  }

  return result.trim();
}

// Parse natural language time references
export function parseTimeReference(text: string): number | null {
  const now = Date.now();
  const patterns: Array<[RegExp, number]> = [
    [/(\d+)\s*min(ute)?s?\s*ago/i, 60 * 1000],
    [/(\d+)\s*hours?\s*ago/i, 60 * 60 * 1000],
    [/(\d+)\s*days?\s*ago/i, 24 * 60 * 60 * 1000],
    [/(\d+)\s*weeks?\s*ago/i, 7 * 24 * 60 * 60 * 1000],
    [/last\s*hour/i, 60 * 60 * 1000],
    [/today/i, 24 * 60 * 60 * 1000],
    [/yesterday/i, 2 * 24 * 60 * 60 * 1000],
    [/last\s*week/i, 7 * 24 * 60 * 60 * 1000],
  ];

  for (const [pattern, multiplier] of patterns) {
    const match = text.match(pattern);
    if (match) {
      const num = parseInt(match[1]) || 1;
      return now - (num * multiplier);
    }
  }

  return null;
}

// Truncate text with ellipsis
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + '...';
}
