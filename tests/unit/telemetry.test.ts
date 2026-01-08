/**
 * Telemetry Tests
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Telemetry, getTelemetry, setGlobalTelemetry } from '../../src/core/telemetry.js';

describe('Telemetry', () => {
  let telemetry: Telemetry;

  beforeEach(() => {
    telemetry = new Telemetry({
      enabled: true,
      maxMetrics: 100,
      snapshotInterval: 0, // Disable auto snapshots for tests
      slowThreshold: 50,
    });
  });

  afterEach(() => {
    telemetry.stop();
  });

  describe('Recording Metrics', () => {
    it('should record operation metrics', () => {
      telemetry.record('db.query', 10);
      telemetry.record('db.query', 20);

      const metrics = telemetry.getRecentMetrics();
      expect(metrics.length).toBe(2);
      expect(metrics[0].operation).toBe('db.query');
      expect(metrics[0].duration).toBe(10);
    });

    it('should record success/failure status', () => {
      telemetry.record('db.query', 10, true);
      telemetry.record('db.query', 20, false);

      const metrics = telemetry.getRecentMetrics();
      expect(metrics[0].success).toBe(true);
      expect(metrics[1].success).toBe(false);
    });

    it('should include metadata', () => {
      telemetry.record('db.query', 10, true, { table: 'users' });

      const metrics = telemetry.getRecentMetrics();
      expect(metrics[0].metadata).toEqual({ table: 'users' });
    });

    it('should respect maxMetrics limit', () => {
      for (let i = 0; i < 150; i++) {
        telemetry.record('op', i);
      }

      const metrics = telemetry.getRecentMetrics(200);
      expect(metrics.length).toBe(100); // maxMetrics is 100
    });

    it('should not record when disabled', () => {
      const disabledTelemetry = new Telemetry({ enabled: false });
      disabledTelemetry.record('op', 10);

      expect(disabledTelemetry.getRecentMetrics().length).toBe(0);
      disabledTelemetry.stop();
    });
  });

  describe('Timing Operations', () => {
    it('should time async operations', async () => {
      const result = await telemetry.time('async.op', async () => {
        await new Promise(r => setTimeout(r, 20));
        return 'result';
      });

      expect(result).toBe('result');
      const metrics = telemetry.getRecentMetrics();
      expect(metrics.length).toBe(1);
      expect(metrics[0].duration).toBeGreaterThanOrEqual(15);
      expect(metrics[0].success).toBe(true);
    });

    it('should record failure for async errors', async () => {
      await expect(telemetry.time('async.op', async () => {
        throw new Error('Test error');
      })).rejects.toThrow('Test error');

      const metrics = telemetry.getRecentMetrics();
      expect(metrics[0].success).toBe(false);
    });

    it('should time sync operations', () => {
      const result = telemetry.timeSync('sync.op', () => {
        let sum = 0;
        for (let i = 0; i < 1000; i++) sum += i;
        return sum;
      });

      expect(result).toBe(499500);
      const metrics = telemetry.getRecentMetrics();
      expect(metrics.length).toBe(1);
      expect(metrics[0].success).toBe(true);
    });

    it('should record failure for sync errors', () => {
      expect(() => telemetry.timeSync('sync.op', () => {
        throw new Error('Test error');
      })).toThrow('Test error');

      const metrics = telemetry.getRecentMetrics();
      expect(metrics[0].success).toBe(false);
    });
  });

  describe('Operation Metrics', () => {
    it('should calculate operation statistics', () => {
      telemetry.record('db.query', 10, true);
      telemetry.record('db.query', 20, true);
      telemetry.record('db.query', 30, true);
      telemetry.record('db.query', 100, false);

      const stats = telemetry.getOperationMetrics('db.query');

      expect(stats.count).toBe(4);
      expect(stats.avgDuration).toBe(40);
      expect(stats.minDuration).toBe(10);
      expect(stats.maxDuration).toBe(100);
      expect(stats.successRate).toBe(0.75);
    });

    it('should return zeros for unknown operations', () => {
      const stats = telemetry.getOperationMetrics('unknown');

      expect(stats.count).toBe(0);
      expect(stats.avgDuration).toBe(0);
      expect(stats.successRate).toBe(0);
    });

    it('should get all operation summaries', () => {
      telemetry.record('op1', 10);
      telemetry.record('op2', 20);
      telemetry.record('op1', 30);

      const summaries = telemetry.getAllOperationSummaries();

      expect(Object.keys(summaries)).toContain('op1');
      expect(Object.keys(summaries)).toContain('op2');
      expect(summaries.op1.count).toBe(2);
      expect(summaries.op2.count).toBe(1);
    });
  });

  describe('Slow Operations', () => {
    it('should identify slow operations', () => {
      telemetry.record('fast', 10);
      telemetry.record('slow', 100);
      telemetry.record('medium', 40);

      const slowOps = telemetry.getSlowOperations();

      expect(slowOps.length).toBe(1);
      expect(slowOps[0].operation).toBe('slow');
    });

    it('should accept custom threshold', () => {
      telemetry.record('op1', 30);
      telemetry.record('op2', 60);

      expect(telemetry.getSlowOperations(25).length).toBe(2);
      expect(telemetry.getSlowOperations(50).length).toBe(1);
    });

    it('should trigger callback for slow operations', () => {
      const callback = vi.fn();
      telemetry.onSlow(callback);

      telemetry.record('fast', 10);
      expect(callback).not.toHaveBeenCalled();

      telemetry.record('slow', 100);
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback.mock.calls[0][0].operation).toBe('slow');
    });
  });

  describe('Performance Snapshots', () => {
    it('should create performance snapshots', () => {
      telemetry.record('op1', 10);
      telemetry.record('op1', 20);
      telemetry.record('op2', 30);

      const snapshot = telemetry.createSnapshot();

      expect(snapshot.timestamp).toBeDefined();
      expect(snapshot.memoryUsage.heapUsed).toBeGreaterThan(0);
      expect(snapshot.operationCounts.op1).toBe(2);
      expect(snapshot.operationCounts.op2).toBe(1);
      expect(snapshot.averageDurations.op1).toBe(15);
    });

    it('should include cache stats if provided', () => {
      const cacheStats = {
        hitRate: 0.8,
        size: 1024,
        entryCount: 10,
      };

      const snapshot = telemetry.createSnapshot(cacheStats);

      expect(snapshot.cacheStats).toEqual(cacheStats);
    });
  });

  describe('Performance Trends', () => {
    it('should detect stable performance', () => {
      // Use exactly the same duration to ensure stable trend
      for (let i = 0; i < 20; i++) {
        telemetry.record('op', 10);
      }

      const trend = telemetry.getPerformanceTrend('op');

      expect(trend.durations.length).toBe(20);
      expect(trend.trend).toBe('stable');
    });

    it('should return stable for insufficient data', () => {
      telemetry.record('op', 10);

      const trend = telemetry.getPerformanceTrend('op');

      expect(trend.trend).toBe('stable');
      expect(trend.durations.length).toBe(0);
    });
  });

  describe('Health Report', () => {
    it('should report healthy status', () => {
      for (let i = 0; i < 10; i++) {
        telemetry.record('op', 10, true);
      }

      const report = telemetry.getHealthReport();

      expect(report.status).toBe('healthy');
      expect(report.issues.length).toBe(0);
    });

    it('should report warning for slow operations', () => {
      for (let i = 0; i < 5; i++) {
        telemetry.record('slow', 100);
      }

      const report = telemetry.getHealthReport();

      expect(report.status).toBe('warning');
      expect(report.issues.some(i => i.includes('slow'))).toBe(true);
    });

    it('should report issues for high error rate', () => {
      for (let i = 0; i < 5; i++) {
        telemetry.record('op', 10, false);
      }
      for (let i = 0; i < 3; i++) {
        telemetry.record('op', 10, true);
      }

      const report = telemetry.getHealthReport();

      expect(report.issues.some(i => i.includes('error rate'))).toBe(true);
    });

    it('should include metrics in report', () => {
      telemetry.record('op', 100);
      telemetry.record('op', 10, false);

      const report = telemetry.getHealthReport();

      expect(report.metrics.totalOperations).toBe(2);
      expect(report.metrics.slowOperations).toBe(1);
      expect(report.metrics.errorRate).toBe(0.5);
    });
  });

  describe('Export and Reset', () => {
    it('should export all data', () => {
      telemetry.record('op1', 10);
      telemetry.record('op2', 20);
      telemetry.createSnapshot();

      const exported = telemetry.export();

      expect(exported.metrics.length).toBe(2);
      expect(exported.snapshots.length).toBe(1);
      expect(Object.keys(exported.summaries).length).toBe(2);
    });

    it('should reset all data', () => {
      telemetry.record('op', 10);
      telemetry.createSnapshot();

      telemetry.reset();

      expect(telemetry.getRecentMetrics().length).toBe(0);
      expect(telemetry.export().snapshots.length).toBe(0);
    });
  });

  describe('Global Telemetry', () => {
    it('should return global instance', () => {
      const t1 = getTelemetry();
      const t2 = getTelemetry();

      expect(t1).toBe(t2);
    });

    it('should allow setting global instance', () => {
      const custom = new Telemetry({ maxMetrics: 50 });
      setGlobalTelemetry(custom);

      expect(getTelemetry()).toBe(custom);
      custom.stop();
    });
  });

  describe('Memory History', () => {
    it('should track memory usage over snapshots', () => {
      telemetry.createSnapshot();
      telemetry.createSnapshot();
      telemetry.createSnapshot();

      const history = telemetry.getMemoryHistory();

      expect(history.length).toBe(3);
      history.forEach(h => {
        expect(h.timestamp).toBeDefined();
        expect(h.heapUsed).toBeGreaterThan(0);
      });
    });
  });
});
