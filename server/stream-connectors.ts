import { metricsEngine } from "./metrics-engine";
import { decrypt, type EncryptedData } from "./crypto";
import type { MetricStream, StreamCredentials } from "@shared/schema";
import { log } from "./index";

interface ActiveConnector {
  streamId: string;
  type: string;
  stop: () => void;
}

const activeConnectors = new Map<string, ActiveConnector>();

function decryptCredentials(encrypted: any): StreamCredentials | null {
  if (!encrypted) return null;
  try {
    const plain = decrypt(encrypted as EncryptedData);
    return JSON.parse(plain);
  } catch (e) {
    log(`Failed to decrypt credentials: ${e}`, "stream");
    return null;
  }
}

function buildHeaders(creds: StreamCredentials | null, extraHeaders?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extraHeaders };

  if (creds?.apiKey) {
    headers["Authorization"] = `Bearer ${creds.apiKey}`;
  } else if (creds?.token) {
    headers["Authorization"] = `Token ${creds.token}`;
  } else if (creds?.username && creds?.password) {
    headers["Authorization"] = `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString("base64")}`;
  }

  if (creds?.customHeaders) {
    Object.assign(headers, creds.customHeaders);
  }

  return headers;
}

function startRestPollConnector(stream: MetricStream): ActiveConnector {
  const config = stream.config as any;
  const url = config.url as string;
  const method = config.method || "GET";
  const pollingIntervalMs = config.pollingIntervalMs || 5000;
  const prefix = config.metricPrefix || "rest_";
  const responsePath = config.responsePath || "";

  const creds = decryptCredentials(stream.encryptedCredentials);
  const headers = buildHeaders(creds, config.headers);

  let running = true;

  const poll = async () => {
    if (!running) return;
    try {
      const fetchOptions: RequestInit = {
        method,
        headers: { "Content-Type": "application/json", ...headers },
      };
      if (method === "POST" && config.bodyTemplate) {
        fetchOptions.body = config.bodyTemplate;
      }

      const res = await fetch(url, fetchOptions);
      if (!res.ok) {
        log(`REST poll failed for ${stream.name}: ${res.status}`, "stream");
        return;
      }

      const data = await res.json();
      const metrics = extractMetrics(data, responsePath, prefix);
      const now = Date.now();

      for (const [sensorId, value] of Object.entries(metrics)) {
        metricsEngine.ingest({ sensorId, value: Number(value), timestamp: now });
      }
    } catch (e: any) {
      log(`REST poll error for ${stream.name}: ${e.message}`, "stream");
    }
  };

  const interval = setInterval(poll, pollingIntervalMs);
  poll();

  return {
    streamId: stream.id,
    type: "rest_poll",
    stop: () => {
      running = false;
      clearInterval(interval);
    },
  };
}

function startPrometheusConnector(stream: MetricStream): ActiveConnector {
  const config = stream.config as any;
  const baseUrl = (config.url as string).replace(/\/$/, "");
  const query = config.query || "up";
  const pollingIntervalMs = config.pollingIntervalMs || 5000;
  const prefix = config.metricPrefix || "prom_";

  const creds = decryptCredentials(stream.encryptedCredentials);
  const headers = buildHeaders(creds);

  let running = true;

  const poll = async () => {
    if (!running) return;
    try {
      const url = `${baseUrl}/api/v1/query?query=${encodeURIComponent(query)}`;
      const res = await fetch(url, { headers });
      if (!res.ok) {
        log(`Prometheus poll failed for ${stream.name}: ${res.status}`, "stream");
        return;
      }

      const data = await res.json();
      const now = Date.now();

      if (data.data?.result) {
        for (const result of data.data.result) {
          const metricName = result.metric?.__name__ || "unknown";
          const labels = Object.entries(result.metric || {})
            .filter(([k]) => k !== "__name__")
            .map(([k, v]) => `${k}=${v}`)
            .join(",");
          const sensorId = `${prefix}${metricName}${labels ? `{${labels}}` : ""}`;
          const value = parseFloat(result.value?.[1] || "0");
          metricsEngine.ingest({ sensorId, value, timestamp: now });
        }
      }
    } catch (e: any) {
      log(`Prometheus poll error for ${stream.name}: ${e.message}`, "stream");
    }
  };

  const interval = setInterval(poll, pollingIntervalMs);
  poll();

  return {
    streamId: stream.id,
    type: "prometheus",
    stop: () => {
      running = false;
      clearInterval(interval);
    },
  };
}

function startInfluxDBConnector(stream: MetricStream): ActiveConnector {
  const config = stream.config as any;
  const baseUrl = (config.url as string).replace(/\/$/, "");
  const org = config.org || "";
  const bucket = config.bucket || "";
  const query = config.query || "";
  const pollingIntervalMs = config.pollingIntervalMs || 5000;
  const prefix = config.metricPrefix || "influx_";

  const creds = decryptCredentials(stream.encryptedCredentials);

  let running = true;

  const poll = async () => {
    if (!running) return;
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/vnd.flux",
        "Accept": "application/csv",
      };
      if (creds?.token) {
        headers["Authorization"] = `Token ${creds.token}`;
      }

      const url = `${baseUrl}/api/v2/query?org=${encodeURIComponent(org)}`;
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: query || `from(bucket: "${bucket}") |> range(start: -1m) |> last()`,
      });

      if (!res.ok) {
        log(`InfluxDB poll failed for ${stream.name}: ${res.status}`, "stream");
        return;
      }

      const text = await res.text();
      const now = Date.now();
      const lines = text.split("\n").filter(l => l.trim() && !l.startsWith("#"));
      if (lines.length > 1) {
        const headerCols = lines[0].split(",");
        const valueIdx = headerCols.indexOf("_value");
        const fieldIdx = headerCols.indexOf("_field");
        const measurementIdx = headerCols.indexOf("_measurement");

        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(",");
          if (valueIdx >= 0 && cols[valueIdx]) {
            const field = cols[fieldIdx] || "value";
            const measurement = cols[measurementIdx] || "metric";
            const sensorId = `${prefix}${measurement}_${field}`;
            metricsEngine.ingest({ sensorId, value: parseFloat(cols[valueIdx]), timestamp: now });
          }
        }
      }
    } catch (e: any) {
      log(`InfluxDB poll error for ${stream.name}: ${e.message}`, "stream");
    }
  };

  const interval = setInterval(poll, pollingIntervalMs);
  poll();

  return {
    streamId: stream.id,
    type: "influxdb",
    stop: () => {
      running = false;
      clearInterval(interval);
    },
  };
}

function startWebSocketConnector(stream: MetricStream): ActiveConnector {
  const config = stream.config as any;
  const url = config.url as string;
  const prefix = config.metricPrefix || "ws_";

  const creds = decryptCredentials(stream.encryptedCredentials);
  let running = true;
  let ws: any = null;

  const connect = async () => {
    if (!running) return;
    try {
      const { WebSocket: WS } = await import("ws");
      const headers: Record<string, string> = {};
      if (creds?.apiKey) headers["Authorization"] = `Bearer ${creds.apiKey}`;
      if (creds?.token) headers["Authorization"] = `Token ${creds.token}`;
      if (creds?.customHeaders) Object.assign(headers, creds.customHeaders);

      ws = new WS(url, { headers });

      ws.on("open", () => {
        log(`WebSocket stream connected: ${stream.name}`, "stream");
      });

      ws.on("message", (raw: any) => {
        try {
          const data = JSON.parse(raw.toString());
          const now = Date.now();

          if (typeof data === "object" && !Array.isArray(data)) {
            for (const [key, val] of Object.entries(data)) {
              if (typeof val === "number") {
                metricsEngine.ingest({ sensorId: `${prefix}${key}`, value: val, timestamp: now });
              }
            }
          }
        } catch {}
      });

      ws.on("close", () => {
        if (running) {
          setTimeout(connect, 5000);
        }
      });

      ws.on("error", () => {
        ws?.close();
      });
    } catch (e: any) {
      log(`WebSocket stream error for ${stream.name}: ${e.message}`, "stream");
      if (running) setTimeout(connect, 5000);
    }
  };

  connect();

  return {
    streamId: stream.id,
    type: "websocket",
    stop: () => {
      running = false;
      ws?.close();
    },
  };
}

function startWebhookConnector(stream: MetricStream): ActiveConnector {
  return {
    streamId: stream.id,
    type: "webhook",
    stop: () => {},
  };
}

function extractMetrics(data: any, path: string, prefix: string): Record<string, number> {
  const metrics: Record<string, number> = {};

  let target = data;
  if (path) {
    for (const key of path.split(".")) {
      if (target && typeof target === "object" && key in target) {
        target = target[key];
      } else {
        return metrics;
      }
    }
  }

  if (typeof target === "object" && target !== null) {
    if (Array.isArray(target)) {
      for (const item of target) {
        if (item.sensorId && item.value !== undefined) {
          metrics[`${prefix}${item.sensorId}`] = Number(item.value);
        } else if (item.name && item.value !== undefined) {
          metrics[`${prefix}${item.name}`] = Number(item.value);
        }
      }
    } else {
      for (const [key, val] of Object.entries(target)) {
        if (typeof val === "number") {
          metrics[`${prefix}${key}`] = val;
        }
      }
    }
  }

  return metrics;
}

export function startConnector(stream: MetricStream): void {
  stopConnector(stream.id);

  let connector: ActiveConnector;

  switch (stream.type) {
    case "prometheus":
      connector = startPrometheusConnector(stream);
      break;
    case "influxdb":
      connector = startInfluxDBConnector(stream);
      break;
    case "rest_poll":
      connector = startRestPollConnector(stream);
      break;
    case "websocket":
      connector = startWebSocketConnector(stream);
      break;
    case "webhook":
      connector = startWebhookConnector(stream);
      break;
    default:
      log(`Unknown stream type: ${stream.type}`, "stream");
      return;
  }

  activeConnectors.set(stream.id, connector);
  log(`Started connector for stream: ${stream.name} (${stream.type})`, "stream");
}

export function stopConnector(streamId: string): void {
  const existing = activeConnectors.get(streamId);
  if (existing) {
    existing.stop();
    activeConnectors.delete(streamId);
    log(`Stopped connector for stream: ${streamId}`, "stream");
  }
}

export function getConnectorStatus(streamId: string): { active: boolean; type: string | null } {
  const connector = activeConnectors.get(streamId);
  return {
    active: !!connector,
    type: connector?.type || null,
  };
}

export function stopAllConnectors(): void {
  activeConnectors.forEach((connector) => connector.stop());
  activeConnectors.clear();
}

export async function ingestWebhookData(streamId: string, data: any): Promise<void> {
  const connector = activeConnectors.get(streamId);
  if (!connector || connector.type !== "webhook") return;

  const now = Date.now();
  const config = {} as any;
  const prefix = config.metricPrefix || "hook_";

  if (Array.isArray(data)) {
    for (const point of data) {
      if (point.sensorId && point.value !== undefined) {
        metricsEngine.ingest({
          sensorId: `${prefix}${point.sensorId}`,
          value: Number(point.value),
          timestamp: point.timestamp || now,
        });
      }
    }
  } else if (typeof data === "object") {
    for (const [key, val] of Object.entries(data)) {
      if (typeof val === "number") {
        metricsEngine.ingest({ sensorId: `${prefix}${key}`, value: val, timestamp: now });
      }
    }
  }
}