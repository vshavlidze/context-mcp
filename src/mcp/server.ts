/**
 * Context-MCP Server
 * Intelligent Context Manager for AI Coding Assistants
 *
 * Three-level hierarchical context with automatic compression:
 * - Level 1 (CORE): Always available, compressed summaries (~500 tokens)
 * - Level 2 (ACTIVE): On-demand loading, current work context (~2000 tokens)
 * - Level 3 (ARCHIVE): Full details via explicit tool calls
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { ContextDatabase } from '../storage/database.js';
import { ContextLevel, Priority, ContextCategory, ContextEntry } from '../core/types.js';
import { compressText, extractKeywords, formatContextForLLM, truncate } from '../utils/helpers.js';
import { join } from 'path';
import { homedir } from 'os';
import { mkdirSync, existsSync } from 'fs';

// Default data directory
const DATA_DIR = process.env.CONTEXT_MCP_DATA || join(homedir(), '.context-mcp');
const DB_PATH = join(DATA_DIR, 'context.db');

// Ensure data directory exists
if (!existsSync(DATA_DIR)) {
  mkdirSync(DATA_DIR, { recursive: true });
}

// Initialize database
const db = new ContextDatabase(DB_PATH);

// Create MCP server
const server = new Server(
  {
    name: 'context-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
      resources: {},
      prompts: {},
    },
  }
);

// ============ TOOLS ============

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    // === Context Management ===
    {
      name: 'context_add',
      description: `Add new context entry to the knowledge base.
Use this to remember important decisions, patterns, or information about the project.
The entry will be automatically categorized and compressed for efficient retrieval.`,
      inputSchema: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Short title for the context entry'
          },
          content: {
            type: 'string',
            description: 'Full content/details to remember'
          },
          category: {
            type: 'string',
            enum: ['architecture', 'pattern', 'dependency', 'decision', 'api', 'bug', 'feature', 'config', 'security', 'performance'],
            description: 'Category of the context'
          },
          priority: {
            type: 'string',
            enum: ['critical', 'high', 'medium', 'low'],
            description: 'Importance level (default: medium)'
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Tags for better searchability'
          },
          level: {
            type: 'string',
            enum: ['core', 'active', 'archive'],
            description: 'Storage level: core (always remember), active (current work), archive (full details)'
          }
        },
        required: ['title', 'content', 'category']
      }
    },
    {
      name: 'context_get',
      description: `Get the current project context optimized for token efficiency.
Returns a hierarchical view:
- CORE: Critical decisions and patterns (always included, ~500 tokens)
- ACTIVE: Current work context (included if relevant, ~2000 tokens)
- ARCHIVE: Available via context_search for details

Use this at the start of conversations to understand the project.`,
      inputSchema: {
        type: 'object',
        properties: {
          include_active: {
            type: 'boolean',
            description: 'Include active context (default: true)'
          },
          focus_categories: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['architecture', 'pattern', 'dependency', 'decision', 'api', 'bug', 'feature', 'config', 'security', 'performance']
            },
            description: 'Focus on specific categories'
          }
        }
      }
    },
    {
      name: 'context_search',
      description: `Search for specific context in the knowledge base.
Use when you need detailed information about a specific topic.
Searches across all levels including archived context.`,
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query (supports full-text search)'
          },
          categories: {
            type: 'array',
            items: { type: 'string' },
            description: 'Filter by categories'
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Filter by tags'
          },
          limit: {
            type: 'number',
            description: 'Maximum results (default: 10)'
          }
        },
        required: ['query']
      }
    },
    {
      name: 'context_update',
      description: 'Update an existing context entry',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'ID of the entry to update'
          },
          title: { type: 'string' },
          content: { type: 'string' },
          category: { type: 'string' },
          priority: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          level: { type: 'string' }
        },
        required: ['id']
      }
    },
    {
      name: 'context_delete',
      description: 'Delete a context entry',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'ID of the entry to delete'
          }
        },
        required: ['id']
      }
    },
    {
      name: 'context_relate',
      description: 'Create a relationship between two context entries for better navigation',
      inputSchema: {
        type: 'object',
        properties: {
          from_id: {
            type: 'string',
            description: 'Source entry ID'
          },
          to_id: {
            type: 'string',
            description: 'Target entry ID'
          }
        },
        required: ['from_id', 'to_id']
      }
    },
    {
      name: 'context_stats',
      description: 'Get statistics about the context database',
      inputSchema: {
        type: 'object',
        properties: {}
      }
    },
    // === Smart Focus ===
    {
      name: 'context_focus',
      description: `Set the current work focus. This optimizes which context is loaded.
Call this when switching between different areas of the project.`,
      inputSchema: {
        type: 'object',
        properties: {
          modules: {
            type: 'array',
            items: { type: 'string' },
            description: 'Module/component names you are working on'
          },
          task: {
            type: 'string',
            description: 'Brief description of current task'
          }
        },
        required: ['task']
      }
    },
    {
      name: 'context_summarize',
      description: `Generate a compressed summary of recent context.
Useful for creating checkpoints or when context is getting too large.`,
      inputSchema: {
        type: 'object',
        properties: {
          since: {
            type: 'string',
            description: 'Time reference like "1 hour ago", "today", "last week"'
          },
          max_tokens: {
            type: 'number',
            description: 'Maximum tokens for summary (default: 500)'
          }
        }
      }
    }
  ]
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'context_add':
        return handleContextAdd(args as any);

      case 'context_get':
        return handleContextGet(args as any);

      case 'context_search':
        return handleContextSearch(args as any);

      case 'context_update':
        return handleContextUpdate(args as any);

      case 'context_delete':
        return handleContextDelete(args as any);

      case 'context_relate':
        return handleContextRelate(args as any);

      case 'context_stats':
        return handleContextStats();

      case 'context_focus':
        return handleContextFocus(args as any);

      case 'context_summarize':
        return handleContextSummarize(args as any);

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`
      }],
      isError: true
    };
  }
});

// ============ TOOL HANDLERS ============

function handleContextAdd(args: {
  title: string;
  content: string;
  category: ContextCategory;
  priority?: string;
  tags?: string[];
  level?: string;
}) {
  const priorityMap: Record<string, Priority> = {
    critical: Priority.CRITICAL,
    high: Priority.HIGH,
    medium: Priority.MEDIUM,
    low: Priority.LOW
  };

  const levelMap: Record<string, ContextLevel> = {
    core: ContextLevel.CORE,
    active: ContextLevel.ACTIVE,
    archive: ContextLevel.ARCHIVE
  };

  // Auto-generate summary (compressed version)
  const summary = compressText(args.content, 50);

  // Auto-extract tags if not provided
  const tags = args.tags?.length ? args.tags : extractKeywords(args.content, 5);

  const entry = db.addEntry({
    title: args.title,
    content: args.content,
    summary,
    category: args.category,
    priority: priorityMap[args.priority || 'medium'],
    level: levelMap[args.level || 'active'],
    tags,
    relatedIds: []
  });

  return {
    content: [{
      type: 'text',
      text: `Added context entry:
ID: ${entry.id}
Title: ${entry.title}
Level: ${['', 'CORE', 'ACTIVE', 'ARCHIVE'][entry.level]}
Category: ${entry.category}
Tags: ${entry.tags.join(', ')}
Summary: ${entry.summary}`
    }]
  };
}

function handleContextGet(args: {
  include_active?: boolean;
  focus_categories?: ContextCategory[];
}) {
  const includeActive = args.include_active !== false;

  // Get CORE snapshot (always compressed, ~500 tokens)
  const coreSnapshot = db.getCoreContext();

  let result = formatContextForLLM('Project Context', [
    {
      heading: 'Architecture',
      content: coreSnapshot.architecture || 'No architecture context stored yet.'
    },
    {
      heading: 'Key Patterns',
      content: coreSnapshot.patterns || 'No patterns stored yet.'
    },
    {
      heading: 'Dependencies',
      content: coreSnapshot.dependencies || 'No dependencies context.'
    },
    {
      heading: 'Current Focus',
      content: coreSnapshot.currentFocus
    }
  ]);

  // Add key decisions
  if (coreSnapshot.keyDecisions.length > 0) {
    result += '\n\n### Key Decisions\n';
    for (const decision of coreSnapshot.keyDecisions) {
      result += `• **${decision.what}** [${decision.impact}]: ${decision.why}\n`;
    }
  }

  // Add ACTIVE context if requested
  if (includeActive) {
    const activeQuery = {
      levels: [ContextLevel.ACTIVE],
      categories: args.focus_categories,
      limit: 10
    };

    const activeContext = db.query(activeQuery);

    if (activeContext.entries.length > 0) {
      result += '\n\n### Active Context\n';
      for (const entry of activeContext.entries) {
        result += `• **${entry.title}** [${entry.category}]: ${entry.summary}\n`;
      }
      result += `\n_${activeContext.entries.length} active entries, ~${activeContext.tokenEstimate} tokens_`;
    }
  }

  // Add stats
  const stats = db.getStats();
  result += `\n\n---\n_Context DB: ${stats.totalEntries} entries | Core: ~${stats.coreTokens} tokens | Compression: ${(stats.compressionRatio * 100).toFixed(1)}%_`;

  return {
    content: [{
      type: 'text',
      text: result
    }]
  };
}

function handleContextSearch(args: {
  query: string;
  categories?: ContextCategory[];
  tags?: string[];
  limit?: number;
}) {
  // Record search for relevance scoring
  const results = db.search(args.query, args.limit || 10);

  // Apply additional filters
  let filtered = results.entries;
  if (args.categories?.length) {
    filtered = filtered.filter(e => args.categories!.includes(e.category));
  }
  if (args.tags?.length) {
    filtered = filtered.filter(e =>
      args.tags!.some(tag => e.tags.includes(tag))
    );
  }

  // Track access
  for (const entry of filtered) {
    db.recordAccess(entry.id, args.query);
  }

  if (filtered.length === 0) {
    return {
      content: [{
        type: 'text',
        text: `No results found for "${args.query}"`
      }]
    };
  }

  let result = `## Search Results for "${args.query}"\n\n`;

  for (const entry of filtered) {
    result += `### ${entry.title}\n`;
    result += `**ID:** ${entry.id} | **Category:** ${entry.category} | **Level:** ${['', 'CORE', 'ACTIVE', 'ARCHIVE'][entry.level]}\n`;
    result += `**Tags:** ${entry.tags.join(', ')}\n\n`;
    result += entry.content + '\n\n---\n\n';
  }

  result += `_Found ${filtered.length} results (~${results.tokenEstimate} tokens)_`;

  return {
    content: [{
      type: 'text',
      text: result
    }]
  };
}

function handleContextUpdate(args: {
  id: string;
  title?: string;
  content?: string;
  category?: string;
  priority?: string;
  tags?: string[];
  level?: string;
}) {
  const updates: Partial<ContextEntry> = {};

  if (args.title) updates.title = args.title;
  if (args.content) {
    updates.content = args.content;
    updates.summary = compressText(args.content, 50);
  }
  if (args.category) updates.category = args.category as ContextCategory;
  if (args.priority) {
    const priorityMap: Record<string, Priority> = {
      critical: Priority.CRITICAL,
      high: Priority.HIGH,
      medium: Priority.MEDIUM,
      low: Priority.LOW
    };
    updates.priority = priorityMap[args.priority];
  }
  if (args.tags) updates.tags = args.tags;
  if (args.level) {
    const levelMap: Record<string, ContextLevel> = {
      core: ContextLevel.CORE,
      active: ContextLevel.ACTIVE,
      archive: ContextLevel.ARCHIVE
    };
    updates.level = levelMap[args.level];
  }

  const updated = db.updateEntry(args.id, updates);

  if (!updated) {
    return {
      content: [{
        type: 'text',
        text: `Entry not found: ${args.id}`
      }],
      isError: true
    };
  }

  return {
    content: [{
      type: 'text',
      text: `Updated entry ${args.id}:\n${JSON.stringify(updated, null, 2)}`
    }]
  };
}

function handleContextDelete(args: { id: string }) {
  const deleted = db.deleteEntry(args.id);

  return {
    content: [{
      type: 'text',
      text: deleted
        ? `Deleted entry: ${args.id}`
        : `Entry not found: ${args.id}`
    }]
  };
}

function handleContextRelate(args: { from_id: string; to_id: string }) {
  const fromEntry = db.getEntry(args.from_id);
  const toEntry = db.getEntry(args.to_id);

  if (!fromEntry || !toEntry) {
    return {
      content: [{
        type: 'text',
        text: 'One or both entries not found'
      }],
      isError: true
    };
  }

  // Add bidirectional relationship
  const newRelatedFrom = [...new Set([...fromEntry.relatedIds, args.to_id])];
  const newRelatedTo = [...new Set([...toEntry.relatedIds, args.from_id])];

  db.updateEntry(args.from_id, { relatedIds: newRelatedFrom });
  db.updateEntry(args.to_id, { relatedIds: newRelatedTo });

  return {
    content: [{
      type: 'text',
      text: `Created relationship: "${fromEntry.title}" <-> "${toEntry.title}"`
    }]
  };
}

function handleContextStats() {
  const stats = db.getStats();

  const result = `## Context Database Statistics

### Entries by Level
- CORE: ${stats.entriesByLevel[ContextLevel.CORE]} entries
- ACTIVE: ${stats.entriesByLevel[ContextLevel.ACTIVE]} entries
- ARCHIVE: ${stats.entriesByLevel[ContextLevel.ARCHIVE]} entries
- **Total: ${stats.totalEntries} entries**

### Token Usage
- Total content: ~${stats.totalTokens} tokens
- Core (compressed): ~${stats.coreTokens} tokens
- Compression ratio: ${(stats.compressionRatio * 100).toFixed(1)}%

### Categories
${Object.entries(stats.entriesByCategory)
  .map(([cat, count]) => `- ${cat}: ${count}`)
  .join('\n')}

### Most Used Tags
${stats.mostAccessedTags
  .map(({ tag, count }) => `- ${tag}: ${count} accesses`)
  .join('\n')}

### Average Relevance Score
${(stats.averageRelevanceScore * 100).toFixed(1)}%`;

  return {
    content: [{
      type: 'text',
      text: result
    }]
  };
}

function handleContextFocus(args: { modules?: string[]; task: string }) {
  // Create/update a special "current focus" entry
  const existingFocus = db.search('__current_focus__', 1).entries[0];

  const focusContent = `Current task: ${args.task}\nModules: ${args.modules?.join(', ') || 'general'}`;

  if (existingFocus) {
    db.updateEntry(existingFocus.id, {
      content: focusContent,
      summary: args.task,
      tags: args.modules || ['general']
    });
  } else {
    db.addEntry({
      title: '__current_focus__',
      content: focusContent,
      summary: args.task,
      category: 'feature',
      priority: Priority.HIGH,
      level: ContextLevel.CORE,
      tags: args.modules || ['general'],
      relatedIds: []
    });
  }

  // Load relevant context for these modules
  const relevantContext = args.modules?.length
    ? db.query({ tags: args.modules, limit: 5 })
    : db.query({ limit: 5 });

  let result = `Focus set to: ${args.task}\n\n`;

  if (relevantContext.entries.length > 0) {
    result += '### Relevant Context Loaded\n';
    for (const entry of relevantContext.entries) {
      result += `• ${entry.title} [${entry.category}]\n`;
    }
  }

  return {
    content: [{
      type: 'text',
      text: result
    }]
  };
}

function handleContextSummarize(args: { since?: string; max_tokens?: number }) {
  const maxTokens = args.max_tokens || 500;

  // Get recent entries
  const recentEntries = db.query({ limit: 20 }).entries;

  if (recentEntries.length === 0) {
    return {
      content: [{
        type: 'text',
        text: 'No context entries to summarize.'
      }]
    };
  }

  // Group by category
  const byCategory = new Map<string, string[]>();
  for (const entry of recentEntries) {
    const existing = byCategory.get(entry.category) || [];
    existing.push(entry.summary);
    byCategory.set(entry.category, existing);
  }

  // Build compressed summary
  let summary = '## Context Summary\n\n';

  for (const [category, summaries] of byCategory) {
    summary += `### ${category}\n`;
    summary += summaries.map(s => `• ${s}`).join('\n');
    summary += '\n\n';
  }

  // Compress if needed
  summary = compressText(summary, maxTokens);

  return {
    content: [{
      type: 'text',
      text: summary
    }]
  };
}

// ============ RESOURCES ============

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: 'context://core',
      name: 'Core Context',
      description: 'Compressed core context (~500 tokens) - always safe to load',
      mimeType: 'text/markdown'
    },
    {
      uri: 'context://active',
      name: 'Active Context',
      description: 'Current work context (~2000 tokens)',
      mimeType: 'text/markdown'
    },
    {
      uri: 'context://stats',
      name: 'Context Statistics',
      description: 'Database statistics and usage',
      mimeType: 'text/markdown'
    }
  ]
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const { uri } = request.params;

  switch (uri) {
    case 'context://core': {
      const coreSnapshot = db.getCoreContext();
      return {
        contents: [{
          uri,
          mimeType: 'text/markdown',
          text: formatContextForLLM('Core Context', [
            { heading: 'Architecture', content: coreSnapshot.architecture },
            { heading: 'Patterns', content: coreSnapshot.patterns },
            { heading: 'Dependencies', content: coreSnapshot.dependencies },
            { heading: 'Focus', content: coreSnapshot.currentFocus }
          ])
        }]
      };
    }

    case 'context://active': {
      const active = db.query({ levels: [ContextLevel.ACTIVE], limit: 20 });
      let text = '## Active Context\n\n';
      for (const entry of active.entries) {
        text += `### ${entry.title}\n${entry.summary}\n\n`;
      }
      return {
        contents: [{
          uri,
          mimeType: 'text/markdown',
          text
        }]
      };
    }

    case 'context://stats': {
      const stats = db.getStats();
      return {
        contents: [{
          uri,
          mimeType: 'text/markdown',
          text: JSON.stringify(stats, null, 2)
        }]
      };
    }

    default:
      throw new Error(`Unknown resource: ${uri}`);
  }
});

// ============ PROMPTS ============

server.setRequestHandler(ListPromptsRequestSchema, async () => ({
  prompts: [
    {
      name: 'project_start',
      description: 'Initialize context at the start of a conversation',
      arguments: []
    },
    {
      name: 'remember_decision',
      description: 'Template for recording an architectural decision',
      arguments: [
        { name: 'what', description: 'What was decided', required: true },
        { name: 'why', description: 'Why this decision was made', required: true }
      ]
    }
  ]
}));

server.setRequestHandler(GetPromptRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  switch (name) {
    case 'project_start':
      return {
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: 'Load the project context using context_get to understand the current state of the project.'
          }
        }]
      };

    case 'remember_decision':
      return {
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Record this architectural decision using context_add:
- Title: ${args?.what || '[decision]'}
- Content: ${args?.why || '[reasoning]'}
- Category: decision
- Priority: high
- Level: core`
          }
        }]
      };

    default:
      throw new Error(`Unknown prompt: ${name}`);
  }
});

// ============ START SERVER ============

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error('Context-MCP server started');
  console.error(`Data directory: ${DATA_DIR}`);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
