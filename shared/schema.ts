import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, jsonb, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const pipelines = pgTable("pipelines", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
});

export const treatmentStages = pgTable("treatment_stages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  pipelineId: varchar("pipeline_id").notNull().references(() => pipelines.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull().default(0),
  type: text("type").notNull(),
  label: text("label").notNull(),
  description: text("description"),
  config: jsonb("config").notNull().default({}),
});

export const metricStreams = pgTable("metric_streams", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  type: text("type").notNull(), // 'prometheus' | 'influxdb' | 'mqtt' | 'websocket' | 'rest_poll' | 'webhook'
  description: text("description"),
  enabled: boolean("enabled").notNull().default(false),
  config: jsonb("config").notNull().default({}),
  encryptedCredentials: jsonb("encrypted_credentials"),
  hasCredentials: boolean("has_credentials").notNull().default(false),
});

export const insertPipelineSchema = createInsertSchema(pipelines).omit({ id: true });
export const insertStageSchema = createInsertSchema(treatmentStages).omit({ id: true });
export const insertStreamSchema = createInsertSchema(metricStreams).omit({ id: true, encryptedCredentials: true, hasCredentials: true });

export type Pipeline = typeof pipelines.$inferSelect;
export type InsertPipeline = z.infer<typeof insertPipelineSchema>;
export type TreatmentStage = typeof treatmentStages.$inferSelect;
export type InsertTreatmentStage = z.infer<typeof insertStageSchema>;
export type MetricStream = typeof metricStreams.$inferSelect;
export type InsertMetricStream = z.infer<typeof insertStreamSchema>;

export const streamTypeEnum = z.enum(["prometheus", "influxdb", "mqtt", "websocket", "rest_poll", "webhook"]);

export const streamConfigSchemas = {
  prometheus: z.object({
    url: z.string().url(),
    query: z.string().default("up"),
    pollingIntervalMs: z.number().min(1000).default(5000),
    metricPrefix: z.string().default("prom_"),
  }),
  influxdb: z.object({
    url: z.string().url(),
    org: z.string().default(""),
    bucket: z.string().default(""),
    query: z.string().default(""),
    pollingIntervalMs: z.number().min(1000).default(5000),
    metricPrefix: z.string().default("influx_"),
  }),
  mqtt: z.object({
    brokerUrl: z.string(),
    topic: z.string().default("#"),
    metricPrefix: z.string().default("mqtt_"),
  }),
  websocket: z.object({
    url: z.string(),
    metricPrefix: z.string().default("ws_"),
  }),
  rest_poll: z.object({
    url: z.string().url(),
    method: z.enum(["GET", "POST"]).default("GET"),
    headers: z.record(z.string()).default({}),
    bodyTemplate: z.string().optional(),
    pollingIntervalMs: z.number().min(1000).default(5000),
    responsePath: z.string().default(""),
    metricPrefix: z.string().default("rest_"),
  }),
  webhook: z.object({
    metricPrefix: z.string().default("hook_"),
  }),
};

export const credentialSchema = z.object({
  apiKey: z.string().optional(),
  token: z.string().optional(),
  username: z.string().optional(),
  password: z.string().optional(),
  certificate: z.string().optional(),
  customHeaders: z.record(z.string()).optional(),
});

export type StreamCredentials = z.infer<typeof credentialSchema>;

export const stageConfigSchemas = {
  ingestion: z.object({
    sensors: z.array(z.string()).default([]),
    samplingRate: z.string().default("1s"),
  }),
  moving_average: z.object({
    windowFunction: z.enum(["sma", "ema", "median"]).default("sma"),
    windowSize: z.number().min(1).max(100).default(5),
    inputMetric: z.string().default(""),
  }),
  derived: z.object({
    formula: z.string().default(""),
    inputMetrics: z.array(z.string()).default([]),
  }),
  anomaly_detection: z.object({
    algorithm: z.enum(["threshold", "zscore", "isolation"]).default("threshold"),
    upperThreshold: z.number().optional(),
    lowerThreshold: z.number().optional(),
    zscoreThreshold: z.number().default(2),
    inputMetric: z.string().default(""),
  }),
};