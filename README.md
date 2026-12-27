# PRAVAH — Leak Intelligence for Intermittent Grids

**INCURSION 2027 — Track 5: Survival City | Problem Statement SC-3: Leak Detection in Intermittent Water Supply Networks**  
**Team Xspark**

## Why Conventional MNF Fails in Intermittent Water Supply (IWS)

In continuous 24×7 piped networks, Minimum Night Flow (MNF) works because legitimate demand drops to a stable floor at 2–4 AM. In intermittent urban supply grids (4-hour morning supply windows), households fill rooftop and sump tanks through float valves:
- Valve opening triggers a high-flow line-pack and tank-filling surge that decays exponentially as float valves shut off.
- Prior-day consumption (e.g., weekends, heat spikes) shifts tank depletion and decay time constants, pushing daily minimum flow upward even on **leak-free** days (Al-Washali et al., 2019).
- Manual valve timetables routinely drift by ±15 minutes, breaking static clock-window baselines.

**PRAVAH** solves this with a physics-informed, schedule-aligned hydraulic pipeline:
1. **4-Phase Hydraulic FSM** (`engine/phase_fsm.py`): detects `OFF_EMPTY -> FILLING_SURGE -> PRESSURIZED -> DRAINING` purely from telemetry onset, enforcing a surge guard window and logging low-pressure drain durations.
2. **Multi-Cycle Tank-Fill Decomposition + CUSUM + Chronological XGBoost** (`engine/detector.py`): separates leak-invariant tank-filling decay amplitude from persistent excess inflow and localized sparse-sensor Hazen-Williams headloss anomalies.
3. **Sparse-Sensor Cosine-Similarity Localizer & FAVAD Water-Loss Integrator** (`engine/localizer.py`): matches observed counterfactual nodal pressure-drop vectors against a precomputed WNTR EPANET 2.2 pressure-sensitivity matrix to rank Top-1 & Top-2 suspect sub-areas/pipes and integrate daily loss (`L/hr`, `L/day`, `% NRW`).
4. **All 3 SC-3 Bonus Deliverables** (`engine/bonus_modules.py`): Ranked Field Inspection List, FAVAD PRV Pressure-Management Advisor (preserving tail-end pressure ≥ 12 m), and Sensor Noise (2%–15%) & Missing-Data Dropout (5%–30%) Sensitivity Harness.

## Repository Structure (Milestone 1)

```text
simulator/
  data_adapter.py          # Unified schema for WNTR generator, organizer tabular CSV, or EPANET .inp
  intermittent_network.py  # 3-DMA, 21-day WNTR (EPANET 2.2 PDD) intermittent network + sensitivity matrix
engine/
  phase_fsm.py             # Telemetry-triggered 4-phase hydraulic state machine
  mnf_baseline.py          # Fair conventional single-day MNF baseline on identical splits
  detector.py              # Tank-fill decay decomposer + CUSUM + chronological XGBoost classifier
  localizer.py             # Sparse-sensor cosine localizer + FAVAD water-loss integrator
  bonus_modules.py         # Ranked Inspection List, FAVAD PRV Advisor, Noise & Dropout Harness
benchmarks/
  train_and_evaluate.py    # One-command simulation, chronological evaluation, and JSON exporter
firmware/
  README.md                # Optional ESP32-DevKitC offline finale HIL manifold contract
tests/
  test_pipeline.py         # Automated pytest suite verifying splits, FSM, localization, and bonuses
artifacts/
  benchmark_report.json    # Real computed SC-3 benchmark report
  demo_bundle.json         # Self-contained GeoJSON + waveforms + predictions for Milestone 2 UI
```

## Setup & Reproduction

Use Python 3.11 or 3.12 with a local `.venv`:

```bash
python3.12 -m venv ".venv"
".venv/bin/python" -m pip install -r "requirements.txt"
```

### Run End-to-End Benchmark (Strict Chronological Split: Train Days 1–12, Val Days 13–16, Unseen Test Days 17–21)

```bash
".venv/bin/python" -m benchmarks.train_and_evaluate
```

To force fresh 21-day WNTR simulation instead of reading `data/simulated/`:

```bash
".venv/bin/python" -m benchmarks.train_and_evaluate --regenerate
```

### Run Automated Test Suite

```bash
".venv/bin/python" -m pytest -v
```
