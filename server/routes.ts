import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { metricsEngine } from "./metrics-engine";
import { insertPipelineSchema, insertStageSchema } from "@shared/schema";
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
    metricsEngine.ingest({
      sensorId,
      value: Number(value),
      timestamp: timestamp || Date.now(),
    });
    res.status(202).json({ status: "accepted" });
  });

  app.post("/api/metrics/ingest/batch", (req, res) => {
    const { points } = req.body;
    if (!Array.isArray(points)) {
      return res.status(400).json({ message: "points array required" });
    }
    for (const point of points) {
      metricsEngine.ingest({
        sensorId: point.sensorId,
        value: Number(point.value),
        timestamp: point.timestamp || Date.now(),
      });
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
          metricsEngine.ingest({
            sensorId: msg.sensorId,
            value: Number(msg.value),
            timestamp: msg.timestamp || Date.now(),
          });
        }

        if (msg.type === "ingest_batch") {
          for (const point of msg.points || []) {
            metricsEngine.ingest({
              sensorId: point.sensorId,
              value: Number(point.value),
              timestamp: point.timestamp || Date.now(),
            });
          }
        }

        if (msg.type === "subscribe") {
          // Client wants to receive processed data
          // The broadcast loop handles this
        }
      } catch (e) {
        // Ignore malformed messages
      }
    });

    ws.on("close", () => {
      clients.delete(ws);
      log("WebSocket client disconnected", "ws");
    });
  });

  // Broadcast processed data to all connected clients every second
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

  return httpServer;
}