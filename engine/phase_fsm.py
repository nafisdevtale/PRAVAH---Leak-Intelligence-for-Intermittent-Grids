"""Schedule-aligned 4-phase hydraulic state machine (FSM) for intermittent water supply.

Tracks transitions purely from observed telemetry (inlet flow and inlet pressure),
making it resilient to ±15 min (or larger) manual valve schedule drift:

    OFF_EMPTY -> FILLING_SURGE -> PRESSURIZED -> DRAINING -> OFF_EMPTY

Key responsibilities:
  - Detect actual valve opening and closing times directly from flow/pressure onset.
  - Enforce a configurable guard window during initial line-pack & household tank-fill surges.
  - Log low-pressure draining durations per cycle (key operational/intrusion indicator).
  - Produce schedule-aligned relative elapsed time (`minutes_since_open`) for cycle comparison.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any

import numpy as np
import pandas as pd


class HydraulicPhase(str, Enum):
    """Four hydraulic regimes of an intermittent water supply cycle."""

    OFF_EMPTY = "OFF_EMPTY"
    FILLING_SURGE = "FILLING_SURGE"
    PRESSURIZED = "PRESSURIZED"
    DRAINING = "DRAINING"


@dataclass
class CycleWindow:
    """Telemetry-detected intermittent supply cycle summary for one DMA."""

    dma_id: str
    day_index: int
    cycle_id: int
    detected_open_time: pd.Timestamp
    pressurized_start_time: pd.Timestamp | None
    drain_start_time: pd.Timestamp | None
    detected_close_time: pd.Timestamp
    guard_window_minutes: float
    pressurized_duration_minutes: float
    low_pressure_drain_minutes: float
    total_active_minutes: float
    peak_surge_flow_lps: float
    mean_pressurized_inlet_pressure_m: float
    phase_sequence: list[str]
    pressurized_indices: list[int]
    active_indices: list[int]

    def to_dict(self) -> dict[str, Any]:
        return {
            "dma_id": self.dma_id,
            "day_index": int(self.day_index),
            "cycle_id": int(self.cycle_id),
            "detected_open_time": self.detected_open_time.isoformat(),
            "pressurized_start_time": (
                self.pressurized_start_time.isoformat()
                if self.pressurized_start_time is not None
                else None
            ),
            "drain_start_time": (
                self.drain_start_time.isoformat()
                if self.drain_start_time is not None
                else None
            ),
            "detected_close_time": self.detected_close_time.isoformat(),
            "guard_window_minutes": round(float(self.guard_window_minutes), 1),
            "pressurized_duration_minutes": round(
                float(self.pressurized_duration_minutes), 1
            ),
            "low_pressure_drain_minutes": round(
                float(self.low_pressure_drain_minutes), 1
            ),
            "total_active_minutes": round(float(self.total_active_minutes), 1),
            "peak_surge_flow_lps": round(float(self.peak_surge_flow_lps), 3),
            "mean_pressurized_inlet_pressure_m": round(
                float(self.mean_pressurized_inlet_pressure_m), 3
            ),
            "phase_sequence": list(self.phase_sequence),
        }


@dataclass
class FSMResult:
    """Full state-machine output for one DMA across the timeline."""

    dma_id: str
    states: pd.Series
    cycle_ids: pd.Series
    minutes_since_open: pd.Series
    cycles: list[CycleWindow]


class PhaseFSM:
    """Telemetry-driven 4-phase hydraulic state machine for intermittent grids."""

    def __init__(
        self,
        guard_window_minutes: float = 25.0,
        flow_active_thresh_lps: float = 0.8,
        pressure_active_thresh_m: float = 2.0,
        pressurized_ratio: float = 0.78,
        drain_ratio: float = 0.72,
    ) -> None:
        self.guard_window_minutes = float(guard_window_minutes)
        self.flow_active_thresh_lps = float(flow_active_thresh_lps)
        self.pressure_active_thresh_m = float(pressure_active_thresh_m)
        self.pressurized_ratio = float(pressurized_ratio)
        self.drain_ratio = float(drain_ratio)

    @staticmethod
    def _clean_series(series: pd.Series) -> np.ndarray:
        """Light gap-filling and median stabilization for robust phase detection."""
        s = series.astype(float).copy()
        s = s.interpolate(method="linear", limit=4, limit_direction="both").fillna(0.0)
        # Light 3-point median only to suppress isolated single-step spikes/glitches
        return s.to_numpy(dtype=float)

    def segment_dma(
        self,
        timestamps: pd.DatetimeIndex,
        flow_inlet: pd.Series,
        inlet_pressure: pd.Series,
        dma_id: str,
        prv_setpoint_m: float | None = None,
    ) -> FSMResult:
        """Classify every timestep into one of the 4 hydraulic phases and extract cycles."""
        n = len(timestamps)
        if n == 0:
            raise ValueError("Cannot run PhaseFSM on empty timeseries.")

        step_minutes = (
            float((timestamps[1] - timestamps[0]).total_seconds() / 60.0)
            if n > 1
            else 5.0
        )
        flow_arr = self._clean_series(flow_inlet)
        pres_arr = self._clean_series(inlet_pressure)

        if prv_setpoint_m is None or prv_setpoint_m <= 0:
            active_p = pres_arr[pres_arr > self.pressure_active_thresh_m]
            p_nom = float(np.percentile(active_p, 90)) if len(active_p) > 0 else 25.0
        else:
            p_nom = float(prv_setpoint_m)

        pressurized_thresh = self.pressurized_ratio * p_nom
        drain_thresh = self.drain_ratio * p_nom

        states_out: list[str] = [HydraulicPhase.OFF_EMPTY.value] * n
        cycle_ids_out = np.full(n, -1, dtype=int)
        mins_since_open = np.full(n, np.nan, dtype=float)

        state = HydraulicPhase.OFF_EMPTY
        base_date = timestamps[0].normalize()

        cycles: list[CycleWindow] = []
        current_cycle_id = -1
        open_idx: int | None = None
        press_start_idx: int | None = None
        drain_start_idx: int | None = None
        phase_seq: list[str] = []
        press_indices: list[int] = []
        active_indices: list[int] = []
        drain_steps = 0

        def _append_phase(seq: list[str], ph: HydraulicPhase) -> None:
            if not seq or seq[-1] != ph.value:
                seq.append(ph.value)

        def _finalize_cycle(close_idx: int) -> None:
            nonlocal open_idx, press_start_idx, drain_start_idx, phase_seq
            nonlocal press_indices, active_indices, drain_steps
            if open_idx is None or len(active_indices) < 3:
                open_idx = None
                press_start_idx = None
                drain_start_idx = None
                phase_seq = []
                press_indices = []
                active_indices = []
                drain_steps = 0
                return

            _append_phase(phase_seq, HydraulicPhase.OFF_EMPTY)
            day_idx = int((timestamps[open_idx].normalize() - base_date).days) + 1
            surge_slice = active_indices[: max(1, int(round(self.guard_window_minutes / step_minutes)))]
            peak_surge = float(np.nanmax(flow_arr[surge_slice])) if surge_slice else 0.0
            mean_p_press = (
                float(np.nanmean(pres_arr[press_indices]))
                if press_indices
                else float(np.nanmean(pres_arr[active_indices]))
            )
            cycles.append(
                CycleWindow(
                    dma_id=dma_id,
                    day_index=day_idx,
                    cycle_id=current_cycle_id,
                    detected_open_time=timestamps[open_idx],
                    pressurized_start_time=(
                        timestamps[press_start_idx]
                        if press_start_idx is not None
                        else None
                    ),
                    drain_start_time=(
                        timestamps[drain_start_idx]
                        if drain_start_idx is not None
                        else None
                    ),
                    detected_close_time=timestamps[close_idx],
                    guard_window_minutes=self.guard_window_minutes,
                    pressurized_duration_minutes=len(press_indices) * step_minutes,
                    low_pressure_drain_minutes=drain_steps * step_minutes,
                    total_active_minutes=len(active_indices) * step_minutes,
                    peak_surge_flow_lps=peak_surge,
                    mean_pressurized_inlet_pressure_m=mean_p_press,
                    phase_sequence=list(phase_seq),
                    pressurized_indices=list(press_indices),
                    active_indices=list(active_indices),
                )
            )
            open_idx = None
            press_start_idx = None
            drain_start_idx = None
            phase_seq = []
            press_indices = []
            active_indices = []
            drain_steps = 0

        for i in range(n):
            f = flow_arr[i]
            p = pres_arr[i]
            is_active = (f >= self.flow_active_thresh_lps) or (
                p >= self.pressure_active_thresh_m
            )

            if state == HydraulicPhase.OFF_EMPTY:
                if is_active:
                    state = HydraulicPhase.FILLING_SURGE
                    current_cycle_id += 1
                    open_idx = i
                    press_start_idx = None
                    drain_start_idx = None
                    drain_steps = 0
                    press_indices = []
                    active_indices = [i]
                    phase_seq = [
                        HydraulicPhase.OFF_EMPTY.value,
                        HydraulicPhase.FILLING_SURGE.value,
                    ]
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = 0.0
                else:
                    states_out[i] = HydraulicPhase.OFF_EMPTY.value

            elif state == HydraulicPhase.FILLING_SURGE:
                elapsed_min = (i - open_idx) * step_minutes if open_idx is not None else 0.0
                if not is_active:
                    state = HydraulicPhase.OFF_EMPTY
                    states_out[i] = state.value
                    _finalize_cycle(i)
                elif p >= pressurized_thresh and elapsed_min >= self.guard_window_minutes:
                    state = HydraulicPhase.PRESSURIZED
                    press_start_idx = i
                    _append_phase(phase_seq, HydraulicPhase.PRESSURIZED)
                    active_indices.append(i)
                    press_indices.append(i)
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = elapsed_min
                else:
                    active_indices.append(i)
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = elapsed_min

            elif state == HydraulicPhase.PRESSURIZED:
                elapsed_min = (i - open_idx) * step_minutes if open_idx is not None else 0.0
                if not is_active:
                    state = HydraulicPhase.OFF_EMPTY
                    states_out[i] = state.value
                    _finalize_cycle(i)
                elif p < drain_thresh:
                    state = HydraulicPhase.DRAINING
                    drain_start_idx = i
                    drain_steps += 1
                    _append_phase(phase_seq, HydraulicPhase.DRAINING)
                    active_indices.append(i)
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = elapsed_min
                else:
                    active_indices.append(i)
                    press_indices.append(i)
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = elapsed_min

            elif state == HydraulicPhase.DRAINING:
                elapsed_min = (i - open_idx) * step_minutes if open_idx is not None else 0.0
                if not is_active:
                    state = HydraulicPhase.OFF_EMPTY
                    states_out[i] = state.value
                    _finalize_cycle(i)
                elif p >= pressurized_thresh:
                    # Valve re-pressurized before completing drain
                    state = HydraulicPhase.PRESSURIZED
                    _append_phase(phase_seq, HydraulicPhase.PRESSURIZED)
                    active_indices.append(i)
                    press_indices.append(i)
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = elapsed_min
                else:
                    drain_steps += 1
                    active_indices.append(i)
                    states_out[i] = state.value
                    cycle_ids_out[i] = current_cycle_id
                    mins_since_open[i] = elapsed_min

        # Close any open cycle at end of horizon
        if open_idx is not None:
            _finalize_cycle(n - 1)

        return FSMResult(
            dma_id=dma_id,
            states=pd.Series(states_out, index=timestamps, name=f"{dma_id}_phase"),
            cycle_ids=pd.Series(cycle_ids_out, index=timestamps, name=f"{dma_id}_cycle_id"),
            minutes_since_open=pd.Series(
                mins_since_open, index=timestamps, name=f"{dma_id}_min_since_open"
            ),
            cycles=cycles,
        )
