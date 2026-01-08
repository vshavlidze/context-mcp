/**
 * Internationalization for Context-MCP CLI
 * Supports English and Russian
 */

export type Language = 'en' | 'ru';

export interface Translations {
  // General
  welcome: string;
  helpHint: string;
  goodbye: string;
  cancelled: string;
  back: string;
  cancel: string;
  yes: string;
  no: string;
  enterNumber: string;
  invalidOption: string;

  // Language selection
  selectLanguage: string;
  languageSet: string;

  // Commands
  commands: {
    contextManagement: string;
    get: string;
    add: string;
    search: string;
    list: string;
    delete: string;
    focus: string;
    import: string;
    prompts: string;
    optimization: string;
    cache: string;
    archive: string;
    promote: string;
    batch: string;
    monitoring: string;
    stats: string;
    health: string;
    perf: string;
    diff: string;
    other: string;
    export: string;
    clear: string;
    quit: string;
    lang: string;
    help: string;
  };

  // Add command
  add: {
    title: string;
    titlePrompt: string;
    contentPrompt: string;
    categoryPrompt: string;
    priorityPrompt: string;
    levelPrompt: string;
    tagsPrompt: string;
    success: string;
    titleRequired: string;
    contentRequired: string;
  };

  // Categories
  categories: {
    architecture: string;
    pattern: string;
    decision: string;
    api: string;
    dependency: string;
    bug: string;
    feature: string;
    config: string;
    security: string;
    performance: string;
  };

  // Priorities
  priorities: {
    critical: string;
    high: string;
    medium: string;
    low: string;
  };

  // Levels
  levels: {
    core: string;
    active: string;
    archive: string;
  };

  // Search
  search: {
    queryPrompt: string;
    prompt: string;
    searching: string;
    noResults: string;
    found: string;
    cancelled: string;
  };

  // Import
  import: {
    title: string;
    description: string[];
    formatPrompt: string;
    filePrompt: string;
    importing: string;
    success: string;
    failed: string;
    invalidFormat: string;
    fileNotFound: string;
    parseError: string;
  };

  // Stats
  stats: {
    title: string;
    totalEntries: string;
    totalTokens: string;
    coreTokens: string;
    compressionRatio: string;
  };

  // Focus
  focus: {
    title: string;
    description: string;
    taskPrompt: string;
    modulesPrompt: string;
    success: string;
    relevantLoaded: string;
  };

  // Delete
  delete: {
    idPrompt: string;
    prompt: string;
    confirmPrompt: string;
    confirm: string;
    success: string;
    notFound: string;
  };

  // List
  list: {
    noEntries: string;
    headers: string[];
  };

  // Cache
  cache: {
    title: string;
    cleared: string;
    enabled: string;
    disabled: string;
    queryCache: string;
    searchCache: string;
    snapshotCache: string;
    hits: string;
    misses: string;
    hitRate: string;
    entries: string;
    size: string;
    usage: string;
  };

  // Archive
  archive: {
    title: string;
    description: string[];
    confirmPrompt: string;
    confirm: string;
    running: string;
    noEntries: string;
    success: string;
  };

  // Promote
  promote: {
    title: string;
    description: string[];
    confirmPrompt: string;
    confirm: string;
    running: string;
    noEntries: string;
    success: string;
  };

  // Health
  health: {
    title: string;
    status: string;
    database: string;
    performance: string;
    cache: string;
    issues: string;
  };

  // Diff
  diff: {
    title: string;
    added: string;
    updated: string;
    invalidTimestamp: string;
  };

  // Export
  export: {
    formatPrompt: string;
    filenamePrompt: string;
    exporting: string;
    success: string;
    failed: string;
  };

  // Batch
  batch: {
    title: string;
    commands: string[];
    filePrompt: string;
    tagPrompt: string;
    importPrompt: string;
    deleteTagPrompt: string;
    noEntriesWithTag: string;
    foundEntries: string;
    confirmDelete: string;
    deleted: string;
  };

  // Errors
  errors: {
    unknownCommand: string;
    helpHint: string;
    loadFailed: string;
    searchFailed: string;
    addFailed: string;
    exportFailed: string;
    archiveFailed: string;
    promoteFailed: string;
    importFailed: string;
  };

  // Get context
  get: {
    loading: string;
    architecture: string;
    patterns: string;
    keyDecisions: string;
    currentFocus: string;
    tokenUsage: string;
  };

  // Prompts
  prompts: {
    title: string;
    description: string;
    noPrompts: string;
    selectPrompt: string;
    promptLoaded: string;
    promptCopied: string;
    variables: string;
    enterVariable: string;
    preview: string;
    actions: string;
    copy: string;
    addToContext: string;
    edit: string;
    back: string;
    saved: string;
    category: string;
    tags: string;
    openFolder: string;
    folderPath: string;
  };
}

export const translations: Record<Language, Translations> = {
  en: {
    welcome: 'Welcome to Context-MCP - Intelligent Context Manager',
    helpHint: 'Type /help for commands or /quit to exit',
    goodbye: 'Goodbye!',
    cancelled: 'Cancelled',
    back: '← Back',
    cancel: '✗ Cancel',
    yes: 'yes',
    no: 'no',
    enterNumber: 'Enter number (0 to go back)',
    invalidOption: 'Invalid option, please try again',

    selectLanguage: 'Select language / Выберите язык',
    languageSet: 'Language set to English',

    commands: {
      contextManagement: 'Context Management:',
      get: 'Load project context',
      add: 'Add new context entry',
      search: 'Search context',
      list: 'List entries [core|active|archive]',
      delete: 'Delete an entry',
      focus: 'Set current work focus',
      import: 'Import from text file',
      prompts: 'Prompt templates',
      optimization: 'Optimization:',
      cache: 'Cache stats [clear|on|off]',
      archive: 'Auto-archive old entries',
      promote: 'Auto-promote active entries',
      batch: 'Batch operations [import|delete]',
      monitoring: 'Monitoring:',
      stats: 'Show statistics',
      health: 'System health check',
      perf: 'Performance telemetry',
      diff: 'Show changes since time',
      other: 'Other:',
      export: 'Export context to file',
      clear: 'Clear screen',
      quit: 'Exit',
      lang: 'Change language',
      help: 'Show help',
    },

    add: {
      title: 'Add New Context',
      titlePrompt: 'Title',
      contentPrompt: 'Content/Description',
      categoryPrompt: 'Category',
      priorityPrompt: 'Priority',
      levelPrompt: 'Level',
      tagsPrompt: 'Tags (comma-separated)',
      success: 'Context added with ID',
      titleRequired: 'Cancelled - title is required',
      contentRequired: 'Cancelled - content is required',
    },

    categories: {
      architecture: 'architecture - System design',
      pattern: 'pattern - Code patterns',
      decision: 'decision - Why we chose X',
      api: 'api - API contracts',
      dependency: 'dependency - Dependencies',
      bug: 'bug - Known issues',
      feature: 'feature - Feature specs',
      config: 'config - Configuration',
      security: 'security - Security notes',
      performance: 'performance - Performance',
    },

    priorities: {
      critical: 'critical - Must always remember',
      high: 'high - Important',
      medium: 'medium - Normal',
      low: 'low - Nice to have',
    },

    levels: {
      core: 'core - Always in context (~500 tokens)',
      active: 'active - Current work context',
      archive: 'archive - Full details, searchable',
    },

    search: {
      queryPrompt: 'Search query',
      prompt: 'Search query',
      searching: 'Searching for',
      noResults: 'No results found for',
      found: 'Found {count} results (~{tokens} tokens)',
      cancelled: 'Search cancelled',
    },

    import: {
      title: 'Import Context from File',
      description: [
        'Supported formats:',
        '  • .txt - Plain text (one entry per paragraph)',
        '  • .md  - Markdown (headers become titles)',
        '  • .json - JSON array of entries',
        '',
        'Text file format example:',
        '  # Title of entry',
        '  Content goes here...',
        '  Tags: tag1, tag2',
        '  ---',
        '  # Another entry',
        '  More content...',
      ],
      formatPrompt: 'File format',
      filePrompt: 'File path',
      importing: 'Importing entries...',
      success: 'Imported {count} entries',
      failed: 'Failed to import {count} entries',
      invalidFormat: 'Invalid file format',
      fileNotFound: 'File not found',
      parseError: 'Failed to parse file',
    },

    stats: {
      title: 'Context Statistics',
      totalEntries: 'Total entries',
      totalTokens: 'Total tokens',
      coreTokens: 'Core tokens',
      compressionRatio: 'Compression ratio',
    },

    focus: {
      title: 'Set Work Focus',
      description: 'This optimizes which context is loaded',
      taskPrompt: 'What are you working on?',
      modulesPrompt: 'Related modules (comma-separated)',
      success: 'Focus set to: {task}',
      relevantLoaded: 'Relevant Context Loaded',
    },

    delete: {
      idPrompt: 'Entry ID to delete',
      prompt: 'Entry ID to delete',
      confirmPrompt: 'Delete this entry?',
      confirm: 'Delete this entry?',
      success: 'Entry deleted',
      notFound: 'Entry not found: {id}',
    },

    list: {
      noEntries: 'No entries found',
      headers: ['ID', 'Level', 'Category', 'Title'],
    },

    cache: {
      title: 'Cache Statistics',
      cleared: 'Cache cleared',
      enabled: 'Cache enabled',
      disabled: 'Cache disabled',
      queryCache: 'Query Cache',
      searchCache: 'Search Cache',
      snapshotCache: 'Snapshot Cache',
      hits: 'Hits',
      misses: 'Misses',
      hitRate: 'Hit Rate',
      entries: 'Entries',
      size: 'Size',
      usage: 'Usage: /cache [clear|on|off]',
    },

    archive: {
      title: 'Auto-Archive',
      description: [
        'This will move old, low-relevance entries to ARCHIVE level.',
        'Entries must be:',
        '  - In ACTIVE level',
        '  - Not accessed in 30+ days',
        '  - Relevance score below 0.3',
      ],
      confirmPrompt: 'Proceed with auto-archive?',
      confirm: 'Proceed with auto-archive?',
      running: 'Running auto-archive...',
      noEntries: 'No entries qualified for archiving',
      success: 'Archived {count} entries',
    },

    promote: {
      title: 'Auto-Promote',
      description: [
        'This will promote frequently accessed ARCHIVE entries to ACTIVE.',
        'Entries must be:',
        '  - In ARCHIVE level',
        '  - Accessed 3+ times in last 7 days',
      ],
      confirmPrompt: 'Proceed with auto-promote?',
      confirm: 'Proceed with auto-promote?',
      running: 'Running auto-promote...',
      noEntries: 'No entries qualified for promotion',
      success: 'Promoted {count} entries',
    },

    health: {
      title: 'System Health',
      status: 'Status',
      database: 'Database',
      performance: 'Performance',
      cache: 'Cache',
      issues: 'Issues Detected',
    },

    diff: {
      title: 'Changes Since',
      added: 'Added',
      updated: 'Updated',
      invalidTimestamp: 'Invalid timestamp. Use epoch milliseconds or ISO date.',
    },

    export: {
      formatPrompt: 'Export format',
      filenamePrompt: 'Filename',
      exporting: 'Exporting...',
      success: 'Exported to: {path}',
      failed: 'Export failed',
    },

    batch: {
      title: 'Batch Operations',
      commands: [
        'Available batch commands:',
        '  /batch import <file> - Import entries from JSON file',
        '  /batch delete <tag>  - Delete all entries with tag',
      ],
      filePrompt: 'JSON file path',
      tagPrompt: 'Tag to delete',
      importPrompt: 'JSON file path',
      deleteTagPrompt: 'Tag to delete',
      noEntriesWithTag: 'No entries found with tag: {tag}',
      foundEntries: 'Found {count} entries with tag "{tag}"',
      confirmDelete: 'Delete all these entries?',
      deleted: 'Deleted {count} entries',
    },

    errors: {
      unknownCommand: 'Unknown command',
      helpHint: 'Type /help for available commands',
      loadFailed: 'Failed to load context',
      searchFailed: 'Search failed',
      addFailed: 'Failed to add context',
      exportFailed: 'Export failed',
      archiveFailed: 'Auto-archive failed',
      promoteFailed: 'Auto-promote failed',
      importFailed: 'Import failed',
    },

    get: {
      loading: 'Loading context...',
      architecture: 'Architecture',
      patterns: 'Patterns',
      keyDecisions: 'Key Decisions',
      currentFocus: 'Current focus',
      tokenUsage: 'Token usage',
    },

    prompts: {
      title: 'Prompt Templates',
      description: 'Select a prompt template to use',
      noPrompts: 'No prompt templates found. Add .md or .txt files to the prompts folder.',
      selectPrompt: 'Select prompt',
      promptLoaded: 'Prompt loaded',
      promptCopied: 'Prompt copied to clipboard',
      variables: 'Variables to fill',
      enterVariable: 'Enter value for {variable}',
      preview: 'Preview',
      actions: 'What do you want to do?',
      copy: 'Copy to clipboard',
      addToContext: 'Add to context',
      edit: 'Edit variables',
      back: 'Back to list',
      saved: 'Prompt saved to context',
      category: 'Category',
      tags: 'Tags',
      openFolder: 'Open prompts folder',
      folderPath: 'Prompts folder',
    },
  },

  ru: {
    welcome: 'Добро пожаловать в Context-MCP - Умный менеджер контекста',
    helpHint: 'Введите /help для списка команд или /quit для выхода',
    goodbye: 'До свидания!',
    cancelled: 'Отменено',
    back: '← Назад',
    cancel: '✗ Отмена',
    yes: 'да',
    no: 'нет',
    enterNumber: 'Введите номер (0 для возврата)',
    invalidOption: 'Неверный вариант, попробуйте снова',

    selectLanguage: 'Select language / Выберите язык',
    languageSet: 'Язык изменён на русский',

    commands: {
      contextManagement: 'Управление контекстом:',
      get: 'Загрузить контекст проекта',
      add: 'Добавить новую запись',
      search: 'Поиск по контексту',
      list: 'Список записей [core|active|archive]',
      delete: 'Удалить запись',
      focus: 'Установить фокус работы',
      import: 'Импорт из текстового файла',
      prompts: 'Шаблоны промптов',
      optimization: 'Оптимизация:',
      cache: 'Статистика кэша [clear|on|off]',
      archive: 'Авто-архивация старых записей',
      promote: 'Авто-продвижение активных записей',
      batch: 'Пакетные операции [import|delete]',
      monitoring: 'Мониторинг:',
      stats: 'Показать статистику',
      health: 'Проверка здоровья системы',
      perf: 'Телеметрия производительности',
      diff: 'Показать изменения за время',
      other: 'Другое:',
      export: 'Экспорт контекста в файл',
      clear: 'Очистить экран',
      quit: 'Выход',
      lang: 'Сменить язык',
      help: 'Показать справку',
    },

    add: {
      title: 'Добавить новый контекст',
      titlePrompt: 'Заголовок',
      contentPrompt: 'Содержание/Описание',
      categoryPrompt: 'Категория',
      priorityPrompt: 'Приоритет',
      levelPrompt: 'Уровень',
      tagsPrompt: 'Теги (через запятую)',
      success: 'Контекст добавлен с ID',
      titleRequired: 'Отменено - заголовок обязателен',
      contentRequired: 'Отменено - содержание обязательно',
    },

    categories: {
      architecture: 'architecture - Архитектура системы',
      pattern: 'pattern - Паттерны кода',
      decision: 'decision - Почему выбрали X',
      api: 'api - API контракты',
      dependency: 'dependency - Зависимости',
      bug: 'bug - Известные проблемы',
      feature: 'feature - Спецификации фич',
      config: 'config - Конфигурация',
      security: 'security - Безопасность',
      performance: 'performance - Производительность',
    },

    priorities: {
      critical: 'critical - Всегда помнить',
      high: 'high - Важно',
      medium: 'medium - Обычный',
      low: 'low - Желательно',
    },

    levels: {
      core: 'core - Всегда в контексте (~500 токенов)',
      active: 'active - Текущий рабочий контекст',
      archive: 'archive - Полные детали, поиск',
    },

    search: {
      queryPrompt: 'Поисковый запрос',
      prompt: 'Поисковый запрос',
      searching: 'Поиск по запросу',
      noResults: 'Ничего не найдено по запросу',
      found: 'Найдено {count} результатов (~{tokens} токенов)',
      cancelled: 'Поиск отменён',
    },

    import: {
      title: 'Импорт контекста из файла',
      description: [
        'Поддерживаемые форматы:',
        '  • .txt - Текст (одна запись на параграф)',
        '  • .md  - Markdown (заголовки = названия)',
        '  • .json - JSON массив записей',
        '',
        'Пример формата текстового файла:',
        '  # Заголовок записи',
        '  Содержание здесь...',
        '  Теги: тег1, тег2',
        '  ---',
        '  # Другая запись',
        '  Ещё контент...',
      ],
      formatPrompt: 'Формат файла',
      filePrompt: 'Путь к файлу',
      importing: 'Импортирую записи...',
      success: 'Импортировано {count} записей',
      failed: 'Не удалось импортировать {count} записей',
      invalidFormat: 'Неверный формат файла',
      fileNotFound: 'Файл не найден',
      parseError: 'Ошибка чтения файла',
    },

    stats: {
      title: 'Статистика контекста',
      totalEntries: 'Всего записей',
      totalTokens: 'Всего токенов',
      coreTokens: 'Токенов в ядре',
      compressionRatio: 'Коэффициент сжатия',
    },

    focus: {
      title: 'Установить фокус работы',
      description: 'Это оптимизирует загружаемый контекст',
      taskPrompt: 'Над чем вы работаете?',
      modulesPrompt: 'Связанные модули (через запятую)',
      success: 'Фокус установлен на: {task}',
      relevantLoaded: 'Загружен релевантный контекст',
    },

    delete: {
      idPrompt: 'ID записи для удаления',
      prompt: 'ID записи для удаления',
      confirmPrompt: 'Удалить эту запись?',
      confirm: 'Удалить эту запись?',
      success: 'Запись удалена',
      notFound: 'Запись не найдена: {id}',
    },

    list: {
      noEntries: 'Записи не найдены',
      headers: ['ID', 'Уровень', 'Категория', 'Заголовок'],
    },

    cache: {
      title: 'Статистика кэша',
      cleared: 'Кэш очищен',
      enabled: 'Кэш включён',
      disabled: 'Кэш выключен',
      queryCache: 'Кэш запросов',
      searchCache: 'Кэш поиска',
      snapshotCache: 'Кэш снимков',
      hits: 'Попадания',
      misses: 'Промахи',
      hitRate: 'Процент попаданий',
      entries: 'Записей',
      size: 'Размер',
      usage: 'Использование: /cache [clear|on|off]',
    },

    archive: {
      title: 'Авто-архивация',
      description: [
        'Переместит старые записи с низкой релевантностью в ARCHIVE.',
        'Критерии записей:',
        '  - Уровень ACTIVE',
        '  - Не использовались 30+ дней',
        '  - Релевантность ниже 0.3',
      ],
      confirmPrompt: 'Выполнить авто-архивацию?',
      confirm: 'Выполнить авто-архивацию?',
      running: 'Выполняю авто-архивацию...',
      noEntries: 'Нет записей для архивации',
      success: 'Архивировано {count} записей',
    },

    promote: {
      title: 'Авто-продвижение',
      description: [
        'Повысит часто используемые записи из ARCHIVE в ACTIVE.',
        'Критерии записей:',
        '  - Уровень ARCHIVE',
        '  - Использовались 3+ раз за 7 дней',
      ],
      confirmPrompt: 'Выполнить авто-продвижение?',
      confirm: 'Выполнить авто-продвижение?',
      running: 'Выполняю авто-продвижение...',
      noEntries: 'Нет записей для продвижения',
      success: 'Продвинуто {count} записей',
    },

    health: {
      title: 'Здоровье системы',
      status: 'Статус',
      database: 'База данных',
      performance: 'Производительность',
      cache: 'Кэш',
      issues: 'Обнаружены проблемы',
    },

    diff: {
      title: 'Изменения с',
      added: 'Добавлено',
      updated: 'Обновлено',
      invalidTimestamp: 'Неверная метка времени. Используйте миллисекунды или ISO дату.',
    },

    export: {
      formatPrompt: 'Формат экспорта',
      filenamePrompt: 'Имя файла',
      exporting: 'Экспортирую...',
      success: 'Экспортировано в: {path}',
      failed: 'Ошибка экспорта',
    },

    batch: {
      title: 'Пакетные операции',
      commands: [
        'Доступные команды:',
        '  /batch import <файл> - Импорт из JSON',
        '  /batch delete <тег>  - Удалить все с тегом',
      ],
      filePrompt: 'Путь к JSON файлу',
      tagPrompt: 'Тег для удаления',
      importPrompt: 'Путь к JSON файлу',
      deleteTagPrompt: 'Тег для удаления',
      noEntriesWithTag: 'Нет записей с тегом: {tag}',
      foundEntries: 'Найдено {count} записей с тегом "{tag}"',
      confirmDelete: 'Удалить все эти записи?',
      deleted: 'Удалено {count} записей',
    },

    errors: {
      unknownCommand: 'Неизвестная команда',
      helpHint: 'Введите /help для списка команд',
      loadFailed: 'Не удалось загрузить контекст',
      searchFailed: 'Ошибка поиска',
      addFailed: 'Не удалось добавить контекст',
      exportFailed: 'Ошибка экспорта',
      archiveFailed: 'Ошибка авто-архивации',
      promoteFailed: 'Ошибка авто-продвижения',
      importFailed: 'Ошибка импорта',
    },

    get: {
      loading: 'Загрузка контекста...',
      architecture: 'Архитектура',
      patterns: 'Паттерны',
      keyDecisions: 'Ключевые решения',
      currentFocus: 'Текущий фокус',
      tokenUsage: 'Использование токенов',
    },

    prompts: {
      title: 'Шаблоны промптов',
      description: 'Выберите шаблон промпта для использования',
      noPrompts: 'Шаблоны не найдены. Добавьте .md или .txt файлы в папку prompts.',
      selectPrompt: 'Выберите промпт',
      promptLoaded: 'Промпт загружен',
      promptCopied: 'Промпт скопирован в буфер',
      variables: 'Переменные для заполнения',
      enterVariable: 'Введите значение для {variable}',
      preview: 'Предпросмотр',
      actions: 'Что вы хотите сделать?',
      copy: 'Копировать в буфер',
      addToContext: 'Добавить в контекст',
      edit: 'Редактировать переменные',
      back: 'Назад к списку',
      saved: 'Промпт сохранён в контекст',
      category: 'Категория',
      tags: 'Теги',
      openFolder: 'Открыть папку промптов',
      folderPath: 'Папка промптов',
    },
  },
};

// Current language state
let currentLanguage: Language = 'en';

export function setLanguage(lang: Language): void {
  currentLanguage = lang;
}

export function getLanguage(): Language {
  return currentLanguage;
}

export function t(): Translations {
  return translations[currentLanguage];
}

// Helper to interpolate strings like "Found {count} results"
export function interpolate(str: string, params: Record<string, string | number>): string {
  let result = str;
  for (const [key, value] of Object.entries(params)) {
    result = result.replace(`{${key}}`, String(value));
  }
  return result;
}
