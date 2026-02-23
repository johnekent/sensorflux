# SensorFlux - Metric Treatment & Display

## Overview

SensorFlux is a real-time sensor metrics dashboard application for visualizing, processing, and analyzing time-series data. It provides a customizable pipeline system where users can define treatment stages (ingestion, moving averages, derived metrics, anomaly detection) that process streaming sensor data. The app features real-time WebSocket-based data streaming, interactive charts, and a pipeline builder UI.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend (React + Vite)

- **Framework**: React with TypeScript, bundled by Vite
- **Routing**: `wouter` for lightweight client-side routing (single Dashboard page + 404)
- **State Management**: `@tanstack/react-query` for server state, React hooks for local state
- **Real-time Data**: Custom WebSocket hook (`use-websocket.ts`) connects to `/ws` for live sensor snapshots
- **UI Components**: shadcn/ui component library (new-york style) built on Radix UI primitives
- **Styling**: Tailwind CSS v4 with CSS variables for theming, dark mode by default
- **Charts**: Recharts library for time-series line charts with anomaly visualization
- **API Client**: Custom fetch wrapper in `client/src/lib/api.ts` for REST endpoints
- **Fonts**: Inter (UI text) and JetBrains Mono (monospace/code)
- **Path aliases**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`

### Backend (Express + Node.js)

- **Framework**: Express 5 on Node.js, written in TypeScript, run with `tsx`
- **HTTP Server**: Node `http.createServer` wrapping Express (needed for WebSocket upgrade)
- **WebSocket**: `ws` library for real-time metric streaming to connected clients
- **Metrics Engine**: In-memory processing engine (`server/metrics-engine.ts`) using `simple-statistics` for:
  - Buffered metric ingestion per sensor (max 500 points)
  - Simple/exponential/median moving averages
  - Z-score anomaly detection
  - Statistical aggregations (mean, median, stddev, min, max)
- **API Design**: RESTful CRUD for pipelines and treatment stages, plus metrics endpoints
- **Dev Mode**: Vite dev server middleware with HMR served through the Express app
- **Production**: Static file serving from `dist/public` with SPA fallback

### Database (PostgreSQL + Drizzle ORM)

- **ORM**: Drizzle ORM with PostgreSQL dialect
- **Connection**: `pg` Pool using `DATABASE_URL` environment variable
- **Schema** (in `shared/schema.ts`):
  - `pipelines` - Processing pipeline definitions (id, name, description, isActive)
  - `treatment_stages` - Ordered stages within pipelines (id, pipelineId, orderIndex, type, label, config as JSONB)
- **Validation**: `drizzle-zod` generates Zod schemas from table definitions; additional config schemas for each stage type
- **Migrations**: `drizzle-kit push` for schema synchronization (no migration files workflow)
- **Storage Layer**: `server/storage.ts` implements `IStorage` interface with `DatabaseStorage` class

### Build System

- **Client Build**: Vite builds to `dist/public`
- **Server Build**: esbuild bundles server to `dist/index.cjs` with selective dependency bundling (allowlist pattern to reduce cold start times)
- **Scripts**:
  - `npm run dev` - Development server with Vite HMR
  - `npm run build` - Production build (client + server)
  - `npm start` - Run production build
  - `npm run db:push` - Push schema changes to database

### Key Design Decisions

1. **In-memory metrics engine**: Sensor data is processed in-memory rather than stored in the database for real-time performance. The database stores pipeline/stage configurations only.
2. **WebSocket for streaming**: Chosen over polling for low-latency real-time sensor data delivery to the dashboard.
3. **Shared schema**: The `shared/` directory contains types and schemas used by both client and server, ensuring type safety across the stack.
4. **JSONB config column**: Treatment stage configurations are stored as JSONB, allowing flexible per-stage-type configuration without schema changes.

## External Dependencies

- **PostgreSQL**: Primary database, connected via `DATABASE_URL` environment variable. Required for pipeline and stage persistence.
- **Google Fonts**: Inter and JetBrains Mono loaded from `fonts.googleapis.com`
- **No authentication**: The app currently has no auth system
- **No external APIs**: Sensor data is generated/ingested internally, not from external services