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
  streams: {
    list: () => fetchJSON("/streams"),
    get: (id: string) => fetchJSON(`/streams/${id}`),
    create: (data: any) =>
      fetchJSON("/streams", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: any) =>
      fetchJSON(`/streams/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) =>
      fetchJSON(`/streams/${id}`, { method: "DELETE" }),
    enable: (id: string) =>
      fetchJSON(`/streams/${id}/enable`, { method: "POST" }),
    disable: (id: string) =>
      fetchJSON(`/streams/${id}/disable`, { method: "POST" }),
    test: (id: string) =>
      fetchJSON(`/streams/${id}/test`, { method: "POST" }),
  },
  metrics: {
    sensors: () => fetchJSON("/metrics/sensors"),
    stats: (sensorId: string) => fetchJSON(`/metrics/stats/${sensorId}`),
    ingest: (sensorId: string, value: number) =>
      fetchJSON("/metrics/ingest", { method: "POST", body: JSON.stringify({ sensorId, value }) }),
  },
};