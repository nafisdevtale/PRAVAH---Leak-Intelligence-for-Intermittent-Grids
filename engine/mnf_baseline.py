"""Conventional single-day Minimum Night Flow (MNF) baseline for fair SC-3 benchmarking.

Implements standard water-utility MNF leak detection on the exact same telemetry
and strict chronological splits (Train: Days 1-12, Validation: Days 13-16, Unseen
Test: Days 17-21):
  - For each DMA supply cycle, computes the minimum rolling 15-minute flow during
    the pressurized supply window (the lowest-flow window of the day).
  - Learns each DMA's clean-cycle MNF mean and standard deviation strictly on Train
    clean cycles (Days 1-12), without touching Validation or Test data.
  - Tunes the single-day z-score threshold `k` strictly on Validation (Days 13-16)
    to maximize F1 score.
  - Evaluates frozen thresholds on Unseen Test (Days 17-21), estimating water loss
    as excess MNF above the DMA clean mean integrated across active supply hours.

Because household tank depletion shifts daily minimum flow in intermittent networks
(Al-Washali et al., 2019), single-day MNF naturally suffers from false alarms on
high-depletion clean days or missed leaks on low-depletion days.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from engine.phase_fsm import CycleWindow, FSMResult
from simulator.data_adapter import IntermittentNetworkDataset


@dataclass
class MNFZoneStats:
    dma_id: str
    clean_mnf_mean_lps: float
    clean_mnf_std_lps: float
    threshold_lps: float
    z_threshold: float


class ConventionalMNFBaseline:
    """Fair single-day MNF detector calibrated strictly chronologically."""

    def __init__(self, rolling_window_steps: int = 3) -> None:
        self.rolling_window_steps = max(1, int(rolling_window_steps))
        self.zone_stats: dict[str, MNFZoneStats] = {}
        self.best_z_threshold: float = 1.5

    def _compute_cycle_mnf(
        self,
        flow_series: pd.Series,
        cycle: CycleWindow,
        step_seconds: float,
    ) -> tuple[float, float]:
        """Compute lowest rolling pressurized flow (L/s) and active duration (s)."""
        idx = cycle.pressurized_indices if len(cycle.pressurized_indices) >= 3 else cycle.active_indices
        if not idx:
            return 0.0, 0.0
        vals = flow_series.iloc[idx].astype(float)
        vals = vals.interpolate(limit=4, limit_direction="both").bfill().ffill().fillna(0.0)
        rolled = vals.rolling(
            window=min(self.rolling_window_steps, len(vals)), min_periods=1
        ).mean()
        mnf_lps = float(np.nanmin(rolled.to_numpy(dtype=float)))
        active_duration_s = float(len(cycle.active_indices) * step_seconds)
        return mnf_lps, active_duration_s

    def extract_cycle_table(
        self,
        dataset: IntermittentNetworkDataset,
        fsm_results: dict[str, FSMResult],
        flow_override: pd.DataFrame | None = None,
    ) -> pd.DataFrame:
        """Compute single-day MNF scalar for every (day, DMA) cycle."""
        flow_df = flow_override if flow_override is not None else dataset.flow_inlet
        step_sec = float(
            (dataset.timestamps[1] - dataset.timestamps[0]).total_seconds()
        )
        sched_lookup = dataset.supply_schedule.set_index(["dma_id", "day_index"])

        rows: list[dict[str, Any]] = []
        for dma_id, fsm_res in fsm_results.items():
            for cycle in fsm_res.cycles:
                key = (dma_id, cycle.day_index)
                if key not in sched_lookup.index:
                    continue
                sched_row = sched_lookup.loc[key]
                mnf_lps, active_dur_s = self._compute_cycle_mnf(
                    flow_df[dma_id], cycle, step_sec
                )
                rows.append(
                    {
                        "dma_id": dma_id,
                        "day_index": int(cycle.day_index),
                        "split": str(sched_row["split"]),
                        "has_leak": bool(sched_row["has_leak"]),
                        "true_pipe_id": str(sched_row["leak_pipe_id"]),
                        "true_area_id": str(sched_row["leak_area_id"]),
                        "true_leak_rate_lph": float(sched_row["true_leak_rate_lph"]),
                        "true_leak_volume_l_day": float(
                            sched_row["true_leak_volume_l_day"]
                        ),
                        "total_inflow_l_day": float(sched_row["total_inflow_l_day"]),
                        "mnf_lps": mnf_lps,
                        "active_duration_s": active_dur_s,
                    }
                )

        return (
            pd.DataFrame(rows)
            .sort_values(["day_index", "dma_id"])
            .reset_index(drop=True)
        )

    def fit(self, cycle_df: pd.DataFrame) -> ConventionalMNFBaseline:
        """Fit per-DMA clean MNF statistics on Train and tune threshold on Val."""
        train_df = cycle_df[cycle_df["split"] == "train"]
        val_df = cycle_df[cycle_df["split"] == "val"]

        raw_stats: dict[str, tuple[float, float]] = {}
        for dma_id, grp in train_df.groupby("dma_id"):
            clean_vals = grp.loc[~grp["has_leak"], "mnf_lps"].to_numpy(dtype=float)
            if len(clean_vals) == 0:
                clean_vals = grp["mnf_lps"].to_numpy(dtype=float)
            mu = float(np.mean(clean_vals))
            sigma = float(max(np.std(clean_vals, ddof=1) if len(clean_vals) > 1 else 0.5, 0.25))
            raw_stats[str(dma_id)] = (mu, sigma)

        # Tune single z-score threshold k on validation split (strictly no test leakage)
        best_f1 = -1.0
        best_z = 1.0
        for z_cand in np.linspace(-0.2, 3.0, 65):
            y_true = val_df["has_leak"].to_numpy(dtype=bool)
            y_pred = np.array(
                [
                    row["mnf_lps"] > (raw_stats[row["dma_id"]][0] + z_cand * raw_stats[row["dma_id"]][1])
                    for _, row in val_df.iterrows()
                ],
                dtype=bool,
            )
            tp = int(np.sum(y_true & y_pred))
            fp = int(np.sum((~y_true) & y_pred))
            fn = int(np.sum(y_true & (~y_pred)))
            prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
            if f1 > best_f1:
                best_f1 = f1
                best_z = float(z_cand)

        self.best_z_threshold = best_z
        self.zone_stats = {}
        for dma_id, (mu, sigma) in raw_stats.items():
            self.zone_stats[dma_id] = MNFZoneStats(
                dma_id=dma_id,
                clean_mnf_mean_lps=mu,
                clean_mnf_std_lps=sigma,
                threshold_lps=mu + best_z * sigma,
                z_threshold=best_z,
            )
        return self

    def predict(self, cycle_df: pd.DataFrame) -> pd.DataFrame:
        """Run frozen MNF thresholds on provided cycles and estimate excess volume."""
        out = cycle_df.copy()
        z_scores: list[float] = []
        preds: list[bool] = []
        confs: list[float] = []
        est_lph: list[float] = []
        est_l_day: list[float] = []

        for _, row in out.iterrows():
            st = self.zone_stats[str(row["dma_id"])]
            z = (float(row["mnf_lps"]) - st.clean_mnf_mean_lps) / max(st.clean_mnf_std_lps, 1e-6)
            is_leak = bool(float(row["mnf_lps"]) > st.threshold_lps)
            # Sigmoid mapping around threshold for comparable probability score
            prob = float(1.0 / (1.0 + np.exp(-1.5 * (z - st.z_threshold))))
            excess_lps = max(0.0, float(row["mnf_lps"]) - st.clean_mnf_mean_lps) if is_leak else 0.0
            z_scores.append(z)
            preds.append(is_leak)
            confs.append(prob)
            est_lph.append(excess_lps * 3600.0)
            est_l_day.append(excess_lps * float(row["active_duration_s"]))

        out["mnf_z_score"] = np.round(z_scores, 4)
        out["pred_leak"] = preds
        out["leak_confidence"] = np.round(confs, 4)
        out["est_leak_rate_lph"] = np.round(est_lph, 2)
        out["est_leak_volume_l_day"] = np.round(est_l_day, 2)
        return out
