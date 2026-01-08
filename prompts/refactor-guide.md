---
name: Refactoring Guide
name_ru: Руководство по рефакторингу
description: Plan and execute code refactoring
description_ru: Планирование и выполнение рефакторинга кода
category: coding
tags: refactor, clean-code, improvement
---

# Refactoring Request

## Current Code
```
{current_code}
```

## Problems with Current Implementation
{problems}

## Goals
{goals}

## Constraints
- Must maintain backward compatibility: {backward_compatible}
- Test coverage exists: {has_tests}
- Can break into multiple PRs: {multiple_prs}

---

Please help me refactor this code:

1. **Analysis**
   - Code smells identified
   - Complexity assessment
   - Dependencies mapping

2. **Refactoring Plan**
   - Step-by-step changes
   - Order of operations (safest approach)
   - Breaking changes to watch for

3. **Refactored Code**
   - Clean implementation
   - Comments explaining key decisions

4. **Verification**
   - How to verify the refactoring worked
   - Tests to add/modify

5. **Before/After Comparison**
   - What improved
   - Metrics (if applicable)
