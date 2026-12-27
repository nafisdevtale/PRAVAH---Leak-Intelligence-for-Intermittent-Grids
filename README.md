# PRAVAH — Leak Intelligence for Intermittent Grids

**PRAVAH** separates normal intermittent overhead-tank filling surges from real pipe leaks using sparse pressure sensors, pinpointing suspect street sectors and computing safe pressure reductions for municipal water utilities.

> **INCURSION 2027 · Round 2 · Track 5: Survival City · Problem Statement SC-3 (Leak Detection in Intermittent Water Supply Networks)** · Built by **Team Xspark**

**Live Links:** [Live Dashboard](https://pravah-leak-intelligence-for-interm.vercel.app/) · [Interactive API Docs (Swagger)](https://pravah-leak-intelligence-for-interm.vercel.app/docs) · [API Health Check](https://pravah-leak-intelligence-for-interm.vercel.app/api/v1/health) · [GitHub Repository](https://github.com/nafisdevtale/PRAVAH---Leak-Intelligence-for-Intermittent-Grids)

---

## 1. The Problem & How PRAVAH Solves It

Conventional single-day **Minimum Night Flow (MNF)** checks break down on intermittent water supply (IWS) grids:

- **Tank-fill surges mimic leaks:** When supply valves open for a 4-hour morning window, household overhead/sump tanks draw an initial inflow spike that decays as float valves close. Prior-day tank depletion shifts daily minimum flow, triggering false alarms (`3` false positives / `42.9%` FPR on unseen test days for single-day MNF).
- **Schedule drift breaks fixed clock rules:** Real valve open/close times shift by ±15 minutes day to day, misaligning rigid time-of-day windows.
- **Sparse sensors limit crew dispatch:** Most municipal zones only instrument a fraction of junctions (`12` of `39` demand junctions here), leaving flow-only MNF unable to pinpoint *where* crews should dig.

### Four-Stage Detection & Localization Pipeline

1. **4-Phase Hydraulic FSM (`engine/phase_fsm.py`):** Telemetry-triggered state machine classifies every 5-minute reading into `OFF_EMPTY` → `FILLING_SURGE` → `PRESSURIZED` → `DRAINING`, adapting automatically to valve drift and applying a guard window during initial tank fill.
2. **Multi-Cycle Tank-Fill Decomposition (`engine/detector.py`):** Models expected clean tank-fill decay curves across recent normal cycles to isolate persistent pressure-driven excess inflow from normal household replenishment.
3. **CUSUM + Chronological XGBoost (`engine/detector.py`):** Tracks sustained excess-flow accumulation via CUSUM and scores each cycle with a chronologically trained XGBoost classifier producing calibrated continuous confidence (`80.6%–90.5%` on detected leaks).
4. **Sparse-Sensor Localization & FAVAD PRV Control (`engine/localizer.py`, `engine/bonus_modules.py`):** Matches observed nodal pressure-drop residuals at the 12 sparse loggers against a WNTR-perturbed pressure-sensitivity matrix via cosine similarity to output ranked **Top-1 / Top-2** suspect sectors, integrates daily water loss, and optimizes safe PRV pressure reductions using FAVAD scaling ($Q \propto P^{N_1}$).

---

## 2. Data Source, Generation & Limitations (SC-3 Disclosure)

- **Synthetic Data Disclosure:** All Round 2 telemetry, leak labels, and benchmark evaluations use **clearly labeled synthetic hydraulic simulation data** generated locally via **WNTR (EPANET 2.2, Pressure-Driven Demand / PDD mode)** with deterministic `seed=42`. No real personal data or real municipal SCADA utility logs are used.
- **Network & Telemetry Specification** (verified in `artifacts/benchmark_report.json` & `artifacts/demo_bundle.json`):
  - **Zones:** `3` District Metered Areas — `DMA-1` North Old Town (`520` households, `05:30` start, `32.0 m` PRV, $N_1=1.08$), `DMA-2` Central Market (`610` households, `06:00` start, `34.0 m` PRV, $N_1=1.02$), and `DMA-3` South Residential (`460` households, `06:30` start, `30.0 m` PRV, $N_1=1.12$).
  - **Topology:** `39` demand junctions (`13`/DMA), `48` candidate distribution pipe segments (`16`/DMA across 4 sectors each; `18` graph edges and `4` hydraulic loops per DMA), and `12` sparse pressure loggers (`4`/DMA = **`30.77%`** sensor coverage).
  - **Horizon & Cadence:** `21` simulated days at `5`-minute intervals (`4`-hour nominal supply windows with daily valve drift and household tank depletion variation), with base flow noise (`1%`) and pressure noise (`0.07 m`), plus labeled small/moderate/large leak injections.
  - **External Adapter Ready:** `simulator/data_adapter.py` normalizes either organizer-provided tabular/EPANET datasets or the built-in WNTR generator into one unified schema. An optional ESP32-DevKitC hardware manifold (`firmware/README.md`) is reserved strictly for offline finale HIL testing via `POST /api/v1/telemetry` and is not used in Round 2 benchmarks.

### Strict Chronological Split (Zero Future Data Leakage)

| Split | Days | Timestamp Range (UTC) | Cycles | Leak / Clean |
| :--- | :---: | :--- | :---: | :---: |
| **Train** | Days 1–12 | `2027-01-01T00:00:00` → `2027-01-12T23:55:00` | 36 | 16 / 20 |
| **Validation** | Days 13–16 | `2027-01-13T00:00:00` → `2027-01-16T23:55:00` | 12 | 6 / 6 |
| **Unseen Test** | Days 17–21 | `2027-01-17T00:00:00` → `2027-01-21T23:55:00` | 15 | 8 / 7 |

### Honest Limitations

- Synthetic 3-DMA topology and tank-fill curves are uncalibrated against physical municipal SCADA utility logs.
- Valve cycles follow idealized single morning windows (±15 min drift) rather than unplanned power outages or multi-shift irregular rationing.
- Sensor noise and missing-data resilience curves are evaluated via controlled synthetic perturbations (`2%–15%` Gaussian noise, `5%–30%` random dropouts) rather than field RTU outages.

---

## 3. Verified Benchmark Results (Unseen Test Days 17–21)

Every metric below is computed directly by `benchmarks/train_and_evaluate.py` and persisted in `artifacts/benchmark_report.json`:

| Metric (Unseen Days 17–21) | Standard Single-Day MNF | PRAVAH | Delta |
| :--- | :---: | :---: | :---: |
| **Detection Precision** | `72.7%` (`0.7273`) | **`100.0%`** (`1.0000`) | `+27.3 pts` |
| **Detection Recall** | `100.0%` (`1.0000`) | **`100.0%`** (`1.0000`) | `8/8` leaks caught |
| **F1 Score** | `84.2%` (`0.8421`) | **`100.0%`** (`1.0000`) | `+15.8 pts` |
| **False Positives / Missed Leaks** | `3 FP / 0 FN` (`42.9%` FPR) | **`0 FP / 0 FN`** (`0.0%` FPR) | `0` false alarms |
| **Area Localization (Top-1 / Top-2)** | Zone-level only | **`100.0% / 100.0%`** (`8/8`, `8/8`) | Street-sector level |
| **Pipe Localization (Top-1 / Top-2)** | Zone-level only | **`50.0% / 87.5%`** (`4/8`, `7/8`) | 4 loggers / zone |
| **Water-Loss MAE (Leak Events)** | `20,314.41 L/day` | **`4,320.22 L/day`** | `4.7×` lower error |
| **Water-Loss MAE (All 15 Cycles)** | `16,844.71 L/day` | **`2,304.12 L/day`** | `7.3×` lower error |
| **Water-Loss MAPE (Leak Events)** | `63.10%` | **`12.23%`** | `5.2×` lower error |

### SC-3 Bonus Modules

- **Bonus 1 — Ranked Field Inspection Queue (`/repairs`):** Ranks all `8` detected unseen-test leaks (`4` `CRITICAL`, `4` `HIGH`) by severity score, calibrated confidence (`80.6%–90.5%`), and estimated loss (`345,353 L/day` combined; `10,361 m³/month` 30-day exposure). Top priority: `DMA-2` Day 18 (`DMA-2-A2-East`, `60,847 L/day`, `89.2%` confidence).
- **Bonus 2 — FAVAD PRV Pressure Advisor (`/pressure`):** Computes safe inlet PRV setpoints keeping every critical tail node ≥ `12.0 m` (`14.0 m` projected tail head):
  - `DMA-1`: `32.0 m` → **`24.09 m`** (`30.76%` leak cut, **`12,909.91 L/day`**, `387.30 m³/mo`)
  - `DMA-2`: `34.0 m` → **`24.16 m`** (`34.09%` leak cut, **`18,295.80 L/day`**, `548.87 m³/mo`)
  - `DMA-3`: `30.0 m` → **`22.22 m`** (`32.94%` leak cut, **`12,307.67 L/day`**, `369.23 m³/mo`)
  - **Combined Safe Savings:** **`43,513.38 L/day`** (**`1,305.40 m³/month`**; `32.7%` leak reduction across the 3 zones).
- **Bonus 3 — Sensor Noise & Missing-Data Stress Harness (`/tests`):** Applies rolling-median stabilization, short-gap interpolation, and confidence degradation warnings with **`0` NaNs** across every scenario:

| Stress Scenario | Precision | Recall | Area Top-1 | Area Top-2 | Loss MAPE | NaNs | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Baseline (`0%` extra noise / `0%` dropout) | 100.0% | 100.0% | 100.0% | 100.0% | 12.23% | 0 | `NOMINAL` |
| Gaussian Noise `5%` | 100.0% | 100.0% | 100.0% | 100.0% | 16.86% | 0 | `DEGRADED_WARN` |
| Gaussian Noise `10%` | 100.0% | 100.0% | 87.5% | 100.0% | 19.23% | 0 | `DEGRADED_WARN` |
| Gaussian Noise `15%` | 100.0% | 62.5% | 37.5% | 62.5% | 56.09% | 0 | `HIGH_UNCERTAINTY_ALERT` |
| Random Dropout `15%` | 100.0% | 100.0% | 100.0% | 100.0% | 13.49% | 0 | `DEGRADED_WARN` |
| Random Dropout `30%` | 100.0% | 87.5% | 75.0% | 87.5% | 20.94% | 0 | `HIGH_UNCERTAINTY_ALERT` |
| Combined `10%` Noise + `15%` Dropout | 100.0% | 87.5% | 62.5% | 87.5% | 23.70% | 0 | `DEGRADED_WARN` |

---

## 4. Tech Stack & Architecture

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 4, Framer Motion, Apache ECharts, `@tanstack/react-table`, Radix UI (Dialog, Slider, Collapsible, Tabs, Tooltip), Zustand, `react-router-dom`, custom HiDPI Vector GIS SVG schematic (*Refined Aquatic Bento* design system) |
| **Backend** | FastAPI, SQLAlchemy 2.0, Pydantic v2, `psycopg2-binary` (pure-Python serverless runtime exported via `api/index.py` with zero ML runtime imports) |
| **Database** | SQLAlchemy 2.0 normalized 6-table schema targeting PostgreSQL (optional Supabase `DATABASE_URL` via Transaction Pooler port `6543`) with automatic SQLite fallback (`/tmp/pravah.db` on Vercel, `./pravah.db` locally) and idempotent cold-start seeding |
| **Simulation & ML (Offline)** | WNTR (EPANET 2.2 PDD), NetworkX, NumPy, Pandas, SciPy, scikit-learn, XGBoost |
| **Deployment** | Single-project Vercel full-stack deployment (`frontend/dist` static SPA + `api/index.py` Python ASGI function on same origin; automatic `/data/*.json` snapshot fallback if API is unreachable) |

### Normalized 6-Table SQL Schema (`backend/models.py`)

1. `dma_zones` — District Metered Area configurations, PRV setpoints, FAVAD $N_1$, and FSM summaries
2. `pipe_segments` — Hydraulic & geospatial candidate pipe segments per sector
3. `telemetry_readings` — 5-minute flow/pressure time series with 4-phase FSM tags and live ingestion records
4. `leak_incidents` — Per-cycle MNF vs. PRAVAH verdicts, residuals, and Top-2 localization outputs
5. `inspection_queue` — Bonus 1 ranked field-crew dispatch records
6. `benchmark_runs` — Chronological evaluation metrics, XGBoost feature importances, PRV recommendations, and stress-test matrices

---

## 5. Dashboard Views (Routes)

| Route | View | What Operators & Judges Can Do |
| :--- | :--- | :--- |
| `/` | **Overview** | Review unseen Days 17–21 KPIs vs. MNF, 3 ECharts performance gauges, zone live status matrix, top 3 urgent repairs, and 1-click guided demo jumps. |
| `/map` | **Water Map** | Pan/zoom the HiDPI vector GIS schematic, toggle zone halos/pressure tags, replay supply cycles (`Play`, scrubber, `Normal Day` / `Leak Day`), inspect the animated liquid tank level & Top-2 branches, and click any pipe/logger to open the slide-over asset inspector. |
| `/repairs` | **Repairs** | Search, filter by priority (`Urgent` / `High`) or zone, sort the dispatch queue, export CSV, and jump directly to any alert on the map. |
| `/pressure` | **Pressure** | Adjust per-DMA PRV setpoints (`0.01 m` precision) via interactive sliders and circular arc pressure gauges with live `POST /api/v1/prv-advisor/simulate` FAVAD recalculation and `12.0 m` tail-pressure safety alerts. |
| `/accuracy` | **Accuracy** | Audit the chronological split (`D1–12` / `D13–16` / `D17–21`), compare MNF vs. PRAVAH bar charts and metrics, and expand XGBoost feature importances. |
| `/tests` | **Sensor Tests** | Sweep Gaussian noise (`0%–15%`), random dropouts (`0%–30%`), and combined `10% + 15%` stress while inspecting `0 NaNs` resilience and degradation curves. |

---

## 6. API Endpoints (`backend/main.py`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/v1/health` | Database dialect/mode, seeded row counts across all 6 tables, and model verification status |
| `GET /api/v1/overview` | Headline KPIs, MNF vs. PRAVAH comparison, DMA summaries, feature importances, and unseen test cycles |
| `GET /api/v1/topology` | Network GeoJSON (junctions, sparse sensors, pipes) and localized overlays (`?dma_id=&day_index=`) |
| `GET /api/v1/cycles/{dma_id}` | 5-minute cycle telemetry with 4-phase FSM states, expected baseline, residuals, and CUSUM trace (`?day_index=`) |
| `GET /api/v1/inspection-queue` | Bonus 1 ranked repair dispatch queue |
| `GET /api/v1/prv-advisor` | Bonus 2 optimal FAVAD PRV setpoints and daily/monthly water savings |
| `POST /api/v1/prv-advisor/simulate` | Live FAVAD what-if calculator for any custom PRV setpoint and minimum tail-pressure floor |
| `GET /api/v1/sensitivity` | Bonus 3 full Gaussian noise, dropout, and combined stress-test matrix |
| `POST /api/v1/telemetry` | Unified SCADA / optional ESP32 HIL JSON ingestion endpoint persisting to `telemetry_readings` |
| `WS /ws/live/{dma_id}` | Step-by-step live supply-cycle WebSocket stream (supported on local/ASGI servers) |
| `GET /docs`, `/redoc`, `/openapi.json` | Interactive Swagger UI, ReDoc, and OpenAPI schema |

---

## 7. Repository Structure

```text
PRAVAH---Leak-Intelligence-for-Intermittent-Grids/
├── api/
│   └── index.py                     # Vercel Python ASGI entrypoint exporting FastAPI `app`
├── artifacts/
│   ├── benchmark_report.json        # Full unseen-test benchmark & bonus module results
│   └── demo_bundle.json             # Complete UI & API seed bundle (mirrored to frontend/public/data/)
├── backend/
│   ├── database.py                  # SQLAlchemy 2.0 engine (DATABASE_URL -> /tmp/pravah.db -> ./pravah.db)
│   ├── models.py                    # 6 normalized relational tables
│   ├── seed.py                      # Idempotent artifact-to-SQL seeder
│   └── main.py                      # FastAPI REST + WebSocket application
├── benchmarks/
│   └── train_and_evaluate.py        # End-to-end simulation, chronological train/val/test, and artifact export
├── data/                            # Local cached WNTR simulation outputs (generated/ignored)
├── engine/
│   ├── phase_fsm.py                 # 4-phase hydraulic state machine
│   ├── mnf_baseline.py              # Conventional single-day MNF baseline
│   ├── detector.py                  # Tank-fill decomposition + CUSUM + XGBoost classifier
│   ├── localizer.py                 # Sparse-sensor cosine localizer & volume integrator
│   └── bonus_modules.py             # Ranked queue, FAVAD PRV advisor, noise/dropout harness
├── firmware/
│   └── README.md                    # Optional offline finale ESP32 HIL contract (not used in Round 2 metrics)
├── frontend/                        # React + TypeScript + Vite + Tailwind + Framer Motion + ECharts app
├── simulator/
│   ├── intermittent_network.py      # 3-DMA 21-day WNTR (EPANET 2.2 PDD) intermittent network generator
│   └── data_adapter.py              # Unified adapter for WNTR or external SC-3 tabular/EPANET datasets
├── tests/
│   ├── test_pipeline.py             # Chronological splits, FSM, localization, 30% dropout & bonus tests
│   └── test_api.py                  # 6-table seeding, REST endpoints, PRV simulate, telemetry & WS tests
├── requirements.txt                 # Lean Vercel serverless runtime deps (FastAPI, Pydantic, SQLAlchemy, psycopg2)
├── requirements-ml.txt              # Full local dev, WNTR simulation, XGBoost ML, uvicorn & pytest deps
└── vercel.json                      # Full-stack single-project Vercel build, function & rewrite config
```

---

## 8. Local Setup & Verification

### 1. Clone & Create a Local Virtual Environment

```bash
git clone https://github.com/nafisdevtale/PRAVAH---Leak-Intelligence-for-Intermittent-Grids.git
cd PRAVAH---Leak-Intelligence-for-Intermittent-Grids
python3.12 -m venv .venv
```

### 2. Install Local Python Dependencies (`requirements-ml.txt`)

> Root `requirements.txt` intentionally contains **only** the 4 lightweight runtime packages (`fastapi`, `pydantic`, `sqlalchemy`, `psycopg2-binary`) so Vercel's Python serverless function stays fast and under bundle limits. For local development, benchmarks, and tests, install `requirements-ml.txt` (which includes `-r requirements.txt` plus WNTR, XGBoost, `uvicorn`, and `pytest`):

```bash
".venv/bin/python" -m pip install -r requirements-ml.txt
```

### 3. Start the FastAPI Backend (Auto-Seeds `./pravah.db`)

```bash
".venv/bin/python" -m uvicorn backend.main:app --reload --port 8000
```

- Health check: `http://127.0.0.1:8000/api/v1/health`
- Swagger docs: `http://127.0.0.1:8000/docs`

### 4. Start the React Frontend

```bash
cd frontend && npm install && npm run dev
```

Vite proxies `/api` and `/ws` to `http://127.0.0.1:8000` automatically (`http://localhost:5173`).

### 5. Run Full Automated Tests & Production Frontend Build

```bash
".venv/bin/python" -m pytest -v
npm run build --prefix "frontend"
```

### 6. Optional: Regenerate Synthetic WNTR Dataset & Benchmarks

```bash
".venv/bin/python" -m benchmarks.train_and_evaluate --regenerate
```

This reruns the 21-day WNTR PDD simulation, retrains strictly on Days 1–12, validates on Days 13–16, prints the unseen Days 17–21 MNF vs. PRAVAH table, and refreshes `artifacts/` + `frontend/public/data/`.

---

## 9. Deployment on Vercel

The repository is configured for **zero-friction single-project full-stack Vercel deployment** via `vercel.json`:

- **Build & Static Output:** Runs `cd frontend && npm install && npm run build` and serves `frontend/dist`.
- **Python Serverless API:** Bundles `api/index.py` (`maxDuration: 30`) with `includeFiles: "{backend/**,artifacts/*.json}"` while excluding offline ML/simulation folders (`.venv/**`, `data/**`, `tests/**`, `simulator/**`, `engine/**`, `benchmarks/**`, `firmware/**`, `frontend/**`).
- **Same-Origin Rewrites:** Routes `/api/*`, `/docs`, `/redoc`, and `/openapi.json` to `/api/index.py`, and all SPA routes (`/`, `/map`, `/repairs`, `/pressure`, `/accuracy`, `/tests`) to `/index.html`.
- **Database Environment Variable (Optional):**
  - Leave `DATABASE_URL` unset for zero-config operation — on Vercel (`VERCEL=1`), `backend/database.py` automatically creates and seeds all 6 SQL tables in `/tmp/pravah.db`.
  - To persist telemetry in managed PostgreSQL (e.g., Supabase), add `DATABASE_URL` in Vercel Project Settings using the **Transaction Pooler (port `6543`)** with `?sslmode=require` (e.g., `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require`).
