# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2025-01-08

### Added
- Initial release
- Three-level hierarchical context system (CORE, ACTIVE, ARCHIVE)
- SQLite storage with FTS5 full-text search
- Semantic compression and relevance scoring
- Auto-archive and auto-promote functionality
- LRU caching with TTL support
- Performance telemetry and health monitoring
- Interactive CLI with terminal UI
- Multi-language support (English, Russian)
- Prompt templates system
- Batch operations (import/delete)
- Export to JSON and Markdown
- 306 comprehensive tests

### MCP Tools
- `context_get` - Load project context
- `context_add` - Add new context entry
- `context_search` - Search context
- `context_focus` - Set work focus
- `context_update` - Update entry
- `context_delete` - Delete entry
- `context_relate` - Create relationships
- `context_stats` - Get statistics
- `context_summarize` - Generate summary
