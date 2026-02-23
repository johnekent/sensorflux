import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, ReferenceLine
} from 'recharts';
import {
  Activity, Settings2, Plus, Zap, Filter, Save, PlayCircle, Layers, BellRing, Hexagon,
  Wifi, WifiOff, Trash2, Radio
} from 'lucide-react';
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { useMetricsWebSocket, type SensorSnapshot } from "@/hooks/use-websocket";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

interface TreatmentNodeProps {
  icon: React.ElementType;
  title: string;
  description: string;
  active: boolean;
  onClick: () => void;
  status?: "active" | "warning";
  onDelete?: () => void;
}

const TreatmentNode: React.FC<TreatmentNodeProps> = ({ icon: Icon, title, description, active, onClick, status = "active", onDelete }) => (
  <div
    onClick={onClick}
    data-testid={`stage-${title.toLowerCase().replace(/\s+/g, '-')}`}
    className={`p-4 rounded-xl border transition-all cursor-pointer group ${
      active
        ? 'bg-primary/10 border-primary shadow-[0_0_15px_rgba(59,130,246,0.15)]'
        : 'bg-card/50 border-border/50 hover:bg-card hover:border-border'
    }`}
  >
    <div className="flex items-start justify-between">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg ${active ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <h4 className="font-medium text-sm text-foreground">{title}</h4>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {status === 'warning' && (
          <Badge variant="destructive" className="bg-destructive/20 text-red-400 border-none">Anomaly</Badge>
        )}
        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            data-testid={`delete-stage-${title.toLowerCase().replace(/\s+/g, '-')}`}
          >
            <Trash2 className="w-3 h-3 text-muted-foreground" />
          </Button>
        )}
      </div>
    </div>
  </div>
);

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const STAGE_TYPES = [
  { value: "ingestion", label: "Raw Ingestion", icon: Activity },
  { value: "moving_average", label: "Moving Average", icon: Filter },
  { value: "derived", label: "Derived Metric", icon: Layers },
  { value: "anomaly_detection", label: "Anomaly Detection", icon: BellRing },
];

const STAGE_ICONS: Record<string, React.ElementType> = {
  ingestion: Activity,
  moving_average: Filter,
  derived: Layers,
  anomaly_detection: BellRing,
};

export default function Dashboard() {
  const { snapshot, connected, metricsPerSec } = useMetricsWebSocket();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [activePipelineId, setActivePipelineId] = useState<string | null>(null);
  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  const [addingStage, setAddingStage] = useState(false);
  const [newStageType, setNewStageType] = useState("moving_average");
  const [simulationRunning, setSimulationRunning] = useState(false);
  const simIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Queries
  const { data: pipelinesData } = useQuery({
    queryKey: ["/api/pipelines"],
    queryFn: api.pipelines.list,
  });

  const pipelines = pipelinesData || [];

  const { data: activePipelineData } = useQuery({
    queryKey: ["/api/pipelines", activePipelineId],
    queryFn: () => activePipelineId ? api.pipelines.get(activePipelineId) : null,
    enabled: !!activePipelineId,
  });

  const stages = activePipelineData?.stages || [];

  // Auto-select first pipeline
  useEffect(() => {
    if (pipelines.length > 0 && !activePipelineId) {
      setActivePipelineId(pipelines[0].id);
    }
  }, [pipelines, activePipelineId]);

  // Auto-select first stage
  useEffect(() => {
    if (stages.length > 0 && !activeStageId) {
      setActiveStageId(stages[0].id);
    }
  }, [stages, activeStageId]);

  // Mutations
  const createPipelineMut = useMutation({
    mutationFn: (data: { name: string; description?: string }) => api.pipelines.create(data),
    onSuccess: (pipeline: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipelines"] });
      setActivePipelineId(pipeline.id);
      toast({ title: "Pipeline created" });
    },
  });

  const createStageMut = useMutation({
    mutationFn: (data: any) => api.stages.create(activePipelineId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipelines", activePipelineId] });
      setAddingStage(false);
      toast({ title: "Stage added" });
    },
  });

  const updateStageMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => api.stages.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipelines", activePipelineId] });
    },
  });

  const deleteStageMut = useMutation({
    mutationFn: (id: string) => api.stages.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipelines", activePipelineId] });
      setActiveStageId(null);
      toast({ title: "Stage removed" });
    },
  });

  // Get active stage
  const activeStage = stages.find((s: any) => s.id === activeStageId);
  const activeStageConfig = activeStage?.config || {};

  // Sensor ids from live data
  const sensorIds = Object.keys(snapshot);

  // Build chart data from live snapshot
  const chartData = useMemo(() => {
    if (!activeStage || sensorIds.length === 0) return [];

    const stageType = activeStage.type;
    const config = activeStage.config as any || {};

    if (stageType === 'ingestion') {
      const sensors = config.sensors?.length ? config.sensors : sensorIds;
      const firstSensor = sensors[0];
      const sensorData = snapshot[firstSensor];
      if (!sensorData) return [];

      return sensorData.raw.map((point: any, i: number) => {
        const row: any = { time: formatTime(point.timestamp) };
        for (const sid of sensors) {
          if (snapshot[sid]?.raw[i]) {
            row[sid] = snapshot[sid].raw[i].value;
          }
        }
        return row;
      });
    }

    if (stageType === 'moving_average') {
      const inputMetric = config.inputMetric || sensorIds[0];
      const sensorData = snapshot[inputMetric];
      if (!sensorData) return [];

      return sensorData.raw.map((point: any, i: number) => ({
        time: formatTime(point.timestamp),
        raw: point.value,
        smoothed: sensorData.sma5?.[i]?.value ?? point.value,
      }));
    }

    if (stageType === 'derived') {
      const inputs = config.inputMetrics?.length ? config.inputMetrics : sensorIds.slice(0, 2);
      if (inputs.length < 2) return [];
      const s1 = snapshot[inputs[0]];
      const s2 = snapshot[inputs[1]];
      if (!s1 || !s2) return [];
      const len = Math.min(s1.raw.length, s2.raw.length);

      return Array.from({ length: len }, (_, i) => {
        const v1 = s1.raw[s1.raw.length - len + i]?.value || 1;
        const v2 = s2.raw[s2.raw.length - len + i]?.value || 1;
        let derived = 0;
        try {
          const formula = config.formula || `(${inputs[1]} / ${inputs[0]}) * 100`;
          derived = Function("a", "b", `"use strict"; return ${formula.replace(new RegExp(inputs[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), 'a').replace(new RegExp(inputs[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), 'b')}`)(v1, v2);
        } catch {
          derived = (v2 / v1) * 100;
        }
        return {
          time: formatTime(s1.raw[s1.raw.length - len + i].timestamp),
          derived,
        };
      });
    }

    if (stageType === 'anomaly_detection') {
      const inputMetric = config.inputMetric || sensorIds[0];
      const sensorData = snapshot[inputMetric];
      if (!sensorData) return [];

      return sensorData.anomaliesZScore.map((point: any) => ({
        time: formatTime(point.timestamp),
        value: point.value,
        isAnomaly: point.isAnomaly,
        zScore: point.zScore,
      }));
    }

    return [];
  }, [activeStage, snapshot, sensorIds]);

  // Find anomaly ranges for reference areas
  const anomalyRanges = useMemo(() => {
    if (activeStage?.type !== 'anomaly_detection') return [];
    const ranges: { start: string; end: string }[] = [];
    let rangeStart: string | null = null;
    for (const point of chartData) {
      if (point.isAnomaly && !rangeStart) {
        rangeStart = point.time;
      } else if (!point.isAnomaly && rangeStart) {
        ranges.push({ start: rangeStart, end: chartData[chartData.indexOf(point) - 1]?.time || rangeStart });
        rangeStart = null;
      }
    }
    if (rangeStart) {
      ranges.push({ start: rangeStart, end: chartData[chartData.length - 1]?.time || rangeStart });
    }
    return ranges;
  }, [chartData, activeStage]);

  const hasAnomalies = chartData.some((d: any) => d.isAnomaly);

  // Simulation controls
  const startSimulation = useCallback(() => {
    setSimulationRunning(true);
    let tick = 0;
    simIntervalRef.current = setInterval(async () => {
      tick++;
      const tempBase = 45 + Math.sin(tick / 10) * 8;
      const pressureBase = 120 + Math.cos(tick / 8) * 15;

      const isSpike = tick % 50 > 40 && tick % 50 < 45;

      await api.metrics.ingest("Sensor_Temp_01", tempBase + (Math.random() * 3 - 1.5) + (isSpike ? 20 : 0));
      await api.metrics.ingest("Sensor_Pressure_01", pressureBase + (Math.random() * 6 - 3) - (isSpike ? 30 : 0));
    }, 200);
  }, []);

  const stopSimulation = useCallback(() => {
    setSimulationRunning(false);
    if (simIntervalRef.current) {
      clearInterval(simIntervalRef.current);
      simIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (simIntervalRef.current) clearInterval(simIntervalRef.current);
    };
  }, []);

  // Auto-create a default pipeline if none exist
  useEffect(() => {
    if (pipelinesData && pipelinesData.length === 0) {
      createPipelineMut.mutate({ name: "Default Pipeline", description: "Auto-created pipeline" });
    }
  }, [pipelinesData]);

  // Add default stages when pipeline has no stages
  useEffect(() => {
    if (activePipelineData && activePipelineData.stages?.length === 0 && activePipelineId) {
      const defaultStages = [
        { type: "ingestion", label: "Raw Ingestion", description: "Sensor_Temp_01, Sensor_Pressure_01", orderIndex: 0, config: { sensors: ["Sensor_Temp_01", "Sensor_Pressure_01"], samplingRate: "1s" } },
        { type: "moving_average", label: "Moving Average", description: "Window: 5 periods", orderIndex: 1, config: { windowFunction: "sma", windowSize: 5, inputMetric: "Sensor_Temp_01" } },
        { type: "derived", label: "Derived Metric", description: "Efficiency = (P / T) * 100", orderIndex: 2, config: { formula: "(b / a) * 100", inputMetrics: ["Sensor_Temp_01", "Sensor_Pressure_01"] } },
        { type: "anomaly_detection", label: "Anomaly Detection", description: "Z-Score threshold: 2σ", orderIndex: 3, config: { algorithm: "zscore", zscoreThreshold: 2, inputMetric: "Sensor_Temp_01" } },
      ];

      (async () => {
        for (const stage of defaultStages) {
          await api.stages.create(activePipelineId, stage);
        }
        queryClient.invalidateQueries({ queryKey: ["/api/pipelines", activePipelineId] });
      })();
    }
  }, [activePipelineData, activePipelineId]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground overflow-hidden">
      {/* Header */}
      <header className="h-16 border-b border-border/40 glass-panel flex items-center justify-between px-6 z-10 relative">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center border border-primary/30">
            <Hexagon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="font-semibold tracking-tight leading-none" data-testid="text-app-title">SensorFlux</h1>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">Treatment Pipeline</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/30 px-3 py-1.5 rounded-md border border-border/50">
            {connected ? (
              <>
                <Wifi className="w-4 h-4 text-emerald-500" />
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span data-testid="text-connection-status">Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-red-500" />
                <span data-testid="text-connection-status">Disconnected</span>
              </>
            )}
            <span className="font-mono text-xs">{sensorIds.length} sensors</span>
          </div>

          <Link href="/streams">
            <Button variant="outline" size="sm" className="gap-2" data-testid="button-manage-streams">
              <Radio className="w-4 h-4" />
              Streams
            </Button>
          </Link>
          {!simulationRunning ? (
            <Button size="sm" className="gap-2" onClick={startSimulation} data-testid="button-start-simulation">
              <PlayCircle className="w-4 h-4" />
              Start Simulation
            </Button>
          ) : (
            <Button size="sm" variant="destructive" className="gap-2" onClick={stopSimulation} data-testid="button-stop-simulation">
              Stop Simulation
            </Button>
          )}
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden relative z-0">
        {/* Left Sidebar - Pipeline Builder */}
        <aside className="w-80 border-r border-border/40 glass-panel flex flex-col z-10">
          <div className="p-4 border-b border-border/40 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Pipeline Stages</h2>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => setAddingStage(!addingStage)}
              data-testid="button-add-stage"
            >
              <Plus className="w-4 h-4" />
            </Button>
          </div>

          {addingStage && (
            <div className="p-4 border-b border-border/40 bg-muted/20 space-y-3">
              <Select value={newStageType} onValueChange={setNewStageType}>
                <SelectTrigger className="text-xs" data-testid="select-new-stage-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STAGE_TYPES.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                className="w-full"
                onClick={() => {
                  const stageType = STAGE_TYPES.find(t => t.value === newStageType)!;
                  const defaultConfigs: Record<string, any> = {
                    ingestion: { sensors: sensorIds.length > 0 ? sensorIds : ["Sensor_Temp_01"], samplingRate: "1s" },
                    moving_average: { windowFunction: "sma", windowSize: 5, inputMetric: sensorIds[0] || "Sensor_Temp_01" },
                    derived: { formula: "(b / a) * 100", inputMetrics: sensorIds.slice(0, 2) },
                    anomaly_detection: { algorithm: "zscore", zscoreThreshold: 2, inputMetric: sensorIds[0] || "Sensor_Temp_01" },
                  };
                  createStageMut.mutate({
                    type: newStageType,
                    label: stageType.label,
                    description: stageType.label,
                    orderIndex: stages.length,
                    config: defaultConfigs[newStageType] || {},
                  });
                }}
                data-testid="button-confirm-add-stage"
              >
                Add Stage
              </Button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {stages.map((stage: any, idx: number) => {
              const Icon = STAGE_ICONS[stage.type] || Activity;
              const hasAnomaly = stage.type === 'anomaly_detection' && hasAnomalies;
              return (
                <TreatmentNode
                  key={stage.id}
                  icon={Icon}
                  title={stage.label}
                  description={stage.description || stage.type}
                  active={activeStageId === stage.id}
                  onClick={() => setActiveStageId(stage.id)}
                  status={hasAnomaly ? 'warning' : 'active'}
                  onDelete={() => deleteStageMut.mutate(stage.id)}
                />
              );
            })}

            {stages.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">No stages yet. Add one above.</p>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 p-6 flex flex-col gap-6 overflow-y-auto">

            {/* Context Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight flex items-center gap-3" data-testid="text-stage-title">
                  {activeStage?.label || "Select a Stage"}
                  {activeStage?.type === 'anomaly_detection' && hasAnomalies && (
                    <Badge variant="destructive" className="animate-pulse">Anomalies Detected</Badge>
                  )}
                </h2>
                <p className="text-muted-foreground mt-1" data-testid="text-stage-description">
                  {sensorIds.length === 0
                    ? "Start the simulation to see live sensor data."
                    : `Visualizing output from the selected pipeline stage. ${sensorIds.length} active sensor(s).`
                  }
                </p>
              </div>

              {sensorIds.length > 0 && (
                <div className="flex gap-3">
                  {sensorIds.map(sid => {
                    const stats = snapshot[sid]?.stats;
                    if (!stats) return null;
                    return (
                      <div key={sid} className="bg-card/50 border border-border/50 rounded-lg px-4 py-2 text-center">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">{sid}</p>
                        <p className="text-lg font-mono font-semibold text-foreground" data-testid={`text-stat-mean-${sid}`}>
                          {stats.mean.toFixed(1)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          σ {stats.stddev.toFixed(2)} | n={stats.count}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Main Chart */}
            <div className="h-[400px] w-full glass-panel rounded-xl p-4 relative">
              {chartData.length === 0 ? (
                <div className="flex items-center justify-center h-full text-muted-foreground">
                  <div className="text-center space-y-2">
                    <Activity className="w-12 h-12 mx-auto opacity-30" />
                    <p>No data yet. Start the simulation or send metrics via the API.</p>
                    <p className="text-xs font-mono">POST /api/metrics/ingest {`{ sensorId, value }`}</p>
                  </div>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(217.2 32.6% 17.5% / 0.8)" vertical={false} />
                    <XAxis
                      dataKey="time"
                      stroke="hsl(215 20.2% 65.1%)"
                      fontSize={10}
                      tickMargin={10}
                      minTickGap={40}
                      axisLine={false}
                      fontFamily="JetBrains Mono"
                    />
                    <YAxis
                      stroke="hsl(215 20.2% 65.1%)"
                      fontSize={10}
                      axisLine={false}
                      tickLine={false}
                      fontFamily="JetBrains Mono"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(222 47% 11%)',
                        borderColor: 'hsl(217.2 32.6% 17.5%)',
                        borderRadius: '8px',
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '11px'
                      }}
                      itemStyle={{ color: 'hsl(210 40% 98%)' }}
                    />

                    {activeStage?.type === 'anomaly_detection' && anomalyRanges.map((range, i) => (
                      <ReferenceArea key={i} x1={range.start} x2={range.end} fill="hsl(0 62.8% 30.6% / 0.2)" stroke="hsl(0 62.8% 30.6% / 0.4)" />
                    ))}

                    {activeStage?.type === 'ingestion' && sensorIds.map((sid, i) => (
                      <Line key={sid} type="monotone" dataKey={sid} name={sid} stroke={`hsl(var(--chart-${(i % 5) + 1}))`} strokeWidth={2} dot={false} isAnimationActive={false} />
                    ))}

                    {activeStage?.type === 'moving_average' && (
                      <>
                        <Line type="monotone" dataKey="raw" name="Raw" stroke="hsl(190 90% 50% / 0.3)" strokeWidth={1} dot={false} isAnimationActive={false} />
                        <Line type="monotone" dataKey="smoothed" name="Smoothed" stroke="hsl(190 90% 50%)" strokeWidth={3} dot={false} isAnimationActive={false} />
                      </>
                    )}

                    {activeStage?.type === 'derived' && (
                      <Line type="monotone" dataKey="derived" name="Derived" stroke="hsl(140 80% 50%)" strokeWidth={2} dot={false} isAnimationActive={false} />
                    )}

                    {activeStage?.type === 'anomaly_detection' && (
                      <Line type="monotone" dataKey="value" name="Value" stroke="hsl(140 80% 50%)" strokeWidth={2} dot={false} isAnimationActive={false} />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Stage Configuration Panel */}
            {activeStage && (
              <div className="glass-panel rounded-xl border border-border/50 overflow-hidden mt-2">
                <div className="bg-muted/30 px-6 py-3 border-b border-border/50 flex items-center justify-between">
                  <h3 className="font-medium flex items-center gap-2 text-sm">
                    <Settings2 className="w-4 h-4 text-muted-foreground" />
                    Stage Configuration
                  </h3>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => {
                      updateStageMut.mutate({ id: activeStage.id, data: { config: activeStageConfig } });
                      toast({ title: "Configuration saved" });
                    }}
                    data-testid="button-save-config"
                  >
                    <Save className="w-3 h-3 mr-1" /> Save
                  </Button>
                </div>
                <div className="p-6">

                  {activeStage.type === 'ingestion' && (
                    <div className="grid grid-cols-3 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Source Sensors</label>
                        <div className="flex flex-wrap gap-2">
                          {(activeStageConfig.sensors || sensorIds).map((s: string) => (
                            <Badge key={s} variant="secondary" className="font-mono text-xs py-1">{s}</Badge>
                          ))}
                          {sensorIds.filter((s: string) => !(activeStageConfig.sensors || []).includes(s)).length > 0 && (
                            <Button variant="outline" size="sm" className="h-6 text-xs border-dashed">
                              <Plus className="w-3 h-3 mr-1" /> Add
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Sampling Rate</label>
                        <Select defaultValue={activeStageConfig.samplingRate || "1s"}>
                          <SelectTrigger className="font-mono text-xs">
                            <SelectValue placeholder="Select rate" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="100ms">100ms</SelectItem>
                            <SelectItem value="1s">1s</SelectItem>
                            <SelectItem value="10s">10s</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {activeStage.type === 'moving_average' && (
                    <div className="grid grid-cols-3 gap-8">
                      <div className="space-y-4">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Input Metric</label>
                        <Select defaultValue={activeStageConfig.inputMetric || sensorIds[0] || ""}>
                          <SelectTrigger className="font-mono text-xs">
                            <SelectValue placeholder="Select sensor" />
                          </SelectTrigger>
                          <SelectContent>
                            {sensorIds.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-4">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Window Function</label>
                        <Select defaultValue={activeStageConfig.windowFunction || "sma"}>
                          <SelectTrigger className="font-mono text-xs">
                            <SelectValue placeholder="Select function" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="sma">Simple Moving Average</SelectItem>
                            <SelectItem value="ema">Exponential Moving Average</SelectItem>
                            <SelectItem value="median">Rolling Median</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Window Size</label>
                          <span className="font-mono text-xs text-primary">{activeStageConfig.windowSize || 5} periods</span>
                        </div>
                        <Slider defaultValue={[activeStageConfig.windowSize || 5]} max={20} min={1} step={1} />
                      </div>
                    </div>
                  )}

                  {activeStage.type === 'derived' && (
                    <div className="space-y-4">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Formula Expression</label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                          <Zap className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <Input
                          defaultValue={activeStageConfig.formula || "(b / a) * 100"}
                          className="font-mono text-sm pl-10 bg-muted/20 border-primary/20 focus-visible:ring-primary/20"
                          data-testid="input-formula"
                        />
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>Variables:</span>
                        {(activeStageConfig.inputMetrics || sensorIds.slice(0, 2)).map((s: string, i: number) => (
                          <Badge key={s} variant="outline" className="font-mono text-[10px]">
                            {String.fromCharCode(97 + i)} = {s}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeStage.type === 'anomaly_detection' && (
                    <div className="grid grid-cols-3 gap-8">
                      <div className="space-y-4">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Input Metric</label>
                        <Select defaultValue={activeStageConfig.inputMetric || sensorIds[0] || ""}>
                          <SelectTrigger className="font-mono text-xs">
                            <SelectValue placeholder="Select sensor" />
                          </SelectTrigger>
                          <SelectContent>
                            {sensorIds.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-4">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Detection Algorithm</label>
                        <Select defaultValue={activeStageConfig.algorithm || "zscore"}>
                          <SelectTrigger className="font-mono text-xs">
                            <SelectValue placeholder="Select algorithm" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="threshold">Static Threshold</SelectItem>
                            <SelectItem value="zscore">Z-Score (Standard Deviation)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-4">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Z-Score Threshold</label>
                        <div className="flex items-center gap-4">
                          <Slider defaultValue={[activeStageConfig.zscoreThreshold || 2]} max={5} min={0.5} step={0.5} className="flex-1" />
                          <Input
                            value={activeStageConfig.zscoreThreshold || 2}
                            readOnly
                            className="w-16 font-mono text-xs text-center bg-muted/20"
                            data-testid="input-zscore-threshold"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}