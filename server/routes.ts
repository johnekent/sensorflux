import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { metricsEngine } from "./metrics-engine";
import { encrypt, decrypt, type EncryptedData } from "./crypto";
import { startConnector, stopConnector, getConnectorStatus } from "./stream-connectors";
import { insertPipelineSchema, insertStageSchema, insertStreamSchema, credentialSchema } from "@shared/schema";
import { log } from "./index";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // Pipeline CRUD
  app.get("/api/pipelines", async (_req, res) => {
    const result = await storage.getPipelines();
    res.json(result);
  });

  app.get("/api/pipelines/:id", async (req, res) => {
    const pipeline = await storage.getPipeline(req.params.id);
    if (!pipeline) return res.status(404).json({ message: "Pipeline not found" });
    const stages = await storage.getStages(pipeline.id);
    res.json({ ...pipeline, stages });
  });

  app.post("/api/pipelines", async (req, res) => {
    const parsed = insertPipelineSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const pipeline = await storage.createPipeline(parsed.data);
    res.status(201).json(pipeline);
  });

  app.patch("/api/pipelines/:id", async (req, res) => {
    const pipeline = await storage.updatePipeline(req.params.id, req.body);
    if (!pipeline) return res.status(404).json({ message: "Pipeline not found" });
    res.json(pipeline);
  });

  app.delete("/api/pipelines/:id", async (req, res) => {
    await storage.deletePipeline(req.params.id);
    res.status(204).send();
  });

  // Stage CRUD
  app.get("/api/pipelines/:pipelineId/stages", async (req, res) => {
    const stages = await storage.getStages(req.params.pipelineId);
    res.json(stages);
  });

  app.post("/api/pipelines/:pipelineId/stages", async (req, res) => {
    const parsed = insertStageSchema.safeParse({
      ...req.body,
      pipelineId: req.params.pipelineId,
    });
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const stage = await storage.createStage(parsed.data);
    res.status(201).json(stage);
  });

  app.patch("/api/stages/:id", async (req, res) => {
    const stage = await storage.updateStage(req.params.id, req.body);
    if (!stage) return res.status(404).json({ message: "Stage not found" });
    res.json(stage);
  });

  app.delete("/api/stages/:id", async (req, res) => {
    await storage.deleteStage(req.params.id);
    res.status(204).send();
  });

  // Stream CRUD
  app.get("/api/streams", async (_req, res) => {
    const streams = await storage.getStreams();
    const result = streams.map(s => ({
      ...s,
      encryptedCredentials: undefined,
      hasCredentials: s.hasCredentials,
      connectorStatus: getConnectorStatus(s.id),
    }));
    res.json(result);
  });

  app.get("/api/streams/:id", async (req, res) => {
    const stream = await storage.getStream(req.params.id);
    if (!stream) return res.status(404).json({ message: "Stream not found" });
    res.json({
      ...stream,
      encryptedCredentials: undefined,
      connectorStatus: getConnectorStatus(stream.id),
    });
  });

  app.post("/api/streams", async (req, res) => {
    const { credentials, ...streamData } = req.body;
    const parsed = insertStreamSchema.safeParse(streamData);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

    let encryptedCredentials = null;
    let hasCredentials = false;

    if (credentials) {
      const credParsed = credentialSchema.safeParse(credentials);
      if (!credParsed.success) return res.status(400).json({ message: "Invalid credentials format" });
      const hasValues = Object.values(credParsed.data).some(v => v !== undefined && v !== "");
      if (hasValues) {
        encryptedCredentials = encrypt(JSON.stringify(credParsed.data));
        hasCredentials = true;
      }
    }

    const stream = await storage.createStream({
      ...parsed.data,
      encryptedCredentials,
      hasCredentials,
    });

    if (stream.enabled) {
      const fullStream = await storage.getStream(stream.id);
      if (fullStream) startConnector(fullStream);
    }

    res.status(201).json({
      ...stream,
      encryptedCredentials: undefined,
      connectorStatus: getConnectorStatus(stream.id),
    });
  });

  app.patch("/api/streams/:id", async (req, res) => {
    const existing = await storage.getStream(req.params.id);
    if (!existing) return res.status(404).json({ message: "Stream not found" });

    const { credentials, ...updateData } = req.body;

    if (credentials) {
      const credParsed = credentialSchema.safeParse(credentials);
      if (!credParsed.success) return res.status(400).json({ message: "Invalid credentials format" });
      const hasValues = Object.values(credParsed.data).some(v => v !== undefined && v !== "");
      if (hasValues) {
        updateData.encryptedCredentials = encrypt(JSON.stringify(credParsed.data));
        updateData.hasCredentials = true;
      } else {
        updateData.encryptedCredentials = null;
        updateData.hasCredentials = false;
      }
    }

    const stream = await storage.updateStream(req.params.id, updateData);
    if (!stream) return res.status(404).json({ message: "Stream not found" });

    stopConnector(stream.id);
    if (stream.enabled) {
      const fullStream = await storage.getStream(stream.id);
      if (fullStream) startConnector(fullStream);
    }

    res.json({
      ...stream,
      encryptedCredentials: undefined,
      connectorStatus: getConnectorStatus(stream.id),
    });
  });

  app.delete("/api/streams/:id", async (req, res) => {
    stopConnector(req.params.id);
    await storage.deleteStream(req.params.id);
    res.status(204).send();
  });

  app.post("/api/streams/:id/enable", async (req, res) => {
    const stream = await storage.getStream(req.params.id);
    if (!stream) return res.status(404).json({ message: "Stream not found" });

    const updated = await storage.updateStream(req.params.id, { enabled: true });
    if (updated) {
      const fullStream = await storage.getStream(updated.id);
      if (fullStream) startConnector(fullStream);
    }
    res.json({ ...updated, encryptedCredentials: undefined, connectorStatus: getConnectorStatus(req.params.id) });
  });

  app.post("/api/streams/:id/disable", async (req, res) => {
    stopConnector(req.params.id);
    const updated = await storage.updateStream(req.params.id, { enabled: false });
    res.json({ ...updated, encryptedCredentials: undefined, connectorStatus: getConnectorStatus(req.params.id) });
  });

  app.post("/api/streams/:id/test", async (req, res) => {
    const stream = await storage.getStream(req.params.id);
    if (!stream) return res.status(404).json({ message: "Stream not found" });

    const config = stream.config as any;
    let creds: any = null;
    if (stream.encryptedCredentials) {
      try {
        creds = JSON.parse(decrypt(stream.encryptedCredentials as EncryptedData));
      } catch {
        return res.json({ success: false, message: "Failed to decrypt credentials" });
      }
    }

    try {
      if (stream.type === "prometheus" || stream.type === "influxdb" || stream.type === "rest_poll") {
        const url = config.url;
        const headers: Record<string, string> = {};
        if (creds?.apiKey) headers["Authorization"] = `Bearer ${creds.apiKey}`;
        else if (creds?.token) headers["Authorization"] = `Token ${creds.token}`;
        else if (creds?.username && creds?.password) {
          headers["Authorization"] = `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString("base64")}`;
        }

        const testRes = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
        res.json({
          success: testRes.ok,
          message: testRes.ok ? `Connected successfully (${testRes.status})` : `Connection failed: ${testRes.status} ${testRes.statusText}`,
          statusCode: testRes.status,
        });
      } else if (stream.type === "websocket") {
        res.json({ success: true, message: "WebSocket connections are tested on enable. Configuration looks valid." });
      } else if (stream.type === "webhook") {
        res.json({ success: true, message: "Webhook endpoint is ready. Send data to POST /api/streams/{id}/webhook" });
      } else {
        res.json({ success: false, message: `Unknown stream type: ${stream.type}` });
      }
    } catch (e: any) {
      res.json({ success: false, message: `Connection test failed: ${e.message}` });
    }
  });

  // Webhook ingestion endpoint
  app.post("/api/streams/:id/webhook", async (req, res) => {
    const stream = await storage.getStream(req.params.id);
    if (!stream) return res.status(404).json({ message: "Stream not found" });
    if (!stream.enabled) return res.status(403).json({ message: "Stream is disabled" });

    const config = stream.config as any;
    const prefix = config.metricPrefix || "hook_";
    const data = req.body;
    const now = Date.now();

    if (Array.isArray(data)) {
      for (const point of data) {
        if (point.sensorId && point.value !== undefined) {
          metricsEngine.ingest({ sensorId: `${prefix}${point.sensorId}`, value: Number(point.value), timestamp: point.timestamp || now });
        }
      }
    } else if (data.sensorId && data.value !== undefined) {
      metricsEngine.ingest({ sensorId: `${prefix}${data.sensorId}`, value: Number(data.value), timestamp: data.timestamp || now });
    } else if (typeof data === "object") {
      for (const [key, val] of Object.entries(data)) {
        if (typeof val === "number") {
          metricsEngine.ingest({ sensorId: `${prefix}${key}`, value: val, timestamp: now });
        }
      }
    }

    res.status(202).json({ status: "accepted" });
  });

  // Metrics endpoints
  app.get("/api/metrics/sensors", (_req, res) => {
    res.json(metricsEngine.getSensorIds());
  });

  app.get("/api/metrics/stats/:sensorId", (req, res) => {
    const stats = metricsEngine.getStats(req.params.sensorId);
    if (!stats) return res.status(404).json({ message: "No data for sensor" });
    res.json(stats);
  });

  app.post("/api/metrics/ingest", (req, res) => {
    const { sensorId, value, timestamp } = req.body;
    if (!sensorId || value === undefined) {
      return res.status(400).json({ message: "sensorId and value required" });
    }
    metricsEngine.ingest({ sensorId, value: Number(value), timestamp: timestamp || Date.now() });
    res.status(202).json({ status: "accepted" });
  });

  app.post("/api/metrics/ingest/batch", (req, res) => {
    const { points } = req.body;
    if (!Array.isArray(points)) {
      return res.status(400).json({ message: "points array required" });
    }
    for (const point of points) {
      metricsEngine.ingest({ sensorId: point.sensorId, value: Number(point.value), timestamp: point.timestamp || Date.now() });
    }
    res.status(202).json({ status: "accepted", count: points.length });
  });

  // WebSocket for real-time streaming
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
  const clients = new Set<WebSocket>();

  wss.on("connection", (ws) => {
    clients.add(ws);
    log("WebSocket client connected", "ws");

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ingest") {
          metricsEngine.ingest({ sensorId: msg.sensorId, value: Number(msg.value), timestamp: msg.timestamp || Date.now() });
        }
        if (msg.type === "ingest_batch") {
          for (const point of msg.points || []) {
            metricsEngine.ingest({ sensorId: point.sensorId, value: Number(point.value), timestamp: point.timestamp || Date.now() });
          }
        }
      } catch {}
    });

    ws.on("close", () => {
      clients.delete(ws);
      log("WebSocket client disconnected", "ws");
    });
  });

  setInterval(() => {
    if (clients.size === 0) return;
    const sensorIds = metricsEngine.getSensorIds();
    if (sensorIds.length === 0) return;

    const snapshot: Record<string, any> = {};
    for (const sensorId of sensorIds) {
      const buffer = metricsEngine.getBuffer(sensorId);
      const last100 = buffer.slice(-100);
      snapshot[sensorId] = {
        raw: last100.map(p => ({ timestamp: p.timestamp, value: p.value })),
        stats: metricsEngine.getStats(sensorId),
        sma5: metricsEngine.simpleMovingAverage(sensorId, 5).slice(-100),
        anomaliesZScore: metricsEngine.detectAnomaliesZScore(sensorId, 2).slice(-100),
      };
    }

    const message = JSON.stringify({ type: "snapshot", data: snapshot, timestamp: Date.now() });
    clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }, 1000);

  // Start enabled streams on server boot
  const enabledStreams = await storage.getStreams();
  for (const stream of enabledStreams) {
    if (stream.enabled) {
      startConnector(stream);
    }
  }

  return httpServer;
}