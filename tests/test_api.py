"""Automated pytest suite for PRAVAH FastAPI backend & 6-table relational database.

Verifies:
  - Automatic 6-table schema creation and seeding on FastAPI startup
  - All REST GET endpoints (`/health`, `/overview`, `/topology`, `/cycles/{dma_id}`,
    `/inspection-queue`, `/prv-advisor`, `/sensitivity`)
  - Live FAVAD what-if simulation (`POST /api/v1/prv-advisor/simulate`) including
    both safe reductions and unsafe (< 12.0 m tail pressure) constraint violation flags
  - Unified SCADA / ESP32 telemetry ingestion (`POST /api/v1/telemetry`) persistence
  - WebSocket step-by-step cycle replay (`WS /ws/live/{dma_id}`)
"""

from __future__ import annotations

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import sessionmaker

import backend.database as db_module
import backend.main as main_module
from backend.database import create_pravah_engine, init_db
from backend.seed import seed_database


@pytest.fixture(scope="module")
def api_client(tmp_path_factory: pytest.TempPathFactory):
    """Run FastAPI against an isolated temporary SQLite DB seeded from real artifacts."""
    tmp_dir = tmp_path_factory.mktemp("pravah_api_db")
    test_db_url = f"sqlite:///{tmp_dir / 'test_pravah.db'}"
    test_engine = create_pravah_engine(test_db_url)
    test_session_local = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    orig_engine = db_module.engine
    orig_session_local = db_module.SessionLocal
    orig_main_engine = main_module.engine
    orig_main_session_local = main_module.SessionLocal

    db_module.engine = test_engine
    db_module.SessionLocal = test_session_local
    main_module.engine = test_engine
    main_module.SessionLocal = test_session_local

    def _override_get_db():
        db = test_session_local()
        try:
            yield db
        finally:
            db.close()

    main_module.app.dependency_overrides[db_module.get_db] = _override_get_db
    init_db(test_engine)
    with test_session_local() as db:
        seed_database(db, force=True)

    try:
        with TestClient(main_module.app) as client:
            yield client
    finally:
        main_module.app.dependency_overrides.clear()
        db_module.engine = orig_engine
        db_module.SessionLocal = orig_session_local
        main_module.engine = orig_main_engine
        main_module.SessionLocal = orig_main_session_local
        test_engine.dispose()


def test_health_and_six_tables_seeded(api_client: TestClient) -> None:
    res = api_client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["db_dialect"] == "sqlite"
    assert body["tables_verified"] is True

    counts = body["table_counts"]
    assert set(counts.keys()) == {
        "dma_zones",
        "pipe_segments",
        "telemetry_readings",
        "leak_incidents",
        "inspection_queue",
        "benchmark_runs",
    }
    assert counts["dma_zones"] == 3
    assert counts["pipe_segments"] == 48
    assert counts["leak_incidents"] == 15
    assert counts["inspection_queue"] == 8
    assert counts["benchmark_runs"] == 1
    assert counts["telemetry_readings"] > 500


def test_overview_and_topology_endpoints(api_client: TestClient) -> None:
    ov_res = api_client.get("/api/v1/overview")
    assert ov_res.status_code == 200
    ov = ov_res.json()
    assert ov["dataset_summary"]["strict_chronological_verified"] is True
    assert ov["headline_kpis"]["pravah_precision"] == pytest.approx(1.0)
    assert ov["headline_kpis"]["pravah_recall"] == pytest.approx(1.0)
    assert ov["headline_kpis"]["area_top1_accuracy"] == pytest.approx(1.0)
    assert len(ov["dma_zones"]) == 3
    assert len(ov["test_cycles"]) == 15

    topo_res = api_client.get("/api/v1/topology", params={"dma_id": "DMA-2", "day_index": 18})
    assert topo_res.status_code == 200
    topo = topo_res.json()
    assert topo["network_geojson"]["type"] == "FeatureCollection"
    assert topo["pipe_count"] == 16
    assert len(topo["overlays"]) == 1
    assert topo["overlays"][0]["pravah_pred_leak"] is True
    assert topo["overlays"][0]["top1_area_id"] == "DMA-2-A2-East"


def test_cycles_queue_prv_and_sensitivity_endpoints(api_client: TestClient) -> None:
    cyc_res = api_client.get("/api/v1/cycles/DMA-1", params={"day_index": 20})
    assert cyc_res.status_code == 200
    cyc = cyc_res.json()
    assert cyc["dma_id"] == "DMA-1"
    assert cyc["selected_day"] == 20
    # Day 20 DMA-1 is a clean weekend surge where MNF falsely triggers and PRAVAH stays clean
    assert cyc["incident"]["has_leak"] is False
    assert cyc["incident"]["mnf_pred_leak"] is True
    assert cyc["incident"]["pravah_pred_leak"] is False
    phases = {pt["phase"] for pt in cyc["series"]}
    assert {"OFF_EMPTY", "FILLING_SURGE", "PRESSURIZED", "DRAINING"}.issubset(phases)

    q_res = api_client.get("/api/v1/inspection-queue")
    assert q_res.status_code == 200
    q = q_res.json()
    assert q["count"] == 8
    confs = [item["leak_confidence"] for item in q["items"]]
    # Verify confidence scores are calibrated and not saturated to a single flat constant
    assert max(confs) - min(confs) >= 0.05

    prv_res = api_client.get("/api/v1/prv-advisor")
    assert prv_res.status_code == 200
    prv = prv_res.json()
    assert len(prv["recommendations"]) == 3
    assert prv["total_water_saved_l_day"] > 30_000

    sens_res = api_client.get("/api/v1/sensitivity")
    assert sens_res.status_code == 200
    sens = sens_res.json()
    assert len(sens["gaussian_noise_sweep"]) == 5
    assert len(sens["missing_data_dropout_sweep"]) == 4


def test_prv_simulate_safe_and_unsafe_constraints(api_client: TestClient) -> None:
    safe_res = api_client.post(
        "/api/v1/prv-advisor/simulate",
        json={"dma_id": "DMA-1", "target_prv_setpoint_m": 24.5, "min_service_pressure_m": 12.0},
    )
    assert safe_res.status_code == 200
    safe = safe_res.json()
    assert safe["constraint_satisfied"] is True
    assert safe["safety_status"] == "SAFE_OPTIMAL"
    assert safe["projected_min_tail_pressure_m"] >= 12.0
    assert safe["favad_leak_reduction_pct"] > 20.0

    unsafe_res = api_client.post(
        "/api/v1/prv-advisor/simulate",
        json={"dma_id": "DMA-1", "target_prv_setpoint_m": 18.0, "min_service_pressure_m": 12.0},
    )
    assert unsafe_res.status_code == 200
    unsafe = unsafe_res.json()
    assert unsafe["constraint_satisfied"] is False
    assert unsafe["safety_status"] == "UNSAFE_TAIL_PRESSURE_VIOLATION"
    assert unsafe["projected_min_tail_pressure_m"] < 12.0
    assert unsafe["warning"] is not None


def test_telemetry_ingestion_persists_and_classifies(api_client: TestClient) -> None:
    before_count = api_client.get("/api/v1/health").json()["table_counts"]["telemetry_readings"]

    payload = {
        "device_id": "esp32-hil-manifold-01",
        "dma_id": "DMA-1",
        "timestamp": "2027-01-22T06:15:00Z",
        "flow_inlet_lps": 16.4,
        "node_pressures_m": {
            "DMA1_INLET": 31.8,
            "DMA1_J04": 24.2,
            "DMA1_J07": 25.1,
            "DMA1_J10": 25.0,
            "DMA1_J13": 21.5,
        },
        "valve_state": "OPEN",
        "source": "esp32_hil",
        "day_index": 22,
    }
    post_res = api_client.post("/api/v1/telemetry", json=payload)
    assert post_res.status_code == 200
    body = post_res.json()
    assert body["status"] == "ingested"
    assert body["detected_phase"] == "PRESSURIZED"
    assert body["dma_id"] == "DMA-1"
    assert body["reading_id"] > 0

    after_count = api_client.get("/api/v1/health").json()["table_counts"]["telemetry_readings"]
    assert after_count == before_count + 1


def test_websocket_live_cycle_replay(api_client: TestClient) -> None:
    with api_client.websocket_connect("/ws/live/DMA-2?day_index=18&interval_ms=25") as ws:
        first_msg = ws.receive_json()
        assert first_msg["dma_id"] == "DMA-2"
        assert first_msg["day_index"] == 18
        assert first_msg["step"] == 1
        assert first_msg["phase"] in ("OFF_EMPTY", "FILLING_SURGE", "PRESSURIZED", "DRAINING")
