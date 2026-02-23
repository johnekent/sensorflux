import { useState, useEffect, useRef, useCallback } from "react";

export interface SensorSnapshot {
  [sensorId: string]: {
    raw: { timestamp: number; value: number }[];
    stats: {
      mean: number;
      median: number;
      min: number;
      max: number;
      stddev: number;
      count: number;
    } | null;
    sma5: { timestamp: number; value: number }[];
    anomaliesZScore: { timestamp: number; value: number; isAnomaly: boolean; zScore: number }[];
  };
}

export function useMetricsWebSocket() {
  const [snapshot, setSnapshot] = useState<SensorSnapshot>({});
  const [connected, setConnected] = useState(false);
  const [metricsPerSec, setMetricsPerSec] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const countRef = useRef(0);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    function connect() {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify({ type: "subscribe" }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "snapshot") {
            setSnapshot(msg.data);
            countRef.current++;
          }
        } catch {}
      };

      ws.onclose = () => {
        setConnected(false);
        setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    const rateInterval = setInterval(() => {
      setMetricsPerSec(countRef.current);
      countRef.current = 0;
    }, 1000);

    return () => {
      clearInterval(rateInterval);
      wsRef.current?.close();
    };
  }, []);

  const sendMetric = useCallback((sensorId: string, value: number) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "ingest", sensorId, value, timestamp: Date.now() }));
    }
  }, []);

  return { snapshot, connected, metricsPerSec, sendMetric };
}