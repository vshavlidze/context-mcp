#!/usr/bin/env node
/**
 * Context-MCP
 *
 * Intelligent Context Manager for AI Coding Assistants
 * Hierarchical semantic context with automatic compression
 *
 * Usage:
 *   npx context-mcp              - Start the MCP server
 *   npx context-mcp init         - Initialize context for current project
 *   npx context-mcp stats        - Show context statistics
 *   npx context-mcp export       - Export context to JSON
 */

import './mcp/server.js';
