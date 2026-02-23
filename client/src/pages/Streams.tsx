import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from "@/components/ui/dialog";
import {
  Hexagon, Plus, Trash2, Zap, Shield, TestTube, ArrowLeft,
  Radio, Database, Globe, Webhook, Wifi, RefreshCw
} from "lucide-react";
import { Link } from "wouter";

const STREAM_TYPES = [
  { value: "prometheus", label: "Prometheus", icon: Database, description: "Query Prometheus metrics endpoint" },
  { value: "influxdb", label: "InfluxDB", icon: Database, description: "Query InfluxDB v2 API with Flux" },
  { value: "rest_poll", label: "REST API (Polling)", icon: Globe, description: "Poll any REST endpoint periodically" },
  { value: "websocket", label: "WebSocket", icon: Wifi, description: "Subscribe to a WebSocket stream" },
  { value: "webhook", label: "Webhook (Inbound)", icon: Webhook, description: "Receive pushed metrics via HTTP POST" },
];

const TYPE_ICONS: Record<string, React.ElementType> = {
  prometheus: Database,
  influxdb: Database,
  rest_poll: Globe,
  websocket: Wifi,
  webhook: Webhook,
  mqtt: Radio,
};

interface StreamFormData {
  name: string;
  type: string;
  description: string;
  config: Record<string, any>;
  credentials: {
    apiKey?: string;
    token?: string;
    username?: string;
    password?: string;
  };
}

const defaultConfig: Record<string, any> = {
  prometheus: { url: "", query: "up", pollingIntervalMs: 5000, metricPrefix: "prom_" },
  influxdb: { url: "", org: "", bucket: "", query: "", pollingIntervalMs: 5000, metricPrefix: "influx_" },
  rest_poll: { url: "", method: "GET", headers: {}, pollingIntervalMs: 5000, responsePath: "", metricPrefix: "rest_" },
  websocket: { url: "", metricPrefix: "ws_" },
  webhook: { metricPrefix: "hook_" },
};

function StreamForm({ initial, onSubmit, submitLabel }: {
  initial?: StreamFormData;
  onSubmit: (data: StreamFormData) => void;
  submitLabel: string;
}) {
  const [form, setForm] = useState<StreamFormData>(initial || {
    name: "",
    type: "rest_poll",
    description: "",
    config: { ...defaultConfig["rest_poll"] },
    credentials: {},
  });

  const updateConfig = (key: string, value: any) => {
    setForm(f => ({ ...f, config: { ...f.config, [key]: value } }));
  };

  const updateCreds = (key: string, value: string) => {
    setForm(f => ({ ...f, credentials: { ...f.credentials, [key]: value } }));
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Name</label>
          <Input
            value={form.name}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            placeholder="My Metrics Source"
            data-testid="input-stream-name"
          />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Type</label>
          <Select
            value={form.type}
            onValueChange={v => setForm(f => ({ ...f, type: v, config: { ...defaultConfig[v] } }))}
          >
            <SelectTrigger data-testid="select-stream-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STREAM_TYPES.map(t => (
                <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Description</label>
        <Input
          value={form.description}
          onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
          placeholder="Optional description"
          data-testid="input-stream-description"
        />
      </div>

      {/* Type-specific config */}
      <div className="border border-border/50 rounded-lg p-4 space-y-4 bg-muted/10">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
          <Zap className="w-3 h-3" /> Connection Configuration
        </h4>

        {(form.type === "prometheus" || form.type === "influxdb" || form.type === "rest_poll") && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">URL</label>
              <Input
                value={form.config.url || ""}
                onChange={e => updateConfig("url", e.target.value)}
                placeholder={form.type === "prometheus" ? "http://prometheus:9090" : form.type === "influxdb" ? "http://influxdb:8086" : "https://api.example.com/metrics"}
                className="font-mono text-xs"
                data-testid="input-config-url"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Polling Interval (ms)</label>
                <Input
                  type="number"
                  value={form.config.pollingIntervalMs || 5000}
                  onChange={e => updateConfig("pollingIntervalMs", parseInt(e.target.value) || 5000)}
                  className="font-mono text-xs"
                  data-testid="input-config-interval"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Metric Prefix</label>
                <Input
                  value={form.config.metricPrefix || ""}
                  onChange={e => updateConfig("metricPrefix", e.target.value)}
                  className="font-mono text-xs"
                  data-testid="input-config-prefix"
                />
              </div>
            </div>
          </div>
        )}

        {form.type === "prometheus" && (
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">PromQL Query</label>
            <Input
              value={form.config.query || ""}
              onChange={e => updateConfig("query", e.target.value)}
              placeholder='up or rate(http_requests_total[5m])'
              className="font-mono text-xs"
              data-testid="input-config-query"
            />
          </div>
        )}

        {form.type === "influxdb" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Organization</label>
                <Input value={form.config.org || ""} onChange={e => updateConfig("org", e.target.value)} className="font-mono text-xs" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Bucket</label>
                <Input value={form.config.bucket || ""} onChange={e => updateConfig("bucket", e.target.value)} className="font-mono text-xs" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Flux Query</label>
              <Input value={form.config.query || ""} onChange={e => updateConfig("query", e.target.value)} placeholder='from(bucket: "my-bucket") |> range(start: -1m)' className="font-mono text-xs" />
            </div>
          </>
        )}

        {form.type === "rest_poll" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">HTTP Method</label>
                <Select value={form.config.method || "GET"} onValueChange={v => updateConfig("method", v)}>
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GET">GET</SelectItem>
                    <SelectItem value="POST">POST</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Response Path (dot notation)</label>
                <Input value={form.config.responsePath || ""} onChange={e => updateConfig("responsePath", e.target.value)} placeholder="data.metrics" className="font-mono text-xs" />
              </div>
            </div>
          </>
        )}

        {form.type === "websocket" && (
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">WebSocket URL</label>
            <Input
              value={form.config.url || ""}
              onChange={e => updateConfig("url", e.target.value)}
              placeholder="wss://stream.example.com/metrics"
              className="font-mono text-xs"
              data-testid="input-config-ws-url"
            />
          </div>
        )}

        {form.type === "webhook" && (
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Metric Prefix</label>
            <Input
              value={form.config.metricPrefix || "hook_"}
              onChange={e => updateConfig("metricPrefix", e.target.value)}
              className="font-mono text-xs"
            />
            <p className="text-[10px] text-muted-foreground mt-2">
              After creating, send POST requests to <code className="bg-muted px-1 rounded">/api/streams/[id]/webhook</code>
            </p>
          </div>
        )}
      </div>

      {/* Credentials */}
      <div className="border border-border/50 rounded-lg p-4 space-y-4 bg-muted/10">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
          <Shield className="w-3 h-3" /> Entitlements & Credentials
          <Badge variant="secondary" className="text-[9px] ml-auto">AES-256 Encrypted</Badge>
        </h4>
        <p className="text-[11px] text-muted-foreground">
          Credentials are encrypted at rest and never exposed in API responses.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">API Key</label>
            <Input
              type="password"
              value={form.credentials.apiKey || ""}
              onChange={e => updateCreds("apiKey", e.target.value)}
              placeholder="sk-..."
              className="font-mono text-xs"
              data-testid="input-cred-apikey"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Token</label>
            <Input
              type="password"
              value={form.credentials.token || ""}
              onChange={e => updateCreds("token", e.target.value)}
              placeholder="Bearer token"
              className="font-mono text-xs"
              data-testid="input-cred-token"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Username</label>
            <Input
              value={form.credentials.username || ""}
              onChange={e => updateCreds("username", e.target.value)}
              className="font-mono text-xs"
              data-testid="input-cred-username"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Password</label>
            <Input
              type="password"
              value={form.credentials.password || ""}
              onChange={e => updateCreds("password", e.target.value)}
              className="font-mono text-xs"
              data-testid="input-cred-password"
            />
          </div>
        </div>
      </div>

      <Button onClick={() => onSubmit(form)} className="w-full" data-testid="button-submit-stream">
        {submitLabel}
      </Button>
    </div>
  );
}

export default function StreamsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data: streams = [] } = useQuery({
    queryKey: ["/api/streams"],
    queryFn: api.streams.list,
  });

  const createMut = useMutation({
    mutationFn: api.streams.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/streams"] });
      setDialogOpen(false);
      toast({ title: "Stream created" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: api.streams.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/streams"] });
      toast({ title: "Stream deleted" });
    },
  });

  const enableMut = useMutation({
    mutationFn: (args: { id: string; enable: boolean }) =>
      args.enable ? api.streams.enable(args.id) : api.streams.disable(args.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/streams"] });
    },
  });

  const testMut = useMutation({
    mutationFn: api.streams.test,
    onSuccess: (result: any) => {
      toast({
        title: result.success ? "Connection Successful" : "Connection Failed",
        description: result.message,
        variant: result.success ? "default" : "destructive",
      });
    },
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="h-16 border-b border-border/40 glass-panel flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" className="mr-2" data-testid="button-back-dashboard">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center border border-primary/30">
            <Hexagon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="font-semibold tracking-tight leading-none">Metric Streams</h1>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">Connection Management</p>
          </div>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-2" data-testid="button-new-stream">
              <Plus className="w-4 h-4" /> New Stream
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create Metric Stream</DialogTitle>
            </DialogHeader>
            <StreamForm
              onSubmit={(data) => createMut.mutate(data)}
              submitLabel="Create Stream"
            />
          </DialogContent>
        </Dialog>
      </header>

      <div className="max-w-5xl mx-auto p-6 space-y-6">

        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Connected Sources</h2>
            <p className="text-muted-foreground mt-1">
              Manage external metric stores, streams, and webhooks. Credentials are encrypted with AES-256-GCM.
            </p>
          </div>
          <Badge variant="secondary" className="font-mono text-xs">
            {streams.length} stream{streams.length !== 1 ? "s" : ""}
          </Badge>
        </div>

        {streams.length === 0 && (
          <div className="glass-panel rounded-xl border border-border/50 p-12 text-center">
            <Radio className="w-12 h-12 mx-auto text-muted-foreground/30 mb-4" />
            <h3 className="text-lg font-medium text-muted-foreground">No Streams Connected</h3>
            <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">
              Connect to Prometheus, InfluxDB, REST APIs, WebSocket feeds, or set up webhooks to receive pushed metrics.
            </p>
            <Button className="mt-6 gap-2" onClick={() => setDialogOpen(true)} data-testid="button-first-stream">
              <Plus className="w-4 h-4" /> Add Your First Stream
            </Button>
          </div>
        )}

        <div className="grid gap-4">
          {streams.map((stream: any) => {
            const Icon = TYPE_ICONS[stream.type] || Globe;
            const isActive = stream.connectorStatus?.active;
            const streamType = STREAM_TYPES.find(t => t.value === stream.type);

            return (
              <div
                key={stream.id}
                className="glass-panel rounded-xl border border-border/50 p-5"
                data-testid={`card-stream-${stream.id}`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className={`p-3 rounded-lg ${isActive ? 'bg-emerald-500/10 text-emerald-500' : 'bg-muted text-muted-foreground'}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold" data-testid={`text-stream-name-${stream.id}`}>{stream.name}</h3>
                        <Badge variant="outline" className="font-mono text-[10px]">{streamType?.label || stream.type}</Badge>
                        {stream.hasCredentials && (
                          <Badge variant="secondary" className="text-[9px] gap-1">
                            <Shield className="w-2.5 h-2.5" /> Secured
                          </Badge>
                        )}
                        {isActive ? (
                          <Badge className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-[10px]">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse mr-1" />
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px] text-muted-foreground">Inactive</Badge>
                        )}
                      </div>
                      {stream.description && (
                        <p className="text-sm text-muted-foreground mt-1">{stream.description}</p>
                      )}
                      <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground font-mono">
                        {(stream.config as any)?.url && (
                          <span className="truncate max-w-sm">{(stream.config as any).url}</span>
                        )}
                        {(stream.config as any)?.pollingIntervalMs && (
                          <span>{(stream.config as any).pollingIntervalMs}ms</span>
                        )}
                        {stream.type === "webhook" && (
                          <span className="text-primary">POST /api/streams/{stream.id}/webhook</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      onClick={() => testMut.mutate(stream.id)}
                      disabled={testMut.isPending}
                      data-testid={`button-test-${stream.id}`}
                    >
                      <TestTube className="w-3 h-3" /> Test
                    </Button>
                    <Switch
                      checked={stream.enabled}
                      onCheckedChange={(checked) => enableMut.mutate({ id: stream.id, enable: checked })}
                      data-testid={`switch-enable-${stream.id}`}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => deleteMut.mutate(stream.id)}
                      data-testid={`button-delete-${stream.id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}