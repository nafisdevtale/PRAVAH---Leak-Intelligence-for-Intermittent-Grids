"""Realistic multi-DMA intermittent water supply (IWS) simulator using WNTR (EPANET 2.2 PDD).

Models:
  - 3 District Metered Areas (DMAs) with realistic looped/branched street-grid topologies
    (39 demand junctions, 48 candidate distribution pipes, 12 sparse pressure loggers = 30.8%).
  - 21 days of scheduled intermittent supply (~4-hour morning windows with realistic ±15 min
    day-to-day schedule drift).
  - Household rooftop/sump tank-filling dynamics (Al-Washali et al., 2019): sharp initial
    filling surge when valves open that decays exponentially as float valves shut off, with
    day-to-day shifts driven by prior tank depletion (weekday/weekend & weather variation).
  - Pressure-Driven Demand (PDD) + FAVAD pressure-dependent pipe leaks (Q_leak = K * P^N1)
    solved via EPANET 2.2 at 5-minute resolution.
  - Precomputed WNTR hydraulic pressure-sensitivity matrices (nodal pressure-drop vector at
    sparse loggers for unit leak perturbations on every candidate pipe).
"""

from __future__ import annotations

from dataclasses import dataclass
import math
import os
from pathlib import Path
import tempfile
from typing import Any

# Ensure Matplotlib cache lives in writable temp dir before importing wntr
os.environ.setdefault("MPLCONFIGDIR", "/tmp/pravah_mpl_cache")

import networkx as nx
import numpy as np
import pandas as pd
import wntr

from simulator.data_adapter import (
    DMAZoneConfig,
    IntermittentNetworkDataset,
    NodeInfo,
    PipeSegmentInfo,
    SensitivityMatrix,
)

# Geographic anchor for clean GeoJSON/map export (urban grid in meters -> lat/lon)
ORIGIN_LAT = 18.5204
ORIGIN_LON = 73.8567
METERS_PER_DEG_LAT = 111_132.0
METERS_PER_DEG_LON = 111_320.0 * math.cos(math.radians(ORIGIN_LAT))

STEP_MINUTES = 5
STEP_SECONDS = STEP_MINUTES * 60
STEPS_PER_DAY = 24 * 60 // STEP_MINUTES  # 288 steps/day


def _xy_to_latlon(x_m: float, y_m: float) -> tuple[float, float]:
    """Convert local metric grid coordinates (m) to WGS84 (lat, lon)."""
    lat = ORIGIN_LAT + (y_m / METERS_PER_DEG_LAT)
    lon = ORIGIN_LON + (x_m / METERS_PER_DEG_LON)
    return (round(lat, 6), round(lon, 6))


@dataclass(frozen=True)
class _DMASpec:
    dma_id: str
    name: str
    offset_xy: tuple[float, float]
    nominal_start_min: int  # minutes after midnight
    nominal_duration_min: int
    prv_setpoint_m: float
    favad_n1: float
    num_households: int
    base_tank_peak_lps: float
    base_tau_min: float
    base_direct_lps: float
    material_mix: tuple[str, str]  # (trunk_material, lateral_material)
    roughness_offset: float


DMA_SPECS: list[_DMASpec] = [
    _DMASpec(
        dma_id="DMA-1",
        name="North Old Town",
        offset_xy=(0.0, 950.0),
        nominal_start_min=5 * 60 + 30,  # 05:30 - 09:30
        nominal_duration_min=240,
        prv_setpoint_m=32.0,
        favad_n1=1.08,
        num_households=520,
        base_tank_peak_lps=19.5,
        base_tau_min=112.0,
        base_direct_lps=4.6,
        material_mix=("CI", "PVC"),
        roughness_offset=-5.0,
    ),
    _DMASpec(
        dma_id="DMA-2",
        name="Central Market",
        offset_xy=(1250.0, 350.0),
        nominal_start_min=6 * 60 + 0,  # 06:00 - 10:00
        nominal_duration_min=240,
        prv_setpoint_m=34.0,
        favad_n1=1.02,
        num_households=610,
        base_tank_peak_lps=22.0,
        base_tau_min=118.0,
        base_direct_lps=5.4,
        material_mix=("DI", "PVC"),
        roughness_offset=0.0,
    ),
    _DMASpec(
        dma_id="DMA-3",
        name="South Residential",
        offset_xy=(250.0, -350.0),
        nominal_start_min=6 * 60 + 30,  # 06:30 - 10:30
        nominal_duration_min=240,
        prv_setpoint_m=30.0,
        favad_n1=1.12,
        num_households=460,
        base_tank_peak_lps=17.5,
        base_tau_min=108.0,
        base_direct_lps=4.1,
        material_mix=("HDPE", "PVC"),
        roughness_offset=5.0,
    ),
]


# Relative 13-junction street-grid layout per DMA (x_m, y_m, elevation_m, demand_weight)
# Junctions J04, J07, J10, J13 (4/13 = 30.8%) carry sparse pressure loggers; J13 is critical tail.
_JUNCTION_TEMPLATE: list[tuple[str, float, float, float, float]] = [
    ("J01", 120.0, 300.0, 10.0, 0.06),  # Manifold immediately downstream of PRV
    # Area A1: North Sector (Sensor at J04)
    ("J02", 260.0, 480.0, 10.6, 0.08),
    ("J03", 460.0, 560.0, 11.4, 0.08),
    ("J04", 660.0, 510.0, 12.1, 0.09),  # Sensor S1 (North)
    # Area A2: East Sector (Sensor at J07)
    ("J05", 340.0, 310.0, 10.5, 0.08),
    ("J06", 560.0, 330.0, 11.3, 0.09),
    ("J07", 790.0, 310.0, 12.4, 0.09),  # Sensor S2 (East)
    # Area A3: West/South-West Sector (Sensor at J10)
    ("J08", 240.0, 120.0, 10.8, 0.08),
    ("J09", 430.0, 70.0, 11.6, 0.08),
    ("J10", 630.0, 50.0, 12.5, 0.08),   # Sensor S3 (West)
    # Area A4: South-East Tail Sector (Sensor & Critical Tail at J13)
    ("J11", 620.0, 210.0, 12.2, 0.06),
    ("J12", 790.0, 160.0, 13.4, 0.07),
    ("J13", 950.0, 120.0, 14.8, 0.06),  # Sensor S4 (Critical Tail)
]

_SENSOR_SUFFIXES = ("J04", "J07", "J10", "J13")
_CRITICAL_TAIL_SUFFIX = "J13"

# 16 candidate distribution pipes per DMA across 4 distinct hydraulic sub-areas
# (suffix, area_suffix, start_j, end_j, length_m, diameter_m, base_roughness, is_trunk)
_PIPE_TEMPLATE: list[tuple[str, str, str, str, float, float, float, bool]] = [
    # Area A1: North Sector
    ("P01", "A1-North", "J01", "J02", 260.0, 0.125, 105.0, True),
    ("P02", "A1-North", "J02", "J03", 250.0, 0.100, 105.0, False),
    ("P03", "A1-North", "J03", "J04", 240.0, 0.090, 100.0, False),
    ("P04", "A1-North", "J02", "J04", 420.0, 0.085, 100.0, False),
    # Area A2: East Sector
    ("P05", "A2-East", "J01", "J05", 260.0, 0.135, 110.0, True),
    ("P06", "A2-East", "J05", "J06", 250.0, 0.110, 105.0, False),
    ("P07", "A2-East", "J06", "J07", 260.0, 0.095, 100.0, False),
    ("P08", "A2-East", "J05", "J07", 450.0, 0.085, 100.0, False),
    # Area A3: West Sector
    ("P09", "A3-West", "J01", "J08", 250.0, 0.125, 105.0, True),
    ("P10", "A3-West", "J08", "J09", 240.0, 0.100, 105.0, False),
    ("P11", "A3-West", "J09", "J10", 240.0, 0.090, 100.0, False),
    ("P12", "A3-West", "J08", "J10", 410.0, 0.085, 100.0, False),
    # Area A4: South-East Tail Sector
    ("P13", "A4-SouthTail", "J06", "J11", 210.0, 0.100, 105.0, False),
    ("P14", "A4-SouthTail", "J11", "J12", 220.0, 0.095, 100.0, False),
    ("P15", "A4-SouthTail", "J12", "J13", 210.0, 0.085, 98.0, False),
    ("P16", "A4-SouthTail", "J09", "J12", 390.0, 0.080, 98.0, False),
]


@dataclass(frozen=True)
class _LeakScenarioSpec:
    day_index: int
    dma_id: str
    pipe_suffix: str
    severity: str  # "small", "moderate", "large"
    target_leak_lps: float


# Carefully balanced leak schedule across strict chronological splits:
#   - Train (Days 1-12): 36 DMA-cycles -> 16 leak cycles, 20 clean cycles
#   - Val   (Days 13-16): 12 DMA-cycles -> 6 leak cycles, 6 clean cycles
#   - Test  (Days 17-21): 15 DMA-cycles -> 8 leak cycles, 7 clean cycles
# Every split includes BOTH clean (low + high depletion) cycles and diverse leaks
# across all 3 DMAs, all 4 sub-areas, and multiple severities (1.6 - 4.3 L/s).
_LEAK_SCHEDULE_21D: list[_LeakScenarioSpec] = [
    # --- TRAIN SPLIT (Days 1-12) ---
    _LeakScenarioSpec(2, "DMA-1", "P03", "moderate", 2.8),
    _LeakScenarioSpec(3, "DMA-1", "P03", "large", 3.6),      # growing multi-day leak
    _LeakScenarioSpec(3, "DMA-2", "P07", "small", 1.9),
    _LeakScenarioSpec(4, "DMA-3", "P11", "moderate", 2.5),
    _LeakScenarioSpec(5, "DMA-2", "P14", "large", 4.1),
    _LeakScenarioSpec(6, "DMA-1", "P06", "small", 1.8),
    _LeakScenarioSpec(6, "DMA-3", "P15", "moderate", 2.7),
    _LeakScenarioSpec(7, "DMA-3", "P15", "large", 3.5),      # multi-day persistent
    _LeakScenarioSpec(8, "DMA-1", "P10", "moderate", 2.6),
    _LeakScenarioSpec(8, "DMA-2", "P02", "moderate", 2.9),
    _LeakScenarioSpec(9, "DMA-2", "P11", "large", 3.9),
    _LeakScenarioSpec(9, "DMA-3", "P03", "small", 1.7),
    _LeakScenarioSpec(10, "DMA-1", "P14", "large", 3.8),
    _LeakScenarioSpec(11, "DMA-2", "P08", "moderate", 2.7),
    _LeakScenarioSpec(11, "DMA-3", "P07", "moderate", 2.4),
    _LeakScenarioSpec(12, "DMA-1", "P04", "small", 1.9),
    # --- VALIDATION SPLIT (Days 13-16) ---
    _LeakScenarioSpec(13, "DMA-1", "P07", "moderate", 2.8),
    _LeakScenarioSpec(13, "DMA-3", "P10", "small", 1.8),
    _LeakScenarioSpec(14, "DMA-2", "P03", "large", 3.8),
    _LeakScenarioSpec(15, "DMA-1", "P15", "moderate", 2.9),
    _LeakScenarioSpec(15, "DMA-2", "P15", "moderate", 3.0),
    _LeakScenarioSpec(16, "DMA-3", "P06", "large", 3.6),
    # --- UNSEEN TEST SPLIT (Days 17-21) ---
    _LeakScenarioSpec(17, "DMA-1", "P02", "moderate", 2.7),  # A1-North
    _LeakScenarioSpec(17, "DMA-3", "P14", "small", 1.8),     # A4-SouthTail
    _LeakScenarioSpec(18, "DMA-2", "P06", "large", 4.0),     # A2-East
    _LeakScenarioSpec(18, "DMA-3", "P14", "moderate", 2.6),  # persistent growing A4-SouthTail
    _LeakScenarioSpec(19, "DMA-1", "P11", "large", 3.7),     # A3-West
    _LeakScenarioSpec(20, "DMA-2", "P10", "moderate", 3.0),  # A3-West
    _LeakScenarioSpec(20, "DMA-3", "P04", "moderate", 2.5),  # A1-North
    _LeakScenarioSpec(21, "DMA-1", "P13", "small", 2.0),     # A4-SouthTail
]


def _split_for_day(day_index: int) -> str:
    if day_index <= 12:
        return "train"
    if day_index <= 16:
        return "val"
    return "test"


def _build_dma_wntr_model(
    spec: _DMASpec,
    leak_pipe_id: str | None = None,
    leak_emitter_coeff: float = 0.0,
    duration_sec: int = 24 * 3600,
    step_sec: int = STEP_SECONDS,
) -> tuple[wntr.network.WaterNetworkModel, str | None]:
    """Construct a single-DMA WNTR EPANET 2.2 PDD hydraulic model.

    If `leak_pipe_id` is specified, splits that pipe at its midpoint and places a
    dedicated zero-demand midpoint node (`MID_<pipe_id>`) equipped with an EPANET
    FAVAD pressure-driven emitter so EPANET computes exact leak outflow directly.
    """
    prefix = spec.dma_id.replace("-", "")
    ox, oy = spec.offset_xy
    wn = wntr.network.WaterNetworkModel()

    # Configure EPANET 2.2 Pressure-Driven Demand (PDD) + FAVAD emitter exponent
    wn.options.hydraulic.demand_model = "PDD"
    wn.options.hydraulic.required_pressure = 12.0
    wn.options.hydraulic.minimum_pressure = 0.0
    wn.options.hydraulic.pressure_exponent = 0.5
    wn.options.hydraulic.emitter_exponent = spec.favad_n1
    wn.options.hydraulic.headloss = "H-W"
    wn.options.hydraulic.accuracy = 1e-4
    wn.options.hydraulic.trials = 80
    wn.options.time.duration = duration_sec
    wn.options.time.hydraulic_timestep = step_sec
    wn.options.time.pattern_timestep = step_sec
    wn.options.time.report_timestep = step_sec

    res_id = f"{prefix}_RES"
    inlet_id = f"{prefix}_INLET"
    inlet_pipe_id = f"{prefix}_INLET_PIPE"

    # Base reservoir head = 10.0 m (datum elevation of J01) modulated by a head pattern
    # so head = 10.0 + H_supply(t) gives exact gauge pressure at the DMA inlet!
    wn.add_reservoir(res_id, base_head=1.0, coordinates=(ox - 40.0, oy + 300.0))
    wn.add_junction(
        inlet_id,
        base_demand=0.0,
        elevation=10.0,
        coordinates=(ox + 40.0, oy + 300.0),
    )
    # Short, large-diameter metered inlet header (minimal headloss so inlet pressure tracks PRV)
    wn.add_pipe(
        inlet_pipe_id,
        res_id,
        inlet_id,
        length=25.0,
        diameter=0.25,
        roughness=130.0,
    )

    for j_suffix, rx, ry, elev, _weight in _JUNCTION_TEMPLATE:
        jid = f"{prefix}_{j_suffix}"
        wn.add_junction(
            jid,
            base_demand=0.0,
            elevation=elev,
            coordinates=(ox + rx, oy + ry),
        )

    # Connect inlet meter node to J01 manifold via trunk pipe
    wn.add_pipe(
        f"{prefix}_P00_FEED",
        inlet_id,
        f"{prefix}_J01",
        length=80.0,
        diameter=0.20,
        roughness=120.0 + spec.roughness_offset,
    )

    leak_node_id: str | None = None
    for p_suffix, _area_suf, s_j, e_j, length_m, diam_m, base_rough, _is_trunk in _PIPE_TEMPLATE:
        pid = f"{prefix}_{p_suffix}"
        start_node = f"{prefix}_{s_j}"
        end_node = f"{prefix}_{e_j}"
        rough = base_rough + spec.roughness_offset
        if leak_pipe_id == pid and leak_emitter_coeff > 0.0:
            leak_node_id = f"MID_{pid}"
            s_coord = wn.get_node(start_node).coordinates
            e_coord = wn.get_node(end_node).coordinates
            s_elev = wn.get_node(start_node).elevation
            e_elev = wn.get_node(end_node).elevation
            wn.add_junction(
                leak_node_id,
                base_demand=0.0,
                elevation=0.5 * (s_elev + e_elev),
                coordinates=(
                    0.5 * (s_coord[0] + e_coord[0]),
                    0.5 * (s_coord[1] + e_coord[1]),
                ),
            )
            wn.get_node(leak_node_id).emitter_coefficient = float(leak_emitter_coeff)
            wn.add_pipe(
                f"{pid}_A",
                start_node,
                leak_node_id,
                length=0.5 * length_m,
                diameter=diam_m,
                roughness=rough,
            )
            wn.add_pipe(
                f"{pid}_B",
                leak_node_id,
                end_node,
                length=0.5 * length_m,
                diameter=diam_m,
                roughness=rough,
            )
        else:
            wn.add_pipe(
                pid,
                start_node,
                end_node,
                length=length_m,
                diameter=diam_m,
                roughness=rough,
            )

    return wn, leak_node_id


def _calibrate_emitter_coeff(
    spec: _DMASpec,
    pipe_id: str,
    target_leak_lps: float,
    nominal_demand_lps: float = 12.0,
) -> float:
    """Calibrate EPANET FAVAD emitter coefficient so pressurized leak flow matches target."""
    # Two-step secant/ratio calibration directly in EPANET 2.2 PDD
    prefix = spec.dma_id.replace("-", "")
    est_pressure = max(spec.prv_setpoint_m - 6.0, 14.0)
    # Initial guess in SI units (m^3/s / m^N1)
    coeff = (target_leak_lps / 1000.0) / (est_pressure ** spec.favad_n1)

    with tempfile.TemporaryDirectory(prefix="pravah_cal_") as tmpdir:
        for _ in range(2):
            wn, leak_node_id = _build_dma_wntr_model(
                spec,
                leak_pipe_id=pipe_id,
                leak_emitter_coeff=coeff,
                duration_sec=STEP_SECONDS,
                step_sec=STEP_SECONDS,
            )
            wn.get_node(f"{prefix}_RES").base_head = 10.0 + spec.prv_setpoint_m
            for j_suffix, _rx, _ry, _elev, weight in _JUNCTION_TEMPLATE:
                wn.get_node(f"{prefix}_{j_suffix}").demand_timeseries_list[0].base_value = (
                    nominal_demand_lps * weight / 1000.0
                )
            sim = wntr.sim.EpanetSimulator(wn)
            res = sim.run_sim(file_prefix=os.path.join(tmpdir, "cal"), version=2.2)
            actual_lps = float(res.node["demand"][leak_node_id].iloc[0] * 1000.0)
            if actual_lps > 1e-6:
                coeff *= target_leak_lps / actual_lps
    return float(coeff)


def _compute_dma_sensitivity_matrix(
    spec: _DMASpec,
    unit_leak_lps: float = 2.5,
) -> SensitivityMatrix:
    """Compute nodal pressure-drop sensitivity matrix directly via WNTR perturbation runs.

    For each candidate pipe segment p in the DMA, runs EPANET 2.2 PDD under typical
    mid-cycle pressurized demand with and without a calibrated leak on pipe p, and
    records the exact positive pressure drop Delta_P_s = P_base(s) - P_leak(s) at
    every sparse pressure logger s.
    """
    prefix = spec.dma_id.replace("-", "")
    sensor_ids = [f"{prefix}_{s}" for s in _SENSOR_SUFFIXES]
    candidate_pipe_ids = [f"{prefix}_{p[0]}" for p in _PIPE_TEMPLATE]
    pipe_to_area = {
        f"{prefix}_{p[0]}": f"{spec.dma_id}-{p[1]}" for p in _PIPE_TEMPLATE
    }
    ref_demand_lps = spec.base_direct_lps + 0.40 * spec.base_tank_peak_lps

    with tempfile.TemporaryDirectory(prefix="pravah_sens_") as tmpdir:
        # Baseline pressurized steady-state run (zero leak)
        wn_base, _ = _build_dma_wntr_model(
            spec,
            leak_pipe_id=None,
            leak_emitter_coeff=0.0,
            duration_sec=STEP_SECONDS,
            step_sec=STEP_SECONDS,
        )
        wn_base.get_node(f"{prefix}_RES").base_head = 10.0 + spec.prv_setpoint_m
        for j_suffix, _rx, _ry, _elev, weight in _JUNCTION_TEMPLATE:
            wn_base.get_node(f"{prefix}_{j_suffix}").demand_timeseries_list[0].base_value = (
                ref_demand_lps * weight / 1000.0
            )
        res_base = wntr.sim.EpanetSimulator(wn_base).run_sim(
            file_prefix=os.path.join(tmpdir, "base"), version=2.2
        )
        base_pressures = np.array(
            [float(res_base.node["pressure"][sid].iloc[0]) for sid in sensor_ids],
            dtype=float,
        )

        # Perturbation run for every candidate pipe segment
        num_pipes = len(candidate_pipe_ids)
        num_sensors = len(sensor_ids)
        sens_matrix = np.zeros((num_pipes, num_sensors), dtype=float)
        unit_flows = np.zeros(num_pipes, dtype=float)

        for idx, pid in enumerate(candidate_pipe_ids):
            # Consistent emitter coefficient scaled to produce ~unit_leak_lps
            est_p = max(spec.prv_setpoint_m - 6.0, 14.0)
            emitter = (unit_leak_lps / 1000.0) / (est_p ** spec.favad_n1)
            wn_p, leak_node_id = _build_dma_wntr_model(
                spec,
                leak_pipe_id=pid,
                leak_emitter_coeff=emitter,
                duration_sec=STEP_SECONDS,
                step_sec=STEP_SECONDS,
            )
            wn_p.get_node(f"{prefix}_RES").base_head = 10.0 + spec.prv_setpoint_m
            for j_suffix, _rx, _ry, _elev, weight in _JUNCTION_TEMPLATE:
                wn_p.get_node(f"{prefix}_{j_suffix}").demand_timeseries_list[0].base_value = (
                    ref_demand_lps * weight / 1000.0
                )
            res_p = wntr.sim.EpanetSimulator(wn_p).run_sim(
                file_prefix=os.path.join(tmpdir, f"pert_{idx}"), version=2.2
            )
            pert_pressures = np.array(
                [float(res_p.node["pressure"][sid].iloc[0]) for sid in sensor_ids],
                dtype=float,
            )
            # Positive entry means pressure dropped due to leak on pipe p
            sens_matrix[idx, :] = np.maximum(base_pressures - pert_pressures, 0.0)
            unit_flows[idx] = float(res_p.node["demand"][leak_node_id].iloc[0] * 1000.0)

    return SensitivityMatrix(
        dma_id=spec.dma_id,
        sensor_node_ids=sensor_ids,
        candidate_pipe_ids=candidate_pipe_ids,
        pipe_to_area=pipe_to_area,
        matrix=sens_matrix,
        unit_leak_flow_lps=unit_flows,
        reference_pressures_m=base_pressures,
    )


def _generate_day_profiles(
    spec: _DMASpec,
    day_index: int,
    open_step: int,
    close_step: int,
    depletion_factor: float,
    rng: np.random.Generator,
) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Build 24-hour (288-step) supply head pattern and nodal tank-filling demands.

    Implements Al-Washali et al. (2019) intermittent tank-filling physics:
      - `OFF_EMPTY` before `open_step` and after `close_step + 4`: zero head & zero demand.
      - `FILLING_SURGE` (`open_step` to `open_step + 4`, i.e., 20 min): valve ramp-up
        from 0% to 100% PRV setpoint with a pronounced empty-pipe/empty-tank surge.
      - `PRESSURIZED` (`open_step + 4` to `close_step`): steady PRV-regulated head
        (±0.35 m supply ripple) while aggregate household tank filling decays
        exponentially as float valves shut off, parameterized by prior-day
        `depletion_factor` D (affecting both peak amplitude and decay time tau).
      - `DRAINING` (`close_step` to `close_step + 4`, i.e., 20 min): gradual valve
        closure and depressurization back to empty.
    """
    head_pattern = np.full(STEPS_PER_DAY, 10.0, dtype=float)  # 0 m gauge pressure at elev 10 m
    total_demand_lps = np.zeros(STEPS_PER_DAY, dtype=float)

    # Pressurization ramp (4 steps = 20 min)
    ramp_up = np.array([0.36, 0.72, 0.93, 1.00], dtype=float)
    # Depressurization / drain tail (4 steps = 20 min)
    ramp_down = np.array([0.62, 0.34, 0.14, 0.03], dtype=float)

    # Prior depletion stretches both peak tank inflow AND decay constant tau
    tau_day = spec.base_tau_min * (0.76 + 0.34 * depletion_factor)
    peak_tank_lps = spec.base_tank_peak_lps * depletion_factor
    direct_base_lps = spec.base_direct_lps * (0.90 + 0.12 * depletion_factor)

    # Mild smooth supply pressure ripple during pressurized window
    ripple_phase = rng.uniform(0.0, 2.0 * math.pi)

    for step in range(STEPS_PER_DAY):
        if step < open_step:
            head_pattern[step] = 10.0
            total_demand_lps[step] = 0.0
        elif step < open_step + len(ramp_up):
            k = step - open_step
            dt_min = k * STEP_MINUTES
            head_pattern[step] = 10.0 + spec.prv_setpoint_m * ramp_up[k]
            # Line-pack + open float-valve filling surge
            surge_boost = 1.42 * math.exp(-k / 1.4)
            tank_flow = peak_tank_lps * math.exp(-dt_min / tau_day)
            total_demand_lps[step] = (tank_flow * (1.0 + 0.35 * surge_boost)) + (
                direct_base_lps * ramp_up[k]
            )
        elif step < close_step:
            dt_min = (step - open_step) * STEP_MINUTES
            ripple = 0.35 * math.sin(2.0 * math.pi * dt_min / 150.0 + ripple_phase)
            head_pattern[step] = 10.0 + spec.prv_setpoint_m + ripple
            # Exponential float-valve decay + mild morning direct-use bell curve
            tank_flow = peak_tank_lps * math.exp(-dt_min / tau_day)
            direct_diurnal = direct_base_lps * (
                0.85 + 0.25 * math.exp(-0.5 * ((dt_min - 95.0) / 55.0) ** 2)
            )
            stochastic = float(rng.normal(0.0, 0.22))
            total_demand_lps[step] = max(1.0, tank_flow + direct_diurnal + stochastic)
        elif step < close_step + len(ramp_down):
            k = step - close_step
            head_pattern[step] = 10.0 + spec.prv_setpoint_m * ramp_down[k]
            # Residual gravity drain / declining flow as head collapses
            last_press_flow = total_demand_lps[max(0, close_step - 1)]
            total_demand_lps[step] = max(0.0, last_press_flow * ramp_down[k] * 0.75)
        else:
            head_pattern[step] = 10.0
            total_demand_lps[step] = 0.0

    # Distribute total legitimate demand across all 13 junctions with realistic
    # day-to-day spatial jitter (±6% per junction, re-normalized to conserve total)
    prefix = spec.dma_id.replace("-", "")
    raw_weights = np.array([row[4] for row in _JUNCTION_TEMPLATE], dtype=float)
    jitter = rng.normal(1.0, 0.055, size=len(_JUNCTION_TEMPLATE))
    day_weights = np.clip(raw_weights * jitter, 0.02, None)
    day_weights /= day_weights.sum()

    nodal_demands_m3s: dict[str, np.ndarray] = {}
    for idx, (j_suffix, _rx, _ry, _elev, _w) in enumerate(_JUNCTION_TEMPLATE):
        jid = f"{prefix}_{j_suffix}"
        # Small per-node timestep fluctuation (±2%)
        node_noise = rng.normal(1.0, 0.018, size=STEPS_PER_DAY)
        nodal_demands_m3s[jid] = np.maximum(
            0.0, (total_demand_lps * day_weights[idx] * node_noise) / 1000.0
        )

    return head_pattern, nodal_demands_m3s


def generate_intermittent_dataset(
    num_days: int = 21,
    seed: int = 42,
    start_date: str = "2027-01-01",
    base_flow_noise_pct: float = 0.010,
    base_pressure_noise_m: float = 0.07,
) -> IntermittentNetworkDataset:
    """Run full multi-DMA intermittent water supply simulation via WNTR EPANET 2.2 PDD."""
    if num_days < 21:
        raise ValueError("PRAVAH requires at least 21 days for 12/4/5 chronological splits.")

    rng = np.random.default_rng(seed)
    base_ts = pd.Timestamp(start_date)
    timestamps = pd.date_range(
        start=base_ts,
        periods=num_days * STEPS_PER_DAY,
        freq=f"{STEP_MINUTES}min",
    )

    # Index scheduled leaks by (day_index, dma_id)
    leak_lookup: dict[tuple[int, str], _LeakScenarioSpec] = {
        (ev.day_index, ev.dma_id): ev for ev in _LEAK_SCHEDULE_21D
    }

    dma_zones: dict[str, DMAZoneConfig] = {}
    pipe_segments: dict[str, PipeSegmentInfo] = {}
    node_metadata: dict[str, NodeInfo] = {}
    sensitivity_matrices: dict[str, SensitivityMatrix] = {}
    nx_graphs_summary: dict[str, dict[str, Any]] = {}

    # 1. Build topology metadata & precompute WNTR sensitivity matrices per DMA
    for spec in DMA_SPECS:
        prefix = spec.dma_id.replace("-", "")
        ox, oy = spec.offset_xy
        inlet_id = f"{prefix}_INLET"
        res_id = f"{prefix}_RES"
        inlet_pipe_id = f"{prefix}_INLET_PIPE"
        sensor_ids = [f"{prefix}_{s}" for s in _SENSOR_SUFFIXES]
        tail_id = f"{prefix}_{_CRITICAL_TAIL_SUFFIX}"
        node_ids = [f"{prefix}_{row[0]}" for row in _JUNCTION_TEMPLATE]
        pipe_ids = [f"{prefix}_{row[0]}" for row in _PIPE_TEMPLATE]

        area_to_pipes: dict[str, list[str]] = {}
        for p_suffix, area_suf, s_j, e_j, length_m, diam_m, base_rough, is_trunk in _PIPE_TEMPLATE:
            pid = f"{prefix}_{p_suffix}"
            area_id = f"{spec.dma_id}-{area_suf}"
            area_to_pipes.setdefault(area_id, []).append(pid)

            s_row = next(r for r in _JUNCTION_TEMPLATE if r[0] == s_j)
            e_row = next(r for r in _JUNCTION_TEMPLATE if r[0] == e_j)
            s_xy = (ox + s_row[1], oy + s_row[2])
            e_xy = (ox + e_row[1], oy + e_row[2])
            m_xy = (0.5 * (s_xy[0] + e_xy[0]), 0.5 * (s_xy[1] + e_xy[1]))
            material = spec.material_mix[0] if is_trunk else spec.material_mix[1]

            pipe_segments[pid] = PipeSegmentInfo(
                pipe_id=pid,
                dma_id=spec.dma_id,
                area_id=area_id,
                start_node=f"{prefix}_{s_j}",
                end_node=f"{prefix}_{e_j}",
                length_m=length_m,
                diameter_m=diam_m,
                roughness=base_rough + spec.roughness_offset,
                material=material,
                favad_n1=spec.favad_n1,
                start_xy=s_xy,
                end_xy=e_xy,
                midpoint_xy=m_xy,
                start_latlon=_xy_to_latlon(*s_xy),
                end_latlon=_xy_to_latlon(*e_xy),
                midpoint_latlon=_xy_to_latlon(*m_xy),
            )

        # Register reservoir, inlet node, and 13 demand junctions
        res_xy = (ox - 40.0, oy + 300.0)
        node_metadata[res_id] = NodeInfo(
            node_id=res_id,
            dma_id=spec.dma_id,
            node_type="reservoir",
            elevation_m=10.0,
            xy=res_xy,
            latlon=_xy_to_latlon(*res_xy),
            is_pressure_sensor=False,
            is_inlet=False,
            is_critical_tail=False,
            base_demand_lps=0.0,
        )
        inlet_xy = (ox + 40.0, oy + 300.0)
        node_metadata[inlet_id] = NodeInfo(
            node_id=inlet_id,
            dma_id=spec.dma_id,
            node_type="inlet",
            elevation_m=10.0,
            xy=inlet_xy,
            latlon=_xy_to_latlon(*inlet_xy),
            is_pressure_sensor=True,
            is_inlet=True,
            is_critical_tail=False,
            base_demand_lps=0.0,
        )

        ref_demand = spec.base_direct_lps + 0.40 * spec.base_tank_peak_lps
        for j_suffix, rx, ry, elev, weight in _JUNCTION_TEMPLATE:
            jid = f"{prefix}_{j_suffix}"
            xy = (ox + rx, oy + ry)
            node_metadata[jid] = NodeInfo(
                node_id=jid,
                dma_id=spec.dma_id,
                node_type="junction",
                elevation_m=elev,
                xy=xy,
                latlon=_xy_to_latlon(*xy),
                is_pressure_sensor=(jid in sensor_ids),
                is_inlet=False,
                is_critical_tail=(jid == tail_id),
                base_demand_lps=round(ref_demand * weight, 4),
            )

        dma_zones[spec.dma_id] = DMAZoneConfig(
            dma_id=spec.dma_id,
            name=spec.name,
            inlet_pipe_id=inlet_pipe_id,
            prv_id=f"{prefix}_PRV",
            inlet_node_id=inlet_id,
            reservoir_id=res_id,
            node_ids=node_ids,
            pipe_ids=pipe_ids,
            sensor_node_ids=sensor_ids,
            critical_tail_node_id=tail_id,
            area_to_pipes=area_to_pipes,
            nominal_start_min=spec.nominal_start_min,
            nominal_duration_min=spec.nominal_duration_min,
            prv_setpoint_m=spec.prv_setpoint_m,
            min_service_pressure_m=12.0,
            favad_n1=spec.favad_n1,
            num_households=spec.num_households,
        )

        # Verify graph connectivity & loop structure with NetworkX
        wn_check, _ = _build_dma_wntr_model(spec)
        g_undir = nx.Graph(wn_check.to_graph().to_undirected())
        if not nx.is_connected(g_undir):
            raise RuntimeError(f"DMA graph {spec.dma_id} is disconnected!")
        nx_graphs_summary[spec.dma_id] = {
            "num_nodes": g_undir.number_of_nodes(),
            "num_edges": g_undir.number_of_edges(),
            "num_loops": len(nx.cycle_basis(g_undir)),
            "diameter_hops": int(nx.diameter(g_undir)),
        }

        # Precompute WNTR sensitivity matrix directly from EPANET 2.2 perturbation runs
        sensitivity_matrices[spec.dma_id] = _compute_dma_sensitivity_matrix(spec)

    # 2. Prepare telemetry arrays
    flow_inlet_data: dict[str, np.ndarray] = {
        spec.dma_id: np.zeros(len(timestamps), dtype=float) for spec in DMA_SPECS
    }
    true_leak_data: dict[str, np.ndarray] = {
        spec.dma_id: np.zeros(len(timestamps), dtype=float) for spec in DMA_SPECS
    }
    observed_pressure_cols: list[str] = []
    for spec in DMA_SPECS:
        prefix = spec.dma_id.replace("-", "")
        observed_pressure_cols.append(f"{prefix}_INLET")
        observed_pressure_cols.extend(f"{prefix}_{s}" for s in _SENSOR_SUFFIXES)
    pressure_data: dict[str, np.ndarray] = {
        col: np.zeros(len(timestamps), dtype=float) for col in observed_pressure_cols
    }

    schedule_rows: list[dict[str, Any]] = []
    gt_leak_rows: list[dict[str, Any]] = []
    event_counter = 1

    # Pre-calibrate emitter coefficients for all scheduled leak scenarios
    calibrated_emitters: dict[tuple[int, str], float] = {}
    for key, ev in leak_lookup.items():
        spec = next(s for s in DMA_SPECS if s.dma_id == ev.dma_id)
        prefix = spec.dma_id.replace("-", "")
        pid = f"{prefix}_{ev.pipe_suffix}"
        calibrated_emitters[key] = _calibrate_emitter_coeff(
            spec, pid, ev.target_leak_lps
        )

    # 3. Run 21-day EPANET 2.2 PDD simulation per DMA (day-by-day continuous timeline)
    drift_choices = np.array([-15, -10, -5, 0, 5, 10, 15], dtype=int)

    with tempfile.TemporaryDirectory(prefix="pravah_sim_") as tmpdir:
        for spec in DMA_SPECS:
            prefix = spec.dma_id.replace("-", "")
            inlet_pipe_id = f"{prefix}_INLET_PIPE"
            inlet_node_id = f"{prefix}_INLET"
            sensor_ids = [f"{prefix}_{s}" for s in _SENSOR_SUFFIXES]
            zone_obs_nodes = [inlet_node_id] + sensor_ids

            # Day-to-day prior depletion factor with realistic weekday/weekend cycles
            # High-depletion clean days (e.g. weekends/hot days) deliberately stress single-day MNF!
            prev_depletion = 1.0
            for day_idx in range(1, num_days + 1):
                split_name = _split_for_day(day_idx)
                day_offset = (day_idx - 1) * STEPS_PER_DAY
                day_date = base_ts + pd.Timedelta(days=day_idx - 1)

                # Realistic ±15 min schedule drift
                drift_open = int(rng.choice(drift_choices))
                drift_close = int(rng.choice(drift_choices))
                actual_open_min = spec.nominal_start_min + drift_open
                actual_close_min = (
                    spec.nominal_start_min + spec.nominal_duration_min + drift_close
                )
                open_step = actual_open_min // STEP_MINUTES
                close_step = actual_close_min // STEP_MINUTES

                # Weekend (days 6,7,13,14,20,21) & warm-day depletion swings
                is_weekend = (day_idx % 7) in (6, 0)
                if is_weekend:
                    raw_depl = float(rng.uniform(1.18, 1.40))
                else:
                    raw_depl = float(
                        np.clip(
                            0.25 * prev_depletion + 0.75 * rng.uniform(0.74, 1.24),
                            0.72,
                            1.38,
                        )
                    )
                prev_depletion = raw_depl

                head_pattern, nodal_demands = _generate_day_profiles(
                    spec=spec,
                    day_index=day_idx,
                    open_step=open_step,
                    close_step=close_step,
                    depletion_factor=raw_depl,
                    rng=rng,
                )

                leak_ev = leak_lookup.get((day_idx, spec.dma_id))
                leak_pipe_id: str | None = None
                leak_area_id: str | None = None
                emitter_coeff = 0.0
                if leak_ev is not None:
                    leak_pipe_id = f"{prefix}_{leak_ev.pipe_suffix}"
                    leak_area_id = pipe_segments[leak_pipe_id].area_id
                    emitter_coeff = calibrated_emitters[(day_idx, spec.dma_id)]

                wn, leak_node_id = _build_dma_wntr_model(
                    spec=spec,
                    leak_pipe_id=leak_pipe_id,
                    leak_emitter_coeff=emitter_coeff,
                    duration_sec=(STEPS_PER_DAY - 1) * STEP_SECONDS,
                    step_sec=STEP_SECONDS,
                )

                # Attach time-varying reservoir head pattern & nodal tank-filling patterns
                wn.add_pattern("HEAD_PAT", head_pattern.tolist())
                wn.get_node(f"{prefix}_RES").head_timeseries.base_value = 1.0
                wn.get_node(f"{prefix}_RES").head_timeseries.pattern_name = "HEAD_PAT"

                for jid, dem_series in nodal_demands.items():
                    pat_name = f"PAT_{jid}"
                    wn.add_pattern(pat_name, dem_series.tolist())
                    node = wn.get_node(jid)
                    node.demand_timeseries_list[0].base_value = 1.0
                    node.demand_timeseries_list[0].pattern_name = pat_name

                sim_prefix = os.path.join(tmpdir, f"{prefix}_d{day_idx:02d}")
                res = wntr.sim.EpanetSimulator(wn).run_sim(
                    file_prefix=sim_prefix, version=2.2
                )

                # Extract exact hydraulic results (len = STEPS_PER_DAY = 288)
                clean_inlet_flow_lps = np.maximum(
                    0.0, res.link["flowrate"][inlet_pipe_id].to_numpy()[:STEPS_PER_DAY] * 1000.0
                )
                if leak_node_id is not None:
                    exact_leak_lps = np.maximum(
                        0.0, res.node["demand"][leak_node_id].to_numpy()[:STEPS_PER_DAY] * 1000.0
                    )
                else:
                    exact_leak_lps = np.zeros(STEPS_PER_DAY, dtype=float)

                # Apply mild realistic baseline SCADA instrument noise ONLY when active
                active_mask = clean_inlet_flow_lps > 0.05
                flow_noise = rng.normal(
                    0.0, np.maximum(clean_inlet_flow_lps * base_flow_noise_pct, 0.02)
                )
                obs_flow_lps = np.where(
                    active_mask, np.maximum(0.0, clean_inlet_flow_lps + flow_noise), 0.0
                )

                sl = slice(day_offset, day_offset + STEPS_PER_DAY)
                flow_inlet_data[spec.dma_id][sl] = obs_flow_lps
                true_leak_data[spec.dma_id][sl] = exact_leak_lps

                for node_id in zone_obs_nodes:
                    raw_p = np.maximum(
                        0.0, res.node["pressure"][node_id].to_numpy()[:STEPS_PER_DAY]
                    )
                    p_active = raw_p > 0.1
                    p_noise = rng.normal(0.0, base_pressure_noise_m, size=STEPS_PER_DAY)
                    pressure_data[node_id][sl] = np.where(
                        p_active, np.maximum(0.0, raw_p + p_noise), 0.0
                    )

                # Exact volume integrations (L/day) from 5-min timesteps (300 s/step)
                true_leak_vol_l_day = float(np.sum(exact_leak_lps) * STEP_SECONDS)
                total_inflow_l_day = float(np.sum(clean_inlet_flow_lps) * STEP_SECONDS)
                pressurized_slice = slice(open_step + 4, close_step)
                mean_leak_lps = (
                    float(np.mean(exact_leak_lps[pressurized_slice]))
                    if leak_ev is not None
                    else 0.0
                )
                true_leak_rate_lph = mean_leak_lps * 3600.0

                nom_open_ts = day_date + pd.Timedelta(minutes=spec.nominal_start_min)
                act_open_ts = day_date + pd.Timedelta(minutes=actual_open_min)
                act_close_ts = day_date + pd.Timedelta(minutes=actual_close_min)

                schedule_rows.append(
                    {
                        "day_index": day_idx,
                        "split": split_name,
                        "dma_id": spec.dma_id,
                        "nominal_open_time": nom_open_ts,
                        "actual_open_time": act_open_ts,
                        "actual_close_time": act_close_ts,
                        "drift_open_min": drift_open,
                        "drift_close_min": drift_close,
                        "depletion_factor": round(raw_depl, 4),
                        "prv_setpoint_m": spec.prv_setpoint_m,
                        "has_leak": bool(leak_ev is not None),
                        "leak_pipe_id": leak_pipe_id or "",
                        "leak_area_id": leak_area_id or "",
                        "leak_severity": leak_ev.severity if leak_ev else "none",
                        "true_leak_rate_lph": round(true_leak_rate_lph, 2),
                        "true_leak_volume_l_day": round(true_leak_vol_l_day, 2),
                        "total_inflow_l_day": round(total_inflow_l_day, 2),
                    }
                )

                if leak_ev is not None:
                    gt_leak_rows.append(
                        {
                            "event_id": f"LEAK-{event_counter:03d}",
                            "dma_id": spec.dma_id,
                            "day_index": day_idx,
                            "split": split_name,
                            "pipe_id": leak_pipe_id,
                            "area_id": leak_area_id,
                            "start_time": act_open_ts,
                            "end_time": act_close_ts,
                            "severity": leak_ev.severity,
                            "emitter_coeff": round(emitter_coeff, 8),
                            "mean_leak_lps": round(mean_leak_lps, 4),
                            "true_leak_rate_lph": round(true_leak_rate_lph, 2),
                            "true_leak_volume_l_day": round(true_leak_vol_l_day, 2),
                            "nrw_percent": round(
                                100.0 * true_leak_vol_l_day / max(total_inflow_l_day, 1.0),
                                2,
                            ),
                        }
                    )
                    event_counter += 1

    flow_inlet_df = pd.DataFrame(flow_inlet_data, index=timestamps)
    node_pressures_df = pd.DataFrame(pressure_data, index=timestamps)
    true_leak_flow_df = pd.DataFrame(true_leak_data, index=timestamps)
    supply_schedule_df = (
        pd.DataFrame(schedule_rows)
        .sort_values(["day_index", "dma_id"])
        .reset_index(drop=True)
    )
    ground_truth_df = (
        pd.DataFrame(gt_leak_rows)
        .sort_values(["day_index", "dma_id"])
        .reset_index(drop=True)
    )

    junctions = [n for n in node_metadata.values() if n.node_type == "junction"]
    sensors = [n for n in junctions if n.is_pressure_sensor]

    dataset = IntermittentNetworkDataset(
        timestamps=timestamps,
        dma_zones=dma_zones,
        pipe_segments=pipe_segments,
        node_metadata=node_metadata,
        supply_schedule=supply_schedule_df,
        flow_inlet=flow_inlet_df,
        node_pressures=node_pressures_df,
        ground_truth_leaks=ground_truth_df,
        true_leak_flow_lps=true_leak_flow_df,
        sensitivity_matrices=sensitivity_matrices,
        metadata={
            "schema_version": "1.0",
            "source": "wntr_epanet_2_2_pdd",
            "seed": seed,
            "num_days": num_days,
            "step_minutes": STEP_MINUTES,
            "num_dmas": len(DMA_SPECS),
            "num_demand_junctions": len(junctions),
            "num_pressure_sensors": len(sensors),
            "sparse_sensor_ratio": round(len(sensors) / max(len(junctions), 1), 4),
            "split_days": {"train": [1, 12], "val": [13, 16], "test": [17, 21]},
            "base_flow_noise_pct": base_flow_noise_pct,
            "base_pressure_noise_m": base_pressure_noise_m,
            "nx_graphs_summary": nx_graphs_summary,
        },
    )
    # Validate strict chronological ordering before returning
    dataset.get_split_bounds()
    return dataset
