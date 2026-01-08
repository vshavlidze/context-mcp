/**
 * Context-MCP Type Definitions
 * Hierarchical Semantic Context System
 */

// Context Levels - from most compressed to most detailed
export enum ContextLevel {
  CORE = 1,      // Always in memory (~500 tokens) - critical decisions
  ACTIVE = 2,    // Loaded on demand (~2000 tokens) - current work context
  ARCHIVE = 3    // Full details via tools - complete history
}

// Priority for context items
export enum Priority {
  CRITICAL = 1,   // Architecture decisions, breaking changes
  HIGH = 2,       // Important patterns, key dependencies
  MEDIUM = 3,     // General context, helpful info
  LOW = 4         // Nice to have, detailed examples
}

// Context entry - single piece of knowledge
export interface ContextEntry {
  id: string;
  level: ContextLevel;
  priority: Priority;

  // Content
  title: string;
  summary: string;           // Compressed version (~50 tokens)
  content: string;           // Full content

  // Semantic metadata
  tags: string[];
  category: ContextCategory;
  relatedIds: string[];      // Graph connections

  // Relevance scoring
  accessCount: number;
  lastAccessed: number;
  relevanceScore: number;    // Computed dynamically

  // Timestamps
  createdAt: number;
  updatedAt: number;
}

// Categories for organizing context
export type ContextCategory =
  | 'architecture'      // System design decisions
  | 'pattern'           // Code patterns and conventions
  | 'dependency'        // External dependencies info
  | 'decision'          // Why we chose X over Y
  | 'api'               // API contracts and interfaces
  | 'bug'               // Known issues and fixes
  | 'feature'           // Feature specifications
  | 'config'            // Configuration details
  | 'security'          // Security considerations
  | 'performance';      // Performance notes

// Compressed context snapshot for CORE level
export interface CoreSnapshot {
  version: number;
  generatedAt: number;
  tokenCount: number;

  // Compressed sections
  architecture: string;      // Key architectural decisions
  patterns: string;          // Critical code patterns
  dependencies: string;      // Main dependencies map
  currentFocus: string;      // What we're working on now

  // Quick reference
  keyDecisions: KeyDecision[];
  moduleGraph: ModuleRelation[];
}

export interface KeyDecision {
  what: string;
  why: string;
  impact: 'high' | 'medium' | 'low';
}

export interface ModuleRelation {
  from: string;
  to: string;
  type: 'depends' | 'extends' | 'uses' | 'implements';
}

// Query for retrieving context
export interface ContextQuery {
  // Filter by
  categories?: ContextCategory[];
  tags?: string[];
  levels?: ContextLevel[];
  minPriority?: Priority;

  // Search
  searchText?: string;
  relatedTo?: string;        // Get related entries

  // Pagination
  limit?: number;
  offset?: number;
}

// Result with relevance
export interface ContextResult {
  entries: ContextEntry[];
  totalCount: number;
  tokenEstimate: number;
  relevanceExplanation?: string;
}

// Session context - what's currently active
export interface SessionContext {
  sessionId: string;
  startedAt: number;

  // Current focus
  activeModules: string[];
  activeCategories: ContextCategory[];
  recentQueries: string[];

  // Loaded context
  loadedEntryIds: Set<string>;
  tokenBudget: number;
  tokensUsed: number;
}

// Statistics for optimization
export interface ContextStats {
  totalEntries: number;
  entriesByLevel: Record<ContextLevel, number>;
  entriesByCategory: Record<ContextCategory, number>;

  totalTokens: number;
  coreTokens: number;
  compressionRatio: number;

  mostAccessedTags: Array<{ tag: string; count: number }>;
  averageRelevanceScore: number;
}
