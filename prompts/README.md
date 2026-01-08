# Context-MCP Prompts / Промпты

Place your prompt templates here. They will appear in the `/prompts` command.

Размещайте ваши шаблоны промптов здесь. Они появятся в команде `/prompts`.

## Format / Формат

Each `.txt` or `.md` file in this directory is a prompt template.

Каждый файл `.txt` или `.md` в этой директории - шаблон промпта.

### File Structure / Структура файла

```
---
name: Template Name
description: Short description
category: coding|review|docs|debug|other
tags: tag1, tag2
---

Your prompt content here...
Use {variable} for placeholders.
```

### Example / Пример

```
---
name: Code Review
description: Review code for best practices
category: review
tags: code, quality
---

Please review the following code for:
- Best practices
- Potential bugs
- Performance issues

Code to review:
{code}
```
