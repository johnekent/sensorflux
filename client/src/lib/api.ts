import { queryClient } from "./queryClient";

const BASE = "/api";

async function fetchJSON(url: string, options?: RequestInit) {
  const res = await fetch(`${BASE}${url}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || "Request failed");
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  pipelines: {
    list: () => fetchJSON("/pipelines"),
    get: (id: string) => fetchJSON(`/pipelines/${id}`),
    create: (data: { name: string; description?: string }) =>
      fetchJSON("/pipelines", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: any) =>
      fetchJSON(`/pipelines/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) =>
      fetchJSON(`/pipelines/${id}`, { method: "DELETE" }),
  },
  stages: {
    list: (pipelineId: string) => fetchJSON(`/pipelines/${pipelineId}/stages`),
    create: (pipelineId: string, data: any) =>
      fetchJSON(`/pipelines/${pipelineId}/stages`, { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: any) =>
      fetchJSON(`/stages/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) =>
      fetchJSON(`/stages/${id}`, { method: "DELETE" }),
  },
  metrics: {
    sensors: () => fetchJSON("/metrics/sensors"),
    stats: (sensorId: string) => fetchJSON(`/metrics/stats/${sensorId}`),
    ingest: (sensorId: string, value: number) =>
      fetchJSON("/metrics/ingest", { method: "POST", body: JSON.stringify({ sensorId, value }) }),
  },
};