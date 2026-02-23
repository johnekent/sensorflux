import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, jsonb, timestamp, boolean } from "drizzle-orm/pg-core";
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
  type: text("type").notNull(), // 'ingestion' | 'moving_average' | 'derived' | 'anomaly_detection'
  label: text("label").notNull(),
  description: text("description"),
  config: jsonb("config").notNull().default({}),
});

export const insertPipelineSchema = createInsertSchema(pipelines).omit({ id: true });
export const insertStageSchema = createInsertSchema(treatmentStages).omit({ id: true });

export type Pipeline = typeof pipelines.$inferSelect;
export type InsertPipeline = z.infer<typeof insertPipelineSchema>;
export type TreatmentStage = typeof treatmentStages.$inferSelect;
export type InsertTreatmentStage = z.infer<typeof insertStageSchema>;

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