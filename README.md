# PRAVAH — Leak Intelligence for Intermittent Grids

**INCURSION 2027 — Track 5: Survival City | Problem Statement SC-3: Leak Detection in Intermittent Water Supply Networks**  
**Team Xspark**

PRAVAH is a physics-informed leak detection, sparse-sensor localization, and FAVAD pressure-management platform purpose-built for **intermittent water supply (IWS)** urban grids where conventional single-day Minimum Night Flow (MNF) fails due to household rooftop/sump tank filling surges and shifted valve schedules (Al-Washali et al., 2019).

---

## System Architecture

```text
WNTR EPANET 2.2 (PDD) / Organizer CSV or .inp
        │
        ▼
[simulator/data_adapter.py]  ──► Unified IntermittentNetworkDataset (3 DMAs, 30.8% sparse loggers)
        │
        ▼
[engine/phase_fsm.py]        ──► Telemetry-driven 4-Phase FSM (OFF_EMPTY → FILLING_SURGE → PRESSURIZED → DRAINING)
        │
        ▼
[engine/detector.py]         ──► Tank-Fill Exponential Decomposition + Hazen-Williams Residuals + CUSUM + XGBoost
        │
        ▼
[engine/localizer.py]        ──► WNTR Sensitivity-Matrix Cosine Localizer (Top-1/Top-2) + FAVAD Volume Integrator
        │
        ▼
[engine/bonus_modules.py]    ──► Bonus 1: Dispatch Queue | Bonus 2: FAVAD PRV Advisor | Bonus 3: Noise/Dropout Harness
        │
        ├──► artifacts/{benchmark_report,demo_bundle}.json (+ auto-sync to frontend/public/data/)
        ├──► [backend/]  FastAPI + SQLAlchemy 2.0 (6 normalized tables: PostgreSQL/Supabase or zero-config SQLite)
        └──► [frontend/] React + Vite + TypeScript + Tailwind + Leaflet + Recharts (Vercel dual-mode dashboard)
```

---

## Verified SC-3 Benchmark Results (Unseen Test Days 17–21)

Strict chronological protocol with zero future leakage:
- **Train**: Days 1–12 (`2027-01-01` to `2027-01-12`) — hydraulic baseline calibration & XGBoost training
- **Validation**: Days 13–16 (`2027-01-13` to `2027-01-16`) — threshold tuning for both Single-Day MNF and PRAVAH
- **Unseen Test**: Days 17–21 (`2027-01-17` to `2027-01-21`, 15 DMA-cycles: 8 diverse leaks, 7 clean cycles including weekend high-depletion surges)

| SC-3 Evaluation Metric | Single-Day MNF | PRAVAH Engine |
| :--- | ---: | ---: |
| **Detection Precision** | 72.7% (`3 FP`) | **100.0%** (`0 FP`) |
| **Detection Recall** | 100.0% (`0 FN`) | **100.0%** (`0 FN`) |
| **Detection F1-Score** | 84.2% | **100.0%** |
| **Area Localization Accuracy (Top-1 / Top-2)** | N/A (Zone Only) | **100.0% / 100.0%** |
| **Pipe-Segment Localization (Top-1 / Top-2)** | N/A (Zone Only) | **50.0% / 87.5%** |
| **Water-Loss MAE (True Leak Cycles)** | 20,314.4 L/day | **4,320.2 L/day** (4.7× lower) |
| **Water-Loss MAPE (True Leak Cycles)** | 63.10% | **12.23%** (5.2× lower) |
| **Water-Loss MAE (All 15 Test Cycles)** | 16,844.7 L/day | **2,304.1 L/day** (7.3× lower) |

- **Bonus 1 (Ranked Inspection Queue)**: Ranks all 8 unseen test leaks (`CRITICAL` / `HIGH`) with severity-calibrated confidence scores (`0.81`–`0.90`).
- **Bonus 2 (FAVAD PRV Pressure Advisor)**: Recommends safe zone PRV setpoint reductions saving **43,514 L/day (1,305.4 m³/month)** across the 3 DMAs while holding critical tail-end pressure ≥ `14.0 m` (above the `12.0 m` minimum service standard).
- **Bonus 3 (Noise & Dropout Resilience)**: Zero NaNs and zero crashes across Gaussian noise (`2%–15%`) and random missing telemetry (`5%–30%`), maintaining `100.0%` precision, `87.5%` recall, and `87.5%` Top-2 area localization even at **30% random missing data** with automatic `HIGH_UNCERTAINTY_ALERT` warnings.

---

## Quickstart & Exact Commands

### 1. Python Environment Setup (Python 3.12 recommended)

Root [requirements.txt](requirements.txt) is intentionally kept lean (`fastapi`, `pydantic`, `sqlalchemy`, `psycopg2-binary`) so Vercel's Python serverless bundle stays tiny and cold-starts fast. For local development, WNTR simulation, ML training, and testing, install [requirements-ml.txt](requirements-ml.txt):

```bash
python3.12 -m venv ".venv"
".venv/bin/python" -m pip install -r "requirements-ml.txt"
```

### 2. Run Full 21-Day WNTR Simulation & SC-3 Benchmarks

```bash
".venv/bin/python" -m benchmarks.train_and_evaluate
# Pass --regenerate to re-run EPANET 2.2 instead of using data/simulated/
```

This generates [artifacts/benchmark_report.json](artifacts/benchmark_report.json) and [artifacts/demo_bundle.json](artifacts/demo_bundle.json) and auto-syncs snapshots into `frontend/public/data/`.

### 3. Run FastAPI Backend Locally (6 Normalized SQLAlchemy Tables)

Uses PostgreSQL/Supabase if `DATABASE_URL` is set, or automatically falls back to local SQLite (`./pravah.db`) and seeds all 6 tables (`dma_zones`, `pipe_segments`, `telemetry_readings`, `leak_incidents`, `inspection_queue`, `benchmark_runs`) on startup:

```bash
".venv/bin/python" -m uvicorn backend.main:app --reload --port 8000
```

Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 4. Run React + Leaflet + Recharts Operator Dashboard

```bash
cd "frontend"
npm install
npm run dev
```

`frontend/vite.config.ts` proxies `/api` directly to `http://127.0.0.1:8000` in local dev, and falls back cleanly to `/data/demo_bundle.json` if the local backend is stopped.

### 5. Run Complete Automated Test Suite (Pipeline + FastAPI API)

```bash
".venv/bin/python" -m pytest -v
```

---

## Single-Project Full-Stack Vercel Deployment

Both the **React/Vite operator dashboard** and the **FastAPI + SQLAlchemy backend** deploy together in **one single Vercel project** via [api/index.py](api/index.py) and [vercel.json](vercel.json):
- **Live Same-Origin Routes**:
  - `/` — React + Leaflet + Recharts Operator Dashboard (calls same-origin `/api/v1/*` with zero CORS errors and automatic 3.5 s fallback to `/data/demo_bundle.json`)
  - `/api/v1/*` — Live FastAPI REST API (`health`, `overview`, `topology`, `cycles/{dma_id}`, `inspection-queue`, `prv-advisor`, `prv-advisor/simulate`, `sensitivity`, `telemetry`)
  - `/docs`, `/redoc`, `/openapi.json` — Live Interactive Swagger UI & OpenAPI Schema
- **Zero-Config Database or Supabase PostgreSQL**:
  - With **zero env vars**, Vercel runs automatically against writable ephemeral SQLite at `/tmp/pravah.db` and lazily seeds all 6 tables from bundled `artifacts/*.json` on cold start.
  - To enable persistent cloud storage, add `DATABASE_URL` (e.g., Supabase PostgreSQL connection string — `postgres://` and `postgresql://` URIs are normalized automatically with `pool_pre_ping=True`) in Vercel Project Settings → Environment Variables.

---

## Transparency, Assumptions & Hardware Boundary

- **Synthetic Hydraulic Assumptions**: Built with `wntr` running EPANET 2.2 in Pressure-Driven Demand (PDD) mode (`required_pressure = 12.0 m`, `minimum_pressure = 0.0 m`) with FAVAD emitters ($N_1 \in [1.02, 1.12]$), 3 DMAs (`39` demand junctions, `48` candidate pipes), `12` sparse pressure loggers (`30.8%`), ±15 min manual valve schedule drift, and prior-depletion-driven household tank filling. External organizer tabular CSV or EPANET `.inp` networks plug directly into `simulator/data_adapter.py`.
- **Chronological Integrity**: All baseline fits, Hazen-Williams calibrations, XGBoost trees, confidence normalization scales, and decision thresholds are fitted strictly on Days 1–12 and tuned on Days 13–16; Days 17–21 remain completely unseen during training and tuning.
- **Optional Finale Hardware Boundary**: All Round 2 metrics originate strictly from simulated hydraulic runs. The optional ESP32-DevKitC closed-loop manifold (`2x YF-S201` + pressure transducer) documented in [firmware/README.md](firmware/README.md) is reserved exclusively for offline finale hardware-in-the-loop validation via `POST /api/v1/telemetry`.
