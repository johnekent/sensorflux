import { db } from "./db";
import {
  pipelines, treatmentStages, metricStreams,
  type Pipeline, type InsertPipeline,
  type TreatmentStage, type InsertTreatmentStage,
  type MetricStream, type InsertMetricStream
} from "@shared/schema";
import { eq, asc } from "drizzle-orm";

export interface IStorage {
  getPipelines(): Promise<Pipeline[]>;
  getPipeline(id: string): Promise<Pipeline | undefined>;
  createPipeline(pipeline: InsertPipeline): Promise<Pipeline>;
  updatePipeline(id: string, pipeline: Partial<InsertPipeline>): Promise<Pipeline | undefined>;
  deletePipeline(id: string): Promise<void>;

  getStages(pipelineId: string): Promise<TreatmentStage[]>;
  getStage(id: string): Promise<TreatmentStage | undefined>;
  createStage(stage: InsertTreatmentStage): Promise<TreatmentStage>;
  updateStage(id: string, stage: Partial<InsertTreatmentStage>): Promise<TreatmentStage | undefined>;
  deleteStage(id: string): Promise<void>;

  getStreams(): Promise<MetricStream[]>;
  getStream(id: string): Promise<MetricStream | undefined>;
  createStream(stream: InsertMetricStream & { encryptedCredentials?: any; hasCredentials?: boolean }): Promise<MetricStream>;
  updateStream(id: string, data: Partial<MetricStream>): Promise<MetricStream | undefined>;
  deleteStream(id: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getPipelines(): Promise<Pipeline[]> {
    return db.select().from(pipelines);
  }

  async getPipeline(id: string): Promise<Pipeline | undefined> {
    const [result] = await db.select().from(pipelines).where(eq(pipelines.id, id));
    return result;
  }

  async createPipeline(pipeline: InsertPipeline): Promise<Pipeline> {
    const [result] = await db.insert(pipelines).values(pipeline).returning();
    return result;
  }

  async updatePipeline(id: string, pipeline: Partial<InsertPipeline>): Promise<Pipeline | undefined> {
    const [result] = await db.update(pipelines).set(pipeline).where(eq(pipelines.id, id)).returning();
    return result;
  }

  async deletePipeline(id: string): Promise<void> {
    await db.delete(pipelines).where(eq(pipelines.id, id));
  }

  async getStages(pipelineId: string): Promise<TreatmentStage[]> {
    return db.select().from(treatmentStages).where(eq(treatmentStages.pipelineId, pipelineId)).orderBy(asc(treatmentStages.orderIndex));
  }

  async getStage(id: string): Promise<TreatmentStage | undefined> {
    const [result] = await db.select().from(treatmentStages).where(eq(treatmentStages.id, id));
    return result;
  }

  async createStage(stage: InsertTreatmentStage): Promise<TreatmentStage> {
    const [result] = await db.insert(treatmentStages).values(stage).returning();
    return result;
  }

  async updateStage(id: string, stage: Partial<InsertTreatmentStage>): Promise<TreatmentStage | undefined> {
    const [result] = await db.update(treatmentStages).set(stage).where(eq(treatmentStages.id, id)).returning();
    return result;
  }

  async deleteStage(id: string): Promise<void> {
    await db.delete(treatmentStages).where(eq(treatmentStages.id, id));
  }

  async getStreams(): Promise<MetricStream[]> {
    return db.select().from(metricStreams);
  }

  async getStream(id: string): Promise<MetricStream | undefined> {
    const [result] = await db.select().from(metricStreams).where(eq(metricStreams.id, id));
    return result;
  }

  async createStream(stream: InsertMetricStream & { encryptedCredentials?: any; hasCredentials?: boolean }): Promise<MetricStream> {
    const [result] = await db.insert(metricStreams).values(stream).returning();
    return result;
  }

  async updateStream(id: string, data: Partial<MetricStream>): Promise<MetricStream | undefined> {
    const [result] = await db.update(metricStreams).set(data).where(eq(metricStreams.id, id)).returning();
    return result;
  }

  async deleteStream(id: string): Promise<void> {
    await db.delete(metricStreams).where(eq(metricStreams.id, id));
  }
}

export const storage = new DatabaseStorage();