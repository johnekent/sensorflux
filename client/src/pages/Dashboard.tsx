import React, { useState } from 'react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, ReferenceLine 
} from 'recharts';
import { 
  Activity, Settings2, Plus, ArrowRight, Zap, Filter, Search, ChevronDown, Save, Play, PlayCircle, Layers, BellRing, Hexagon
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";

// Mock Data Generation
const generateData = () => {
  const data = [];
  let baseTemp = 45;
  let basePressure = 120;
  
  for (let i = 0; i < 100; i++) {
    const time = new Date(Date.now() - (100 - i) * 60000);
    // Add some noise and occasional spikes (anomalies)
    const isAnomaly = i > 70 && i < 75;
    
    data.push({
      time: time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      rawTemp: baseTemp + Math.sin(i / 5) * 5 + (Math.random() * 2 - 1) + (isAnomaly ? 15 : 0),
      rawPressure: basePressure + Math.cos(i / 4) * 10 + (Math.random() * 5 - 2.5) - (isAnomaly ? 25 : 0),
      isAnomaly
    });
  }
  
  // Calculate treatments
  return data.map((d, i, arr) => {
    // 5-point moving average for temp
    const window = arr.slice(Math.max(0, i - 4), i + 1);
    const avgTemp = window.reduce((sum, val) => sum + val.rawTemp, 0) / window.length;
    
    // Derived metric: Efficiency (Pressure / Temp)
    const efficiency = (d.rawPressure / d.rawTemp) * 100;

    return {
      ...d,
      smoothTemp: avgTemp,
      efficiency: efficiency,
    };
  });
};

const MOCK_DATA = generateData();

// Components
const TreatmentNode = ({ icon: Icon, title, description, active, onClick, status = "active" }) => (
  <div 
    onClick={onClick}
    className={`p-4 rounded-xl border transition-all cursor-pointer ${
      active 
        ? 'bg-primary/10 border-primary shadow-[0_0_15px_rgba(var(--primary),0.2)]' 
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
      {status === 'warning' && (
        <Badge variant="destructive" className="bg-destructive/20 text-red-400 border-none">Anomaly</Badge>
      )}
    </div>
  </div>
);

export default function Dashboard() {
  const [activeTreatment, setActiveTreatment] = useState('raw');
  
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground overflow-hidden">
      {/* Header */}
      <header className="h-16 border-b border-border/40 glass-panel flex items-center justify-between px-6 z-10 relative">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center border border-primary/30">
            <Hexagon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="font-semibold tracking-tight leading-none">SensorFlux</h1>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">Treatment Pipeline</p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/30 px-3 py-1.5 rounded-md border border-border/50">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Receiving 142 metrics/sec
          </div>
          <Button variant="outline" size="sm" className="gap-2">
            <Save className="w-4 h-4" />
            Save View
          </Button>
          <Button size="sm" className="gap-2">
            <PlayCircle className="w-4 h-4" />
            Deploy Pipeline
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden relative z-0">
        {/* Left Sidebar - Pipeline Builder */}
        <aside className="w-80 border-r border-border/40 glass-panel flex flex-col z-10">
          <div className="p-4 border-b border-border/40 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Pipeline Stages</h2>
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="relative">
              {/* Connection Line */}
              <div className="absolute left-[1.35rem] top-10 bottom-4 w-px bg-border/50" />
              
              <div className="space-y-4 relative">
                <TreatmentNode 
                  icon={Activity} 
                  title="Raw Ingestion" 
                  description="Sensor_Temp_01, Sensor_Pressure_01" 
                  active={activeTreatment === 'raw'}
                  onClick={() => setActiveTreatment('raw')}
                />
                
                <div className="pl-6 relative">
                  <div className="absolute left-[-0.65rem] top-6 w-4 h-px bg-border/50" />
                  <TreatmentNode 
                    icon={Filter} 
                    title="Moving Average" 
                    description="Window: 5 periods" 
                    active={activeTreatment === 'smooth'}
                    onClick={() => setActiveTreatment('smooth')}
                  />
                </div>
                
                <div className="pl-6 relative">
                  <div className="absolute left-[-0.65rem] top-6 w-4 h-px bg-border/50" />
                  <TreatmentNode 
                    icon={Layers} 
                    title="Derived Metric" 
                    description="Efficiency = (P / T) * 100" 
                    active={activeTreatment === 'derived'}
                    onClick={() => setActiveTreatment('derived')}
                  />
                </div>
                
                <div className="pl-6 relative">
                  <div className="absolute left-[-0.65rem] top-6 w-4 h-px bg-border/50" />
                  <TreatmentNode 
                    icon={BellRing} 
                    title="Anomaly Detection" 
                    description="Threshold > 250" 
                    active={activeTreatment === 'anomaly'}
                    onClick={() => setActiveTreatment('anomaly')}
                    status="warning"
                  />
                </div>
              </div>
            </div>
            
            <Button variant="outline" className="w-full mt-4 border-dashed border-muted-foreground/30 text-muted-foreground hover:text-foreground">
              <Plus className="w-4 h-4 mr-2" /> Add Treatment Stage
            </Button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 flex flex-col min-w-0">
          {/* Chart Area */}
          <div className="flex-1 p-6 flex flex-col gap-6 overflow-y-auto">
            
            {/* Context Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight flex items-center gap-3">
                  {activeTreatment === 'raw' && "Raw Sensor Data"}
                  {activeTreatment === 'smooth' && "Smoothed Data (5-Period MA)"}
                  {activeTreatment === 'derived' && "Derived: System Efficiency"}
                  {activeTreatment === 'anomaly' && "Anomaly Detection View"}
                  
                  {activeTreatment === 'anomaly' && (
                    <Badge variant="destructive" className="animate-pulse">Anomalies Detected</Badge>
                  )}
                </h2>
                <p className="text-muted-foreground mt-1">
                  Visualizing output from the selected pipeline stage.
                </p>
              </div>
              
              <div className="flex items-center gap-2 bg-card p-1 rounded-lg border border-border/50">
                <Button variant="ghost" size="sm" className="h-8 text-xs">1H</Button>
                <Button variant="secondary" size="sm" className="h-8 text-xs bg-muted">24H</Button>
                <Button variant="ghost" size="sm" className="h-8 text-xs">7D</Button>
              </div>
            </div>

            {/* Main Chart */}
            <div className="h-[400px] w-full glass-panel rounded-xl p-4 relative">
              {activeTreatment === 'anomaly' && (
                <div className="absolute top-4 right-4 z-10 flex items-center gap-4 bg-background/80 backdrop-blur-md px-3 py-2 rounded-md border border-destructive/20">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-red-500/20 border border-red-500" />
                    <span className="text-xs text-muted-foreground">Anomaly Range</span>
                  </div>
                </div>
              )}
              
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={MOCK_DATA} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.5)" vertical={false} />
                  <XAxis 
                    dataKey="time" 
                    stroke="hsl(var(--muted-foreground))" 
                    fontSize={12} 
                    tickMargin={10}
                    minTickGap={30}
                    axisLine={false}
                  />
                  <YAxis 
                    stroke="hsl(var(--muted-foreground))" 
                    fontSize={12} 
                    tickFormatter={(value) => `${value}`}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'hsl(var(--card))', 
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '8px',
                      fontFamily: 'JetBrains Mono, monospace',
                      fontSize: '12px'
                    }}
                    itemStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  
                  {activeTreatment === 'anomaly' && (
                    <ReferenceArea x1={MOCK_DATA[70].time} x2={MOCK_DATA[75].time} fill="hsl(var(--destructive) / 0.1)" stroke="hsl(var(--destructive) / 0.3)" />
                  )}
                  {activeTreatment === 'anomaly' && (
                    <ReferenceLine y={250} stroke="hsl(var(--destructive))" strokeDasharray="3 3" label={{ position: 'top', value: 'Threshold', fill: 'hsl(var(--destructive))', fontSize: 10 }} />
                  )}

                  {activeTreatment === 'raw' && (
                    <>
                      <Line type="monotone" dataKey="rawTemp" name="Temp (°C)" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="rawPressure" name="Pressure (PSI)" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={false} isAnimationActive={false} opacity={0.5} />
                    </>
                  )}
                  
                  {activeTreatment === 'smooth' && (
                    <>
                      <Line type="monotone" dataKey="rawTemp" name="Raw Temp" stroke="hsl(var(--chart-1) / 0.3)" strokeWidth={1} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="smoothTemp" name="Smoothed Temp" stroke="hsl(var(--chart-1))" strokeWidth={3} dot={false} isAnimationActive={false} />
                    </>
                  )}

                  {activeTreatment === 'derived' && (
                    <Line type="monotone" dataKey="efficiency" name="Efficiency Index" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={false} isAnimationActive={false} />
                  )}

                  {activeTreatment === 'anomaly' && (
                    <Line type="monotone" dataKey="efficiency" name="Efficiency Index" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={false} isAnimationActive={false} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Stage Configuration Panel */}
            <div className="glass-panel rounded-xl border border-border/50 overflow-hidden mt-2">
              <div className="bg-muted/30 px-6 py-3 border-b border-border/50 flex items-center justify-between">
                <h3 className="font-medium flex items-center gap-2 text-sm">
                  <Settings2 className="w-4 h-4 text-muted-foreground" />
                  Stage Configuration
                </h3>
              </div>
              <div className="p-6">
                
                {activeTreatment === 'raw' && (
                  <div className="grid grid-cols-3 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Source Sensors</label>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="secondary" className="font-mono text-xs py-1">Sensor_Temp_01</Badge>
                        <Badge variant="secondary" className="font-mono text-xs py-1">Sensor_Pressure_01</Badge>
                        <Button variant="outline" size="sm" className="h-6 text-xs border-dashed"><Plus className="w-3 h-3 mr-1"/> Add</Button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Sampling Rate</label>
                      <Select defaultValue="1s">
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

                {activeTreatment === 'smooth' && (
                  <div className="grid grid-cols-2 gap-8">
                    <div className="space-y-4">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Window Function</label>
                      <Select defaultValue="sma">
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
                        <span className="font-mono text-xs text-primary">5 periods</span>
                      </div>
                      <Slider defaultValue={[5]} max={20} min={1} step={1} />
                    </div>
                  </div>
                )}

                {activeTreatment === 'derived' && (
                  <div className="space-y-4">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Formula Expression</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                        <Zap className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <Input 
                        value="( Sensor_Pressure_01 / Sensor_Temp_01 ) * 100" 
                        readOnly 
                        className="font-mono text-sm pl-10 bg-muted/20 border-primary/20 focus-visible:ring-primary/20"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground cursor-pointer hover:bg-muted">ABS()</Badge>
                      <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground cursor-pointer hover:bg-muted">LOG()</Badge>
                      <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground cursor-pointer hover:bg-muted">DERIVATIVE()</Badge>
                    </div>
                  </div>
                )}

                {activeTreatment === 'anomaly' && (
                  <div className="grid grid-cols-2 gap-8">
                    <div className="space-y-4">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Detection Algorithm</label>
                      <Select defaultValue="threshold">
                        <SelectTrigger className="font-mono text-xs">
                          <SelectValue placeholder="Select algorithm" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="threshold">Static Threshold</SelectItem>
                          <SelectItem value="zscore">Z-Score (Standard Deviation)</SelectItem>
                          <SelectItem value="isolation">Isolation Forest</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-4">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Upper Threshold</label>
                      <div className="flex items-center gap-4">
                        <Slider defaultValue={[250]} max={500} min={0} step={10} className="flex-1" />
                        <Input value="250" readOnly className="w-20 font-mono text-xs text-center bg-muted/20" />
                      </div>
                    </div>
                  </div>
                )}
                
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
}