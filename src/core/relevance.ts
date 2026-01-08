/**
 * Relevance Scoring System
 *
 * INNOVATION: Multi-factor relevance scoring that adapts over time
 *
 * Factors:
 * 1. Recency - recently accessed items are more relevant
 * 2. Frequency - frequently accessed items are important
 * 3. Context Match - how well item matches current focus
 * 4. Priority Decay - high priority decays slower
 * 5. Connection Strength - items linked to relevant items gain score
 */

import { ContextEntry, Priority, ContextLevel, ContextCategory, SessionContext } from './types.js';
import { textSimilarity, extractKeywords } from '../utils/helpers.js';

interface RelevanceFactors {
  recency: number;      // 0-1
  frequency: number;    // 0-1
  contextMatch: number; // 0-1
  priorityBoost: number;// 0-1
  connectionBoost: number; // 0-1
}

interface ScoringConfig {
  weights: {
    recency: number;
    frequency: number;
    contextMatch: number;
    priorityBoost: number;
    connectionBoost: number;
  };
  decayRates: {
    recency: number;  // Half-life in milliseconds
    frequency: number;
  };
}

const DEFAULT_CONFIG: ScoringConfig = {
  weights: {
    recency: 0.25,
    frequency: 0.20,
    contextMatch: 0.30,
    priorityBoost: 0.15,
    connectionBoost: 0.10
  },
  decayRates: {
    recency: 24 * 60 * 60 * 1000,  // 1 day half-life
    frequency: 7 * 24 * 60 * 60 * 1000  // 1 week half-life
  }
};

export class RelevanceScorer {
  private config: ScoringConfig;
  private currentContext: SessionContext | null = null;
  private accessHistory: Map<string, number[]> = new Map();

  constructor(config: Partial<ScoringConfig> = {}) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
      weights: { ...DEFAULT_CONFIG.weights, ...config.weights },
      decayRates: { ...DEFAULT_CONFIG.decayRates, ...config.decayRates }
    };
  }

  /**
   * Set current session context for context-aware scoring
   */
  setContext(context: SessionContext): void {
    this.currentContext = context;
  }

  /**
   * Record an access to an entry
   */
  recordAccess(entryId: string): void {
    const history = this.accessHistory.get(entryId) || [];
    history.push(Date.now());

    // Keep only last 100 accesses
    if (history.length > 100) {
      history.shift();
    }

    this.accessHistory.set(entryId, history);
  }

  /**
   * Calculate comprehensive relevance score for an entry
   */
  calculateScore(entry: ContextEntry, allEntries?: ContextEntry[]): number {
    const factors = this.calculateFactors(entry, allEntries);

    const score =
      factors.recency * this.config.weights.recency +
      factors.frequency * this.config.weights.frequency +
      factors.contextMatch * this.config.weights.contextMatch +
      factors.priorityBoost * this.config.weights.priorityBoost +
      factors.connectionBoost * this.config.weights.connectionBoost;

    // Normalize to 0-1
    return Math.min(1, Math.max(0, score));
  }

  /**
   * Calculate individual relevance factors
   */
  calculateFactors(entry: ContextEntry, allEntries?: ContextEntry[]): RelevanceFactors {
    return {
      recency: this.calculateRecencyScore(entry),
      frequency: this.calculateFrequencyScore(entry),
      contextMatch: this.calculateContextMatchScore(entry),
      priorityBoost: this.calculatePriorityBoost(entry),
      connectionBoost: this.calculateConnectionBoost(entry, allEntries)
    };
  }

  /**
   * Rank entries by relevance
   */
  rankEntries(entries: ContextEntry[], topN?: number): ContextEntry[] {
    const scored = entries.map(entry => ({
      entry,
      score: this.calculateScore(entry, entries)
    }));

    scored.sort((a, b) => b.score - a.score);

    const result = scored.map(s => s.entry);
    return topN ? result.slice(0, topN) : result;
  }

  /**
   * Get entries that should be in CORE level based on relevance
   */
  selectForCore(entries: ContextEntry[], tokenBudget: number): ContextEntry[] {
    const ranked = this.rankEntries(entries);
    const selected: ContextEntry[] = [];
    let tokenCount = 0;

    for (const entry of ranked) {
      const entryTokens = this.estimateTokens(entry.summary);

      if (tokenCount + entryTokens > tokenBudget) {
        break;
      }

      selected.push(entry);
      tokenCount += entryTokens;
    }

    return selected;
  }

  /**
   * Get entries relevant to a specific query
   */
  getRelevantToQuery(entries: ContextEntry[], query: string, limit = 10): ContextEntry[] {
    // Extract query keywords
    const queryKeywords = extractKeywords(query, 10);

    // Score each entry against query
    const scored = entries.map(entry => {
      const entryKeywords = [
        ...extractKeywords(entry.title, 5),
        ...extractKeywords(entry.summary, 5),
        ...entry.tags
      ];

      // Calculate keyword overlap
      const overlap = queryKeywords.filter(k => entryKeywords.includes(k)).length;
      const queryMatchScore = overlap / Math.max(queryKeywords.length, 1);

      // Combine with general relevance
      const generalScore = this.calculateScore(entry, entries);

      return {
        entry,
        score: queryMatchScore * 0.6 + generalScore * 0.4
      };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(s => s.entry);
  }

  // ============ Individual Factor Calculations ============

  private calculateRecencyScore(entry: ContextEntry): number {
    const age = Date.now() - entry.lastAccessed;
    const halfLife = this.config.decayRates.recency;

    // Exponential decay
    return Math.exp(-age / halfLife);
  }

  private calculateFrequencyScore(entry: ContextEntry): number {
    const history = this.accessHistory.get(entry.id) || [];
    const now = Date.now();
    const halfLife = this.config.decayRates.frequency;

    // Count recent accesses with decay
    let weightedCount = 0;
    for (const accessTime of history) {
      const age = now - accessTime;
      weightedCount += Math.exp(-age / halfLife);
    }

    // Normalize (assumes 10 accesses per week is high)
    return Math.min(1, weightedCount / 10);
  }

  private calculateContextMatchScore(entry: ContextEntry): number {
    if (!this.currentContext) {
      // No current context - use category popularity
      return this.getCategoryPopularity(entry.category);
    }

    let score = 0;

    // Check if entry's category matches active categories
    if (this.currentContext.activeCategories.includes(entry.category)) {
      score += 0.4;
    }

    // Check module overlap
    const moduleOverlap = entry.tags.filter(tag =>
      this.currentContext!.activeModules.some(m =>
        m.toLowerCase().includes(tag.toLowerCase()) ||
        tag.toLowerCase().includes(m.toLowerCase())
      )
    ).length;

    if (moduleOverlap > 0) {
      score += Math.min(0.4, moduleOverlap * 0.15);
    }

    // Check recent query similarity
    for (const recentQuery of this.currentContext.recentQueries) {
      const similarity = textSimilarity(entry.title + ' ' + entry.summary, recentQuery);
      if (similarity > 0.3) {
        score += 0.2;
        break;
      }
    }

    return Math.min(1, score);
  }

  private calculatePriorityBoost(entry: ContextEntry): number {
    // Map priority to boost (CRITICAL=1.0, HIGH=0.75, MEDIUM=0.5, LOW=0.25)
    const priorityBoosts: Record<Priority, number> = {
      [Priority.CRITICAL]: 1.0,
      [Priority.HIGH]: 0.75,
      [Priority.MEDIUM]: 0.5,
      [Priority.LOW]: 0.25
    };

    let boost = priorityBoosts[entry.priority] || 0.5;

    // Level boost (CORE items get extra)
    if (entry.level === ContextLevel.CORE) {
      boost *= 1.2;
    }

    return Math.min(1, boost);
  }

  private calculateConnectionBoost(entry: ContextEntry, allEntries?: ContextEntry[]): number {
    if (!allEntries || entry.relatedIds.length === 0) {
      return 0;
    }

    // Get related entries
    const relatedEntries = allEntries.filter(e => entry.relatedIds.includes(e.id));

    if (relatedEntries.length === 0) {
      return 0;
    }

    // Average relevance of connected entries
    const avgRelatedRelevance = relatedEntries.reduce((sum, related) => {
      // Calculate without connection boost to avoid recursion
      return sum + (
        this.calculateRecencyScore(related) * 0.25 +
        this.calculateFrequencyScore(related) * 0.25 +
        this.calculatePriorityBoost(related) * 0.5
      );
    }, 0) / relatedEntries.length;

    return avgRelatedRelevance;
  }

  private getCategoryPopularity(category: ContextCategory): number {
    // Default popularity scores for categories
    const popularityMap: Record<ContextCategory, number> = {
      architecture: 0.9,
      pattern: 0.85,
      decision: 0.8,
      api: 0.75,
      security: 0.7,
      bug: 0.65,
      feature: 0.6,
      dependency: 0.55,
      config: 0.5,
      performance: 0.5
    };

    return popularityMap[category] || 0.5;
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}

/**
 * Adaptive Relevance System
 * Learns from user behavior to improve scoring
 */
export class AdaptiveRelevance {
  private scorer: RelevanceScorer;
  private feedbackLog: Array<{
    entryId: string;
    wasUseful: boolean;
    context: string;
    timestamp: number;
  }> = [];

  constructor() {
    this.scorer = new RelevanceScorer();
  }

  /**
   * Record feedback about whether a retrieved entry was useful
   */
  recordFeedback(entryId: string, wasUseful: boolean, context: string): void {
    this.feedbackLog.push({
      entryId,
      wasUseful,
      context,
      timestamp: Date.now()
    });

    // Trim old feedback
    const oneMonthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    this.feedbackLog = this.feedbackLog.filter(f => f.timestamp > oneMonthAgo);
  }

  /**
   * Get adjusted score based on historical feedback
   */
  getAdjustedScore(entry: ContextEntry, allEntries?: ContextEntry[]): number {
    const baseScore = this.scorer.calculateScore(entry, allEntries);

    // Get feedback for this entry
    const entryFeedback = this.feedbackLog.filter(f => f.entryId === entry.id);

    if (entryFeedback.length === 0) {
      return baseScore;
    }

    // Calculate feedback adjustment
    const usefulCount = entryFeedback.filter(f => f.wasUseful).length;
    const totalCount = entryFeedback.length;
    const usefulRatio = usefulCount / totalCount;

    // Adjust score (max ±20%)
    const adjustment = (usefulRatio - 0.5) * 0.4;

    return Math.min(1, Math.max(0, baseScore + adjustment));
  }

  /**
   * Get learning insights
   */
  getInsights(): {
    totalFeedback: number;
    avgUsefulRatio: number;
    topUsefulEntries: string[];
    categoryPerformance: Record<string, number>;
  } {
    const usefulCount = this.feedbackLog.filter(f => f.wasUseful).length;

    // Group by entry
    const entryFeedback = new Map<string, { useful: number; total: number }>();
    for (const f of this.feedbackLog) {
      const existing = entryFeedback.get(f.entryId) || { useful: 0, total: 0 };
      existing.total++;
      if (f.wasUseful) existing.useful++;
      entryFeedback.set(f.entryId, existing);
    }

    // Top useful entries
    const topEntries = [...entryFeedback.entries()]
      .filter(([, data]) => data.total >= 3)
      .sort((a, b) => (b[1].useful / b[1].total) - (a[1].useful / a[1].total))
      .slice(0, 5)
      .map(([id]) => id);

    return {
      totalFeedback: this.feedbackLog.length,
      avgUsefulRatio: this.feedbackLog.length > 0 ? usefulCount / this.feedbackLog.length : 0,
      topUsefulEntries: topEntries,
      categoryPerformance: {} // Would need category info to populate
    };
  }
}
