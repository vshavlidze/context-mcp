/**
 * Semantic Compression Engine
 *
 * INNOVATION: Multi-stage compression that preserves meaning
 *
 * Stage 1: Extract key concepts (what matters)
 * Stage 2: Build relationship graph (how things connect)
 * Stage 3: Generate compressed representation (minimal tokens, max info)
 *
 * Goal: 10x compression ratio while retaining 95% of useful information
 */

import { ContextEntry, CoreSnapshot, KeyDecision, ModuleRelation, ContextCategory } from './types.js';
import { extractKeywords, textSimilarity } from '../utils/helpers.js';

interface ConceptNode {
  id: string;
  concept: string;
  weight: number;
  category: ContextCategory;
  connections: Map<string, number>; // connected concept -> strength
}

interface ConceptGraph {
  nodes: Map<string, ConceptNode>;
  clusters: string[][]; // Groups of related concepts
}

export class SemanticCompressor {
  private tokenBudget: number;

  constructor(tokenBudget = 500) {
    this.tokenBudget = tokenBudget;
  }

  /**
   * Compress multiple entries into a single coherent summary
   */
  compress(entries: ContextEntry[]): string {
    if (entries.length === 0) return '';

    // Stage 1: Extract concepts
    const concepts = this.extractConcepts(entries);

    // Stage 2: Build relationship graph
    const graph = this.buildConceptGraph(concepts, entries);

    // Stage 3: Generate compressed output
    return this.generateCompressedOutput(graph, entries);
  }

  /**
   * Generate a CoreSnapshot from entries
   */
  generateSnapshot(entries: ContextEntry[]): CoreSnapshot {
    // Group by category
    const byCategory = this.groupByCategory(entries);

    // Extract key decisions
    const decisions = this.extractDecisions(byCategory.get('decision') || []);

    // Build module graph
    const moduleGraph = this.buildModuleGraph(entries);

    // Compress each section
    const snapshot: CoreSnapshot = {
      version: Date.now(),
      generatedAt: Date.now(),
      tokenCount: 0,

      architecture: this.compressSection(byCategory.get('architecture') || [], 100),
      patterns: this.compressSection(byCategory.get('pattern') || [], 80),
      dependencies: this.compressSection(byCategory.get('dependency') || [], 60),
      currentFocus: this.extractCurrentFocus(entries),

      keyDecisions: decisions.slice(0, 5),
      moduleGraph: moduleGraph.slice(0, 15)
    };

    snapshot.tokenCount = this.estimateTokens(JSON.stringify(snapshot));

    return snapshot;
  }

  // ============ Stage 1: Concept Extraction ============

  private extractConcepts(entries: ContextEntry[]): Map<string, { concept: string; weight: number; sources: string[] }> {
    const concepts = new Map<string, { concept: string; weight: number; sources: string[] }>();

    for (const entry of entries) {
      // Extract from title (high weight)
      const titleConcepts = this.extractConceptsFromText(entry.title);
      for (const concept of titleConcepts) {
        const existing = concepts.get(concept) || { concept, weight: 0, sources: [] };
        existing.weight += 3; // Title concepts are important
        existing.sources.push(entry.id);
        concepts.set(concept, existing);
      }

      // Extract from summary (medium weight)
      const summaryConcepts = this.extractConceptsFromText(entry.summary);
      for (const concept of summaryConcepts) {
        const existing = concepts.get(concept) || { concept, weight: 0, sources: [] };
        existing.weight += 2;
        existing.sources.push(entry.id);
        concepts.set(concept, existing);
      }

      // Extract from tags (high weight, explicit)
      for (const tag of entry.tags) {
        const existing = concepts.get(tag) || { concept: tag, weight: 0, sources: [] };
        existing.weight += 4;
        existing.sources.push(entry.id);
        concepts.set(tag, existing);
      }
    }

    return concepts;
  }

  private extractConceptsFromText(text: string): string[] {
    // Get keywords
    const keywords = extractKeywords(text, 10);

    // Also extract noun phrases (simplified)
    const phrases = this.extractPhrases(text);

    return [...new Set([...keywords, ...phrases])];
  }

  private extractPhrases(text: string): string[] {
    const phrases: string[] = [];

    // Match common patterns like "X pattern", "X architecture", "X service"
    const patterns = [
      /(\w+)\s+(pattern|architecture|service|component|module|api|database|cache|queue)/gi,
      /(database|api|auth|user|admin|config)\s+(\w+)/gi,
    ];

    for (const pattern of patterns) {
      const matches = text.matchAll(pattern);
      for (const match of matches) {
        phrases.push(match[0].toLowerCase().replace(/\s+/g, '_'));
      }
    }

    return phrases;
  }

  // ============ Stage 2: Graph Building ============

  private buildConceptGraph(
    concepts: Map<string, { concept: string; weight: number; sources: string[] }>,
    entries: ContextEntry[]
  ): ConceptGraph {
    const nodes = new Map<string, ConceptNode>();

    // Create nodes
    for (const [id, data] of concepts) {
      // Find category from most common source
      const category = this.getMostCommonCategory(data.sources, entries);

      nodes.set(id, {
        id,
        concept: data.concept,
        weight: data.weight,
        category,
        connections: new Map()
      });
    }

    // Build connections based on co-occurrence
    for (const entry of entries) {
      const entryConcepts = [
        ...extractKeywords(entry.title, 5),
        ...extractKeywords(entry.summary, 5),
        ...entry.tags
      ];

      // Connect concepts that appear together
      for (let i = 0; i < entryConcepts.length; i++) {
        for (let j = i + 1; j < entryConcepts.length; j++) {
          const c1 = entryConcepts[i];
          const c2 = entryConcepts[j];

          const node1 = nodes.get(c1);
          const node2 = nodes.get(c2);

          if (node1 && node2) {
            node1.connections.set(c2, (node1.connections.get(c2) || 0) + 1);
            node2.connections.set(c1, (node2.connections.get(c1) || 0) + 1);
          }
        }
      }
    }

    // Cluster related concepts
    const clusters = this.clusterConcepts(nodes);

    return { nodes, clusters };
  }

  private getMostCommonCategory(sourceIds: string[], entries: ContextEntry[]): ContextCategory {
    const counts = new Map<ContextCategory, number>();

    for (const id of sourceIds) {
      const entry = entries.find(e => e.id === id);
      if (entry) {
        counts.set(entry.category, (counts.get(entry.category) || 0) + 1);
      }
    }

    let maxCategory: ContextCategory = 'feature';
    let maxCount = 0;

    for (const [category, count] of counts) {
      if (count > maxCount) {
        maxCount = count;
        maxCategory = category;
      }
    }

    return maxCategory;
  }

  private clusterConcepts(nodes: Map<string, ConceptNode>): string[][] {
    const clusters: string[][] = [];
    const visited = new Set<string>();

    // Simple greedy clustering based on connection strength
    const sortedNodes = [...nodes.values()].sort((a, b) => b.weight - a.weight);

    for (const node of sortedNodes) {
      if (visited.has(node.id)) continue;

      const cluster: string[] = [node.id];
      visited.add(node.id);

      // Add strongly connected concepts to cluster
      const connections = [...node.connections.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      for (const [connectedId] of connections) {
        if (!visited.has(connectedId)) {
          cluster.push(connectedId);
          visited.add(connectedId);
        }
      }

      if (cluster.length > 1) {
        clusters.push(cluster);
      }
    }

    return clusters;
  }

  // ============ Stage 3: Output Generation ============

  private generateCompressedOutput(graph: ConceptGraph, entries: ContextEntry[]): string {
    const lines: string[] = [];
    let currentTokens = 0;

    // Sort nodes by weight
    const topConcepts = [...graph.nodes.values()]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 20);

    // Group by category for organized output
    const byCategory = new Map<ContextCategory, ConceptNode[]>();
    for (const node of topConcepts) {
      const existing = byCategory.get(node.category) || [];
      existing.push(node);
      byCategory.set(node.category, existing);
    }

    // Generate compressed output for each category
    for (const [category, categoryNodes] of byCategory) {
      if (currentTokens >= this.tokenBudget) break;

      const line = `${category}: ${categoryNodes.map(n => n.concept).join(', ')}`;
      const lineTokens = this.estimateTokens(line);

      if (currentTokens + lineTokens <= this.tokenBudget) {
        lines.push(line);
        currentTokens += lineTokens;
      }
    }

    // Add key relationships if space allows
    if (currentTokens < this.tokenBudget * 0.8) {
      const relationships: string[] = [];

      for (const cluster of graph.clusters.slice(0, 5)) {
        if (cluster.length >= 2) {
          relationships.push(cluster.join(' → '));
        }
      }

      if (relationships.length > 0) {
        lines.push(`relations: ${relationships.join('; ')}`);
      }
    }

    return lines.join('\n');
  }

  // ============ Helper Methods ============

  private groupByCategory(entries: ContextEntry[]): Map<ContextCategory, ContextEntry[]> {
    const groups = new Map<ContextCategory, ContextEntry[]>();

    for (const entry of entries) {
      const existing = groups.get(entry.category) || [];
      existing.push(entry);
      groups.set(entry.category, existing);
    }

    return groups;
  }

  private compressSection(entries: ContextEntry[], maxTokens: number): string {
    if (entries.length === 0) return '';

    // Sort by priority and relevance
    const sorted = entries.sort((a, b) =>
      (a.priority - b.priority) || (b.relevanceScore - a.relevanceScore)
    );

    const lines: string[] = [];
    let tokens = 0;

    for (const entry of sorted) {
      const line = `• ${entry.title}: ${entry.summary}`;
      const lineTokens = this.estimateTokens(line);

      if (tokens + lineTokens > maxTokens) break;

      lines.push(line);
      tokens += lineTokens;
    }

    return lines.join('\n');
  }

  private extractDecisions(entries: ContextEntry[]): KeyDecision[] {
    return entries
      .sort((a, b) => a.priority - b.priority)
      .slice(0, 10)
      .map(e => ({
        what: e.title,
        why: e.summary,
        impact: e.priority === 1 ? 'high' : e.priority === 2 ? 'medium' : 'low'
      }));
  }

  private buildModuleGraph(entries: ContextEntry[]): ModuleRelation[] {
    const relations: ModuleRelation[] = [];

    for (const entry of entries) {
      if (entry.relatedIds.length > 0) {
        for (const relatedId of entry.relatedIds) {
          relations.push({
            from: entry.title,
            to: relatedId,
            type: 'depends'
          });
        }
      }
    }

    return relations;
  }

  private extractCurrentFocus(entries: ContextEntry[]): string {
    // Find most recently accessed entries
    const recent = entries
      .filter(e => e.lastAccessed > Date.now() - 3600000) // Last hour
      .sort((a, b) => b.lastAccessed - a.lastAccessed)
      .slice(0, 3);

    if (recent.length === 0) {
      return 'No recent activity';
    }

    const categories = [...new Set(recent.map(e => e.category))];
    const tags = [...new Set(recent.flatMap(e => e.tags))].slice(0, 5);

    return `Working on: ${categories.join(', ')}. Topics: ${tags.join(', ')}`;
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}

/**
 * Incremental Compressor
 * Maintains compression state across updates for efficiency
 */
export class IncrementalCompressor {
  private baseSnapshot: CoreSnapshot | null = null;
  private pendingEntries: ContextEntry[] = [];
  private compressor: SemanticCompressor;

  constructor(tokenBudget = 500) {
    this.compressor = new SemanticCompressor(tokenBudget);
  }

  /**
   * Add entry to pending queue
   */
  addEntry(entry: ContextEntry): void {
    this.pendingEntries.push(entry);

    // Auto-rebuild if too many pending
    if (this.pendingEntries.length > 10) {
      this.rebuild();
    }
  }

  /**
   * Get current snapshot (rebuilds if needed)
   */
  getSnapshot(allEntries: ContextEntry[]): CoreSnapshot {
    if (!this.baseSnapshot || this.pendingEntries.length > 0) {
      this.baseSnapshot = this.compressor.generateSnapshot(allEntries);
      this.pendingEntries = [];
    }

    return this.baseSnapshot;
  }

  /**
   * Force rebuild of snapshot
   */
  rebuild(): void {
    this.baseSnapshot = null;
    this.pendingEntries = [];
  }

  /**
   * Invalidate snapshot (call when entries are deleted/updated)
   */
  invalidate(): void {
    this.baseSnapshot = null;
  }
}
