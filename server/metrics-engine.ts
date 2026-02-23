import * as ss from "simple-statistics";

export interface MetricPoint {
  timestamp: number;
  sensorId: string;
  value: number;
}

export interface ProcessedPoint {
  timestamp: number;
  time: string;
  values: Record<string, number>;
  anomalies: Record<string, boolean>;
}

export class MetricsEngine {
  private buffers: Map<string, MetricPoint[]> = new Map();
  private maxBufferSize = 500;

  ingest(point: MetricPoint) {
    const key = point.sensorId;
    if (!this.buffers.has(key)) {
      this.buffers.set(key, []);
    }
    const buffer = this.buffers.get(key)!;
    buffer.push(point);
    if (buffer.length > this.maxBufferSize) {
      buffer.shift();
    }
  }

  getBuffer(sensorId: string): MetricPoint[] {
    return this.buffers.get(sensorId) || [];
  }

  getSensorIds(): string[] {
    return Array.from(this.buffers.keys());
  }

  simpleMovingAverage(sensorId: string, windowSize: number): { timestamp: number; value: number }[] {
    const buffer = this.getBuffer(sensorId);
    if (buffer.length < windowSize) return buffer.map(p => ({ timestamp: p.timestamp, value: p.value }));

    const values = buffer.map(p => p.value);
    const result: { timestamp: number; value: number }[] = [];

    for (let i = 0; i < values.length; i++) {
      const windowStart = Math.max(0, i - windowSize + 1);
      const window = values.slice(windowStart, i + 1);
      result.push({
        timestamp: buffer[i].timestamp,
        value: ss.mean(window),
      });
    }
    return result;
  }

  exponentialMovingAverage(sensorId: string, windowSize: number): { timestamp: number; value: number }[] {
    const buffer = this.getBuffer(sensorId);
    if (buffer.length === 0) return [];

    const values = buffer.map(p => p.value);
    const k = 2 / (windowSize + 1);
    const result: { timestamp: number; value: number }[] = [{ timestamp: buffer[0].timestamp, value: values[0] }];

    for (let i = 1; i < values.length; i++) {
      const prev = result[i - 1].value;
      result.push({
        timestamp: buffer[i].timestamp,
        value: values[i] * k + prev * (1 - k),
      });
    }
    return result;
  }

  rollingMedian(sensorId: string, windowSize: number): { timestamp: number; value: number }[] {
    const buffer = this.getBuffer(sensorId);
    if (buffer.length === 0) return [];

    const values = buffer.map(p => p.value);
    const result: { timestamp: number; value: number }[] = [];

    for (let i = 0; i < values.length; i++) {
      const windowStart = Math.max(0, i - windowSize + 1);
      const window = values.slice(windowStart, i + 1);
      result.push({
        timestamp: buffer[i].timestamp,
        value: ss.median(window),
      });
    }
    return result;
  }

  detectAnomaliesThreshold(
    sensorId: string,
    upperThreshold?: number,
    lowerThreshold?: number
  ): { timestamp: number; value: number; isAnomaly: boolean }[] {
    const buffer = this.getBuffer(sensorId);
    return buffer.map(p => ({
      timestamp: p.timestamp,
      value: p.value,
      isAnomaly:
        (upperThreshold !== undefined && p.value > upperThreshold) ||
        (lowerThreshold !== undefined && p.value < lowerThreshold),
    }));
  }

  detectAnomaliesZScore(
    sensorId: string,
    threshold: number = 2
  ): { timestamp: number; value: number; isAnomaly: boolean; zScore: number }[] {
    const buffer = this.getBuffer(sensorId);
    if (buffer.length < 3) return buffer.map(p => ({ timestamp: p.timestamp, value: p.value, isAnomaly: false, zScore: 0 }));

    const values = buffer.map(p => p.value);
    const mean = ss.mean(values);
    const stddev = ss.standardDeviation(values);

    if (stddev === 0) return buffer.map(p => ({ timestamp: p.timestamp, value: p.value, isAnomaly: false, zScore: 0 }));

    return buffer.map(p => {
      const zScore = (p.value - mean) / stddev;
      return {
        timestamp: p.timestamp,
        value: p.value,
        isAnomaly: Math.abs(zScore) > threshold,
        zScore,
      };
    });
  }

  computeDerived(formula: string, inputMetrics: string[]): { timestamp: number; value: number }[] {
    if (inputMetrics.length === 0) return [];

    const buffers = inputMetrics.map(id => this.getBuffer(id));
    const minLen = Math.min(...buffers.map(b => b.length));
    if (minLen === 0) return [];

    const result: { timestamp: number; value: number }[] = [];

    for (let i = 0; i < minLen; i++) {
      const vars: Record<string, number> = {};
      inputMetrics.forEach((id, idx) => {
        vars[id] = buffers[idx][buffers[idx].length - minLen + i].value;
      });

      try {
        let expr = formula;
        for (const [key, val] of Object.entries(vars)) {
          expr = expr.replace(new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), String(val));
        }
        const value = Function(`"use strict"; return (${expr})`)();
        result.push({ timestamp: buffers[0][buffers[0].length - minLen + i].timestamp, value });
      } catch {
        result.push({ timestamp: buffers[0][buffers[0].length - minLen + i].timestamp, value: 0 });
      }
    }

    return result;
  }

  getStats(sensorId: string): {
    mean: number;
    median: number;
    min: number;
    max: number;
    stddev: number;
    count: number;
  } | null {
    const buffer = this.getBuffer(sensorId);
    if (buffer.length === 0) return null;

    const values = buffer.map(p => p.value);
    return {
      mean: ss.mean(values),
      median: ss.median(values),
      min: ss.min(values),
      max: ss.max(values),
      stddev: ss.standardDeviation(values),
      count: values.length,
    };
  }
}

export const metricsEngine = new MetricsEngine();