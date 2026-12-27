import { create } from 'zustand'
import type { CycleWaveform } from '../types/pravah'

export type ZoneScope = 'ALL' | 'DMA-1' | 'DMA-2' | 'DMA-3'
export type ConcreteZone = 'DMA-1' | 'DMA-2' | 'DMA-3'

export interface InspectedItem {
  kind: 'pipe' | 'node'
  id: string
  dmaId: string
  areaId?: string
  properties: Record<string, unknown>
}

interface UtilityStore {
  zoneScope: ZoneScope
  activeZone: ConcreteZone
  selectedDay: number
  replayStep: number
  isPlaying: boolean
  pausedMidReplay: boolean
  replaySpeedMs: number
  sidebarCollapsed: boolean
  mobileDrawerOpen: boolean
  inspectedItem: InspectedItem | null

  setZoneScope: (scope: ZoneScope) => void
  setActiveZone: (zone: ConcreteZone) => void
  setSelectedDay: (day: number) => void
  setReplayStep: (step: number, paused?: boolean) => void
  setIsPlaying: (playing: boolean) => void
  setPausedMidReplay: (paused: boolean) => void
  setReplaySpeedMs: (ms: number) => void
  toggleSidebarCollapsed: () => void
  setMobileDrawerOpen: (open: boolean) => void
  setInspectedItem: (item: InspectedItem | null) => void
  focusZoneDay: (zone: ConcreteZone, day: number) => void
}

/** Pick ~60% through the Steady Supply (PRESSURIZED) stage so live flow/pressure appear immediately. */
export function getMidSteadySupplyStep(wf: CycleWaveform | undefined): number {
  if (!wf || wf.phases.length === 0) return 0
  const steadyIndices: number[] = []
  for (let i = 0; i < wf.phases.length; i++) {
    if (wf.phases[i] === 'PRESSURIZED') steadyIndices.push(i)
  }
  if (steadyIndices.length > 0) {
    return steadyIndices[Math.min(steadyIndices.length - 1, Math.floor(steadyIndices.length * 0.6))]
  }
  return Math.max(0, wf.timestamps.length - 1)
}

export const usePravahStore = create<UtilityStore>((set) => ({
  zoneScope: 'DMA-2',
  activeZone: 'DMA-2',
  selectedDay: 18,
  replayStep: 36,
  isPlaying: false,
  pausedMidReplay: false,
  replaySpeedMs: 260,
  sidebarCollapsed: false,
  mobileDrawerOpen: false,
  inspectedItem: null,

  setZoneScope: (scope) =>
    set((state) => ({
      zoneScope: scope,
      activeZone: scope === 'ALL' ? state.activeZone : scope,
      inspectedItem: null,
    })),

  setActiveZone: (zone) =>
    set({
      zoneScope: zone,
      activeZone: zone,
      isPlaying: false,
      pausedMidReplay: false,
      inspectedItem: null,
    }),

  setSelectedDay: (day) =>
    set({
      selectedDay: day,
      isPlaying: false,
      pausedMidReplay: false,
      inspectedItem: null,
    }),

  setReplayStep: (step, paused = false) =>
    set((s) => ({
      replayStep: step,
      pausedMidReplay: paused ? true : s.pausedMidReplay,
    })),

  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setPausedMidReplay: (paused) => set({ pausedMidReplay: paused }),
  setReplaySpeedMs: (ms) => set({ replaySpeedMs: ms }),
  toggleSidebarCollapsed: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setInspectedItem: (item) => set({ inspectedItem: item }),

  focusZoneDay: (zone, day) =>
    set({
      zoneScope: zone,
      activeZone: zone,
      selectedDay: day,
      isPlaying: false,
      pausedMidReplay: false,
      inspectedItem: null,
    }),
}))
