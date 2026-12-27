import { create } from 'zustand'
import type { CycleWaveform } from '../types/pravah'

export type DmaScope = 'ALL' | 'DMA-1' | 'DMA-2' | 'DMA-3'
export type MapEngine = 'schematic' | 'vector'

export interface InspectedEntity {
  kind: 'pipe' | 'node'
  id: string
  dmaId: string
  areaId?: string
  properties: Record<string, unknown>
}

interface PravahStore {
  /** Global filter scope (can be ALL for overview/dispatch/map framing, or a specific DMA). */
  dmaScope: DmaScope
  /** Concrete active DMA for single-zone cycle replay (`DMA-1` | `DMA-2` | `DMA-3`). */
  activeDma: 'DMA-1' | 'DMA-2' | 'DMA-3'
  /** Active unseen test day (`17`..`21`). */
  selectedDay: number
  /** Dual-engine map mode (`schematic` default HiDPI SVG twin vs `vector` MapLibre GL). */
  mapEngine: MapEngine
  /** Sidebar collapsed state on desktop. */
  sidebarCollapsed: boolean
  /** Selected pipe or junction shown in the right slide-over inspection drawer. */
  inspectedEntity: InspectedEntity | null
  /** Live replay cursor step index inside the active cycle waveform. */
  replayStep: number
  isPlaying: boolean
  pausedMidReplay: boolean
  replaySpeedMs: number

  setDmaScope: (scope: DmaScope) => void
  setActiveDma: (dma: 'DMA-1' | 'DMA-2' | 'DMA-3') => void
  setSelectedDay: (day: number) => void
  setMapEngine: (engine: MapEngine) => void
  toggleSidebar: () => void
  setInspectedEntity: (entity: InspectedEntity | null) => void
  setReplayStep: (step: number, paused?: boolean) => void
  setIsPlaying: (playing: boolean) => void
  setPausedMidReplay: (paused: boolean) => void
  setReplaySpeedMs: (ms: number) => void
  focusCycle: (dma: 'DMA-1' | 'DMA-2' | 'DMA-3', day: number) => void
}

/** Pick a representative mid-PRESSURIZED step (~60% through PRESSURIZED) so live metrics show immediately. */
export function getMidPressurizedStep(wf: CycleWaveform | undefined): number {
  if (!wf || wf.phases.length === 0) return 0
  const pressIndices: number[] = []
  for (let i = 0; i < wf.phases.length; i++) {
    if (wf.phases[i] === 'PRESSURIZED') pressIndices.push(i)
  }
  if (pressIndices.length > 0) {
    return pressIndices[Math.min(pressIndices.length - 1, Math.floor(pressIndices.length * 0.6))]
  }
  return Math.max(0, wf.timestamps.length - 1)
}

export const usePravahStore = create<PravahStore>((set) => ({
  dmaScope: 'DMA-2',
  activeDma: 'DMA-2',
  selectedDay: 18,
  mapEngine: 'schematic',
  sidebarCollapsed: false,
  inspectedEntity: null,
  replayStep: 36,
  isPlaying: false,
  pausedMidReplay: false,
  replaySpeedMs: 220,

  setDmaScope: (scope) =>
    set((state) => ({
      dmaScope: scope,
      activeDma: scope === 'ALL' ? state.activeDma : scope,
      inspectedEntity: null,
    })),

  setActiveDma: (dma) =>
    set({
      dmaScope: dma,
      activeDma: dma,
      isPlaying: false,
      pausedMidReplay: false,
      inspectedEntity: null,
    }),

  setSelectedDay: (day) =>
    set({
      selectedDay: day,
      isPlaying: false,
      pausedMidReplay: false,
      inspectedEntity: null,
    }),

  setMapEngine: (engine) => set({ mapEngine: engine }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setInspectedEntity: (entity) => set({ inspectedEntity: entity }),
  setReplayStep: (step, paused = false) =>
    set((s) => ({
      replayStep: step,
      pausedMidReplay: paused ? true : s.pausedMidReplay,
    })),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setPausedMidReplay: (paused) => set({ pausedMidReplay: paused }),
  setReplaySpeedMs: (ms) => set({ replaySpeedMs: ms }),
  focusCycle: (dma, day) =>
    set({
      dmaScope: dma,
      activeDma: dma,
      selectedDay: day,
      isPlaying: false,
      pausedMidReplay: false,
      inspectedEntity: null,
    }),
}))
