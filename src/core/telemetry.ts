/**
 * Telemetry and Performance Metrics
 *
 * Provides insights into:
 * - Query performance
 * - Cache effectiveness
 * - Memory usage
 * - Operation timing
 */

export interface OperationMetric {
  operation: string;
  duration: number;
  timestamp: number;
  success: boolean;
  metadata?: Record<string, unknown>;
}

export interface PerformanceSnapshot {
  timestamp: number;
  memoryUsage: {
    heapUsed: number;
    heapTotal: number;
    external: number;
    rss: number;
  };
  operationCounts: Record<string, number>;
  averageDurations: Record<string, number>;
  cacheStats?: {
    hitRate: number;
    size: number;
    entryCount: number;
  };
}

export interface TelemetryConfig {
  enabled: boolean;
  maxMetrics: number;        // Max metrics to keep in memory
  snapshotInterval: number;  // Interval for performance snapshots (ms)
  slowThreshold: number;     // Threshold for slow operation warnings (ms)
}

export interface OperationStats {
  count: number;
  avgDuration: number;
  minDuration: number;
  maxDuration: number;
  p95Duration: number;
  successRate: number;
}

const DEFAULT_CONFIG: TelemetryConfig = {
  enabled: true,
  maxMetrics: 1000,
  snapshotInterval: 60000,  // 1 minute
  slowThreshold: 100,       // 100ms
};

export class Telemetry {
  private config: TelemetryConfig;
  private metrics: OperationMetric[] = [];
  private snapshots: PerformanceSnapshot[] = [];
  private operationCounts: Map<string, number> = new Map();
  private operationDurations: Map<string, number[]> = new Map();
  private snapshotTimer: NodeJS.Timeout | null = null;
  private onSlowOperation?: (metric: OperationMetric) => void;

  constructor(config: Partial<TelemetryConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    if (this.config.enabled && this.config.snapshotInterval > 0) {
      this.startSnapshots();
    }
  }

  /**
   * Record an operation metric
   */
  record(operation: string, duration: number, success: boolean = true, metadata?: Record<string, unknown>): void {
    if (!this.config.enabled) return;

    const metric: OperationMetric = {
      operation,
      duration,
      timestamp: Date.now(),
      success,
      metadata,
    };

    this.metrics.push(metric);

    // Update aggregates
    this.operationCounts.set(operation, (this.operationCounts.get(operation) || 0) + 1);

    const durations = this.operationDurations.get(operation) || [];
    durations.push(duration);
    if (durations.length > 100) {
      durations.shift(); // Keep last 100 durations
    }
    this.operationDurations.set(operation, durations);

    // Trim metrics if needed
    while (this.metrics.length > this.config.maxMetrics) {
      this.metrics.shift();
    }

    // Check for slow operations
    if (duration > this.config.slowThreshold && this.onSlowOperation) {
      this.onSlowOperation(metric);
    }
  }

  /**
   * Time an async operation
   */
  async time<T>(operation: string, fn: () => Promise<T>, metadata?: Record<string, unknown>): Promise<T> {
    const start = performance.now();
    let success = true;

    try {
      return await fn();
    } catch (error) {
      success = false;
      throw error;
    } finally {
      const duration = performance.now() - start;
      this.record(operation, duration, success, metadata);
    }
  }

  /**
   * Time a sync operation
   */
  timeSync<T>(operation: string, fn: () => T, metadata?: Record<string, unknown>): T {
    const start = performance.now();
    let success = true;

    try {
      return fn();
    } catch (error) {
      success = false;
      throw error;
    } finally {
      const duration = performance.now() - start;
      this.record(operation, duration, success, metadata);
    }
  }

  /**
   * Get metrics for a specific operation
   */
  getOperationMetrics(operation: string): OperationStats {
    const operationMetrics = this.metrics.filter(m => m.operation === operation);

    if (operationMetrics.length === 0) {
      return {
        count: 0,
        avgDuration: 0,
        minDuration: 0,
        maxDuration: 0,
        p95Duration: 0,
        successRate: 0,
      };
    }

    const durations = operationMetrics.map(m => m.duration).sort((a, b) => a - b);
    const successCount = operationMetrics.filter(m => m.success).length;

    return {
      count: operationMetrics.length,
      avgDuration: durations.reduce((a, b) => a + b, 0) / durations.length,
      minDuration: durations[0],
      maxDuration: durations[durations.length - 1],
      p95Duration: durations[Math.floor(durations.length * 0.95)] || durations[durations.length - 1],
      successRate: successCount / operationMetrics.length,
    };
  }

  /**
   * Get all operation summaries
   */
  getAllOperationSummaries(): Record<string, OperationStats> {
    const operations = new Set(this.metrics.map(m => m.operation));
    const result: Record<string, OperationStats> = {};

    for (const op of operations) {
      result[op] = this.getOperationMetrics(op);
    }

    return result;
  }

  /**
   * Get recent metrics
   */
  getRecentMetrics(count: number = 100): OperationMetric[] {
    return this.metrics.slice(-count);
  }

  /**
   * Get slow operations
   */
  getSlowOperations(threshold?: number): OperationMetric[] {
    const t = threshold ?? this.config.slowThreshold;
    return this.metrics.filter(m => m.duration > t);
  }

  /**
   * Create a performance snapshot
   */
  createSnapshot(cacheStats?: PerformanceSnapshot['cacheStats']): PerformanceSnapshot {
    const memUsage = process.memoryUsage();

    const averageDurations: Record<string, number> = {};
    for (const [op, durations] of this.operationDurations) {
      if (durations.length > 0) {
        averageDurations[op] = durations.reduce((a, b) => a + b, 0) / durations.length;
      }
    }

    const snapshot: PerformanceSnapshot = {
      timestamp: Date.now(),
      memoryUsage: {
        heapUsed: memUsage.heapUsed,
        heapTotal: memUsage.heapTotal,
        external: memUsage.external,
        rss: memUsage.rss,
      },
      operationCounts: Object.fromEntries(this.operationCounts),
      averageDurations,
      cacheStats,
    };

    this.snapshots.push(snapshot);

    // Keep last 60 snapshots (1 hour at 1 minute intervals)
    while (this.snapshots.length > 60) {
      this.snapshots.shift();
    }

    return snapshot;
  }

  /**
   * Get performance trend
   */
  getPerformanceTrend(operation: string): {
    timestamps: number[];
    durations: number[];
    trend: 'improving' | 'degrading' | 'stable';
  } {
    const opMetrics = this.metrics.filter(m => m.operation === operation);

    if (opMetrics.length < 10) {
      return { timestamps: [], durations: [], trend: 'stable' };
    }

    const recent = opMetrics.slice(-50);
    const timestamps = recent.map(m => m.timestamp);
    const durations = recent.map(m => m.duration);

    // Simple linear regression to determine trend
    const n = durations.length;
    const sumX = timestamps.reduce((a, b) => a + b, 0);
    const sumY = durations.reduce((a, b) => a + b, 0);
    const sumXY = timestamps.reduce((acc, x, i) => acc + x * durations[i], 0);
    const sumXX = timestamps.reduce((acc, x) => acc + x * x, 0);

    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);

    let trend: 'improving' | 'degrading' | 'stable';
    if (slope > 0.0001) {
      trend = 'degrading';
    } else if (slope < -0.0001) {
      trend = 'improving';
    } else {
      trend = 'stable';
    }

    return { timestamps, durations, trend };
  }

  /**
   * Get memory usage history
   */
  getMemoryHistory(): Array<{ timestamp: number; heapUsed: number }> {
    return this.snapshots.map(s => ({
      timestamp: s.timestamp,
      heapUsed: s.memoryUsage.heapUsed,
    }));
  }

  /**
   * Set callback for slow operations
   */
  onSlow(callback: (metric: OperationMetric) => void): void {
    this.onSlowOperation = callback;
  }

  /**
   * Get health report
   */
  getHealthReport(): {
    status: 'healthy' | 'warning' | 'critical';
    issues: string[];
    metrics: {
      totalOperations: number;
      slowOperations: number;
      errorRate: number;
      memoryUsage: number;
    };
  } {
    const issues: string[] = [];
    const memUsage = process.memoryUsage();
    const slowOps = this.getSlowOperations();
    const failedOps = this.metrics.filter(m => !m.success);

    const totalOps = this.metrics.length;
    const errorRate = totalOps > 0 ? failedOps.length / totalOps : 0;
    const slowRate = totalOps > 0 ? slowOps.length / totalOps : 0;
    const memoryPercentage = memUsage.heapUsed / memUsage.heapTotal;

    // Check for issues
    if (errorRate > 0.1) {
      issues.push(`High error rate: ${(errorRate * 100).toFixed(1)}%`);
    }
    if (slowRate > 0.2) {
      issues.push(`Many slow operations: ${(slowRate * 100).toFixed(1)}%`);
    }
    if (memoryPercentage > 0.9) {
      issues.push(`High memory usage: ${(memoryPercentage * 100).toFixed(1)}%`);
    }

    let status: 'healthy' | 'warning' | 'critical';
    if (issues.length === 0) {
      status = 'healthy';
    } else if (errorRate > 0.2 || memoryPercentage > 0.95) {
      status = 'critical';
    } else {
      status = 'warning';
    }

    return {
      status,
      issues,
      metrics: {
        totalOperations: totalOps,
        slowOperations: slowOps.length,
        errorRate,
        memoryUsage: memoryPercentage,
      },
    };
  }

  /**
   * Reset all metrics
   */
  reset(): void {
    this.metrics = [];
    this.snapshots = [];
    this.operationCounts.clear();
    this.operationDurations.clear();
  }

  /**
   * Stop telemetry
   */
  stop(): void {
    if (this.snapshotTimer) {
      clearInterval(this.snapshotTimer);
      this.snapshotTimer = null;
    }
  }

  /**
   * Export metrics for analysis
   */
  export(): {
    metrics: OperationMetric[];
    snapshots: PerformanceSnapshot[];
    summaries: Record<string, OperationStats>;
  } {
    return {
      metrics: [...this.metrics],
      snapshots: [...this.snapshots],
      summaries: this.getAllOperationSummaries(),
    };
  }

  // Private methods

  private startSnapshots(): void {
    this.snapshotTimer = setInterval(() => {
      this.createSnapshot();
    }, this.config.snapshotInterval);

    if (this.snapshotTimer.unref) {
      this.snapshotTimer.unref();
    }
  }
}

// Global telemetry instance
let globalTelemetry: Telemetry | null = null;

export function getTelemetry(): Telemetry {
  if (!globalTelemetry) {
    globalTelemetry = new Telemetry();
  }
  return globalTelemetry;
}

export function setGlobalTelemetry(telemetry: Telemetry): void {
  globalTelemetry = telemetry;
}
