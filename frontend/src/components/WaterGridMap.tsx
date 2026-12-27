import { useEffect, useMemo, useRef, useState } from 'react'
import { Layers, LocateFixed, Minus, Plus, Tag } from 'lucide-react'
import { cn } from '../lib/cn'
import { formatAreaLabel } from './ui/Primitives'
import type { ConcreteZone, InspectedItem, ZoneScope } from '../store/usePravahStore'
import type { DemoBundle, HydraulicPhase } from '../types/pravah'

interface WaterGridMapProps {
  bundle: DemoBundle
  zoneScope: ZoneScope
  activeZone: ConcreteZone
  onSelectZone: (zone: ConcreteZone) => void
  onInspect: (item: InspectedItem) => void
  currentPhase: HydraulicPhase
  leakActive: boolean
  top1AreaId: string
  top2AreaId: string
  top1PipeId: string
  top2PipeId: string
  sensorDrops: Record<string, number>
  currentInletP: number
  currentTailP: number
}

interface Pt {
  x: number
  y: number
}

const ZONE_PALETTE: Record<
  string,
  { fill: string; activeFill: string; stroke: string; activeStroke: string }
> = {
  'DMA-1': {
    fill: 'rgba(224, 242, 254, 0.36)',
    activeFill: 'rgba(186, 230, 253, 0.42)',
    stroke: '#CBD5E1',
    activeStroke: '#0EA5E9',
  },
  'DMA-2': {
    fill: 'rgba(204, 251, 241, 0.34)',
    activeFill: 'rgba(153, 246, 228, 0.36)',
    stroke: '#CBD5E1',
    activeStroke: '#0D9488',
  },
  'DMA-3': {
    fill: 'rgba(224, 231, 255, 0.34)',
    activeFill: 'rgba(199, 210, 254, 0.38)',
    stroke: '#CBD5E1',
    activeStroke: '#0369A1',
  },
}

/** Monotone-chain 2D convex hull for smooth rounded DMA zone boundaries. */
function convexHull(points: Pt[]): Pt[] {
  if (points.length <= 3) return points
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

  const lower: Pt[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: Pt[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

function expandHull(pts: Pt[], margin: number): Pt[] {
  if (pts.length === 0) return pts
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
  return pts.map((p) => {
    const dx = p.x - cx
    const dy = p.y - cy
    const len = Math.hypot(dx, dy) || 1
    return { x: p.x + (dx / len) * margin, y: p.y + (dy / len) * margin }
  })
}

function roundedPolygonPath(pts: Pt[]): string {
  if (pts.length < 3) return ''
  const n = pts.length
  const mid = (a: Pt, b: Pt) => ({ x: 0.5 * (a.x + b.x), y: 0.5 * (a.y + b.y) })
  const firstMid = mid(pts[n - 1], pts[0])
  let d = `M ${firstMid.x.toFixed(1)} ${firstMid.y.toFixed(1)}`
  for (let i = 0; i < n; i++) {
    const curr = pts[i]
    const next = pts[(i + 1) % n]
    const nextMid = mid(curr, next)
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${nextMid.x.toFixed(1)} ${nextMid.y.toFixed(1)}`
  }
  return `${d} Z`
}

export function WaterGridMap({
  bundle,
  zoneScope,
  activeZone,
  onSelectZone,
  onInspect,
  currentPhase,
  leakActive,
  top1AreaId,
  top2AreaId,
  top1PipeId,
  top2PipeId,
  sensorDrops,
  currentInletP,
  currentTailP,
}: WaterGridMapProps) {
  const { pipes, nodes, zoneHulls } = useMemo(() => {
    const pipeList: {
      id: string
      dmaId: string
      areaId: string
      isFeeder: boolean
      diameterMm: number
      x1: number
      y1: number
      x2: number
      y2: number
      mx: number
      my: number
      props: Record<string, unknown>
    }[] = []

    const nodeList: {
      id: string
      dmaId: string
      x: number
      y: number
      isSensor: boolean
      isInlet: boolean
      isTail: boolean
      props: Record<string, unknown>
    }[] = []

    const ptsByZone: Record<string, Pt[]> = {}

    for (const f of bundle.network_geojson.features) {
      const p = f.properties
      if (f.geometry.type === 'LineString') {
        const sxy = (p.start_xy as [number, number]) ?? [0, 0]
        const exy = (p.end_xy as [number, number]) ?? [0, 0]
        const x1 = sxy[0]
        const y1 = -sxy[1]
        const x2 = exy[0]
        const y2 = -exy[1]
        pipeList.push({
          id: String(p.pipe_id ?? ''),
          dmaId: String(p.dma_id ?? ''),
          areaId: String(p.area_id ?? ''),
          isFeeder: p.feature_kind === 'feeder_pipe',
          diameterMm: Number(p.diameter_mm ?? 150),
          x1,
          y1,
          x2,
          y2,
          mx: 0.5 * (x1 + x2),
          my: 0.5 * (y1 + y2),
          props: p,
        })
      } else if (f.geometry.type === 'Point') {
        if (String(p.node_type ?? '') === 'reservoir') continue
        const xy = (p.xy as [number, number]) ?? [0, 0]
        const x = xy[0]
        const y = -xy[1]
        const dmaId = String(p.dma_id ?? '')
        nodeList.push({
          id: String(p.node_id ?? ''),
          dmaId,
          x,
          y,
          isSensor: Boolean(p.is_pressure_sensor),
          isInlet: Boolean(p.is_inlet),
          isTail: Boolean(p.is_critical_tail),
          props: p,
        })
        ;(ptsByZone[dmaId] ??= []).push({ x, y })
      }
    }

    const hulls = Object.entries(ptsByZone).map(([dmaId, pts]) => {
      const expanded = expandHull(convexHull(pts), 74)
      const minY = Math.min(...expanded.map((pt) => pt.y))
      const avgX = expanded.reduce((s, pt) => s + pt.x, 0) / Math.max(expanded.length, 1)
      return {
        dmaId: dmaId as ConcreteZone,
        name: bundle.dma_zones[dmaId]?.name ?? dmaId,
        pathD: roundedPolygonPath(expanded),
        labelX: avgX,
        labelY: minY - 14,
      }
    })

    return { pipes: pipeList, nodes: nodeList, zoneHulls: hulls }
  }, [bundle])

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [cam, setCam] = useState({ tx: 0, ty: 0, scale: 0.5 })
  const [dragging, setDragging] = useState(false)
  const dragOrigin = useRef({ px: 0, py: 0, tx: 0, ty: 0 })
  const [hoveredPipeId, setHoveredPipeId] = useState<string | null>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [showHalos, setShowHalos] = useState(true)
  const [showSensorTags, setShowSensorTags] = useState(true)

  const fitToScope = (target: ZoneScope) => {
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width < 60 || rect.height < 60) return

    const scopedNodes = target === 'ALL' ? nodes : nodes.filter((n) => n.dmaId === target)
    if (scopedNodes.length === 0) return

    const pad = target === 'ALL' ? 132 : 120
    const minX = Math.min(...scopedNodes.map((n) => n.x)) - pad
    const maxX = Math.max(...scopedNodes.map((n) => n.x)) + pad
    const minY = Math.min(...scopedNodes.map((n) => n.y)) - pad - 24
    const maxY = Math.max(...scopedNodes.map((n) => n.y)) + pad + 28

    const worldW = Math.max(maxX - minX, 240)
    const worldH = Math.max(maxY - minY, 240)
    const scale = Math.min((rect.width - 48) / worldW, (rect.height - 76) / worldH)
    const cx = 0.5 * (minX + maxX)
    const cy = 0.5 * (minY + maxY)
    setCam({
      scale: Math.max(0.16, Math.min(2.6, scale)),
      tx: rect.width * 0.5 - cx * scale,
      ty: rect.height * 0.49 - cy * scale,
    })
  }

  useEffect(() => {
    fitToScope(zoneScope)
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => fitToScope(zoneScope))
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneScope, nodes])

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const ox = cx ?? rect.width / 2
    const oy = cy ?? rect.height / 2
    setCam((prev) => {
      const nextScale = Math.max(0.15, Math.min(3.5, prev.scale * factor))
      const ratio = nextScale / prev.scale
      return {
        scale: nextScale,
        tx: ox - (ox - prev.tx) * ratio,
        ty: oy - (oy - prev.ty) * ratio,
      }
    })
  }

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault()
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    zoomAt(e.deltaY < 0 ? 1.14 : 0.88, e.clientX - rect.left, e.clientY - rect.top)
  }

  const { top1Callout, top2Callout } = useMemo(() => {
    if (!leakActive) return { top1Callout: null, top2Callout: null }
    const p1 =
      pipes.find((p) => p.id === top1PipeId) ??
      pipes.find((p) => p.dmaId === activeZone && p.areaId === top1AreaId)
    const p2 =
      pipes.find((p) => p.id === top2PipeId && p.areaId === top2AreaId) ??
      pipes.find((p) => p.dmaId === activeZone && p.areaId === top2AreaId)
    return {
      top1Callout: p1 ? { x: p1.mx, y: p1.my, label: formatAreaLabel(top1AreaId) } : null,
      top2Callout:
        p2 && top2AreaId && top2AreaId !== top1AreaId
          ? { x: p2.mx, y: p2.my, label: formatAreaLabel(top2AreaId) }
          : null,
    }
  }, [leakActive, pipes, activeZone, top1PipeId, top2PipeId, top1AreaId, top2AreaId])

  const flowAnimClass =
    currentPhase === 'FILLING_SURGE'
      ? 'water-flow-surge'
      : currentPhase === 'PRESSURIZED'
        ? 'water-flow-steady'
        : ''

  const inv = 1 / cam.scale

  return (
    <div className="bento-card relative flex h-full min-h-[520px] w-full flex-col overflow-hidden">
      {/* Subtle Top-Left GIS Schematic Frame Tag */}
      <div className="pointer-events-none absolute left-3.5 top-3.5 z-10 flex items-center gap-2 rounded-full border border-slate-200/85 bg-white/90 px-3 py-1 text-xs font-semibold text-slate-700 shadow-2xs backdrop-blur-md">
        <span className="h-2 w-2 rounded-full bg-[#0EA5E9]" />
        <span>Hydraulic Schematic</span>
        <span className="font-mono-num text-slate-400">
          · {bundle.dataset_summary.num_pressure_sensors} Loggers
        </span>
      </div>

      {/* Top-Right Compact Layer Toggle Pill */}
      <div className="absolute right-3.5 top-3.5 z-10 flex items-center gap-1 rounded-full border border-slate-200/85 bg-white/90 p-1 shadow-2xs backdrop-blur-md">
        <button
          type="button"
          onClick={() => setShowHalos((v) => !v)}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition',
            showHalos ? 'bg-[#0C2340] text-white' : 'text-slate-600 hover:text-slate-900'
          )}
          title="Toggle DMA sector halos"
        >
          <Layers className="h-3 w-3" />
          Zones
        </button>
        <button
          type="button"
          onClick={() => setShowSensorTags((v) => !v)}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition',
            showSensorTags ? 'bg-[#0C2340] text-white' : 'text-slate-600 hover:text-slate-900'
          )}
          title="Toggle live pressure tags"
        >
          <Tag className="h-3 w-3" />
          Heads
        </button>
      </div>

      <div
        ref={wrapRef}
        onWheel={handleWheel}
        onDoubleClick={() => zoomAt(1.28)}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('[data-hit="true"]')) return
          setDragging(true)
          dragOrigin.current = { px: e.clientX, py: e.clientY, tx: cam.tx, ty: cam.ty }
        }}
        onPointerMove={(e) => {
          if (!dragging) return
          setCam((prev) => ({
            ...prev,
            tx: dragOrigin.current.tx + (e.clientX - dragOrigin.current.px),
            ty: dragOrigin.current.ty + (e.clientY - dragOrigin.current.py),
          }))
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
        className={cn(
          'gis-canvas relative flex-1 select-none',
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        <svg className="h-full w-full" aria-label="Interactive municipal water pipe schematic">
          <defs>
            <radialGradient id="top1HeatHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#E11D48" stopOpacity="0.34" />
              <stop offset="52%" stopColor="#E11D48" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#E11D48" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="top2HeatHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#D97706" stopOpacity="0.28" />
              <stop offset="52%" stopColor="#D97706" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#D97706" stopOpacity="0" />
            </radialGradient>
          </defs>

          <g
            transform={`translate(${cam.tx.toFixed(1)}, ${cam.ty.toFixed(1)}) scale(${cam.scale.toFixed(4)})`}
            style={{
              transition: dragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* DMA District Boundary Polygons */}
            {showHalos &&
              zoneHulls.map((hull) => {
                const isSelected = hull.dmaId === activeZone
                const pal = ZONE_PALETTE[hull.dmaId] ?? ZONE_PALETTE['DMA-1']
                return (
                  <g key={hull.dmaId}>
                    <path
                      d={hull.pathD}
                      fill={isSelected ? pal.activeFill : pal.fill}
                      stroke={isSelected ? pal.activeStroke : pal.stroke}
                      strokeWidth={(isSelected ? 1.8 : 1.2) * inv}
                      strokeDasharray={isSelected ? undefined : `${6 * inv} ${4 * inv}`}
                      data-hit="true"
                      className="cursor-pointer transition-colors"
                      onClick={() => onSelectZone(hull.dmaId)}
                    />
                    <text
                      x={hull.labelX}
                      y={hull.labelY}
                      textAnchor="middle"
                      fill={isSelected ? '#0C2340' : '#64748B'}
                      fontSize={12.5 * inv}
                      fontWeight={700}
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      style={{ pointerEvents: 'none' }}
                    >
                      {hull.dmaId} · {hull.name}
                    </text>
                  </g>
                )
              })}

            {/* Soft Radial Heat Halos + Concentric Radar Ring Behind Suspect Branches */}
            {top2Callout && (
              <circle
                cx={top2Callout.x}
                cy={top2Callout.y}
                r={76 * inv}
                fill="url(#top2HeatHalo)"
                style={{ pointerEvents: 'none' }}
              />
            )}
            {top1Callout && (
              <g style={{ pointerEvents: 'none' }}>
                <circle
                  cx={top1Callout.x}
                  cy={top1Callout.y}
                  r={94 * inv}
                  fill="url(#top1HeatHalo)"
                />
                <circle
                  cx={top1Callout.x}
                  cy={top1Callout.y}
                  r={38 * inv}
                  fill="none"
                  stroke="#E11D48"
                  strokeWidth={2 * inv}
                  className="leak-radar-ring"
                />
              </g>
            )}

            {/* Layered Precision Conduits */}
            {pipes.map((p) => {
              const isSelectedZone = p.dmaId === activeZone
              const isTop1 =
                leakActive && isSelectedZone && top1AreaId !== '' && p.areaId === top1AreaId
              const isTop2 =
                leakActive && isSelectedZone && top2AreaId !== '' && p.areaId === top2AreaId
              const isHovered = hoveredPipeId === p.id
              const isActiveFlow =
                isSelectedZone &&
                (currentPhase === 'FILLING_SURGE' || currentPhase === 'PRESSURIZED')

              const diamScale = p.isFeeder ? 1.35 : p.diameterMm >= 120 ? 1.15 : 0.94
              const baseWidth =
                (isTop1
                  ? p.id === top1PipeId
                    ? 6.4
                    : 5
                  : isTop2
                    ? 4.6
                    : isSelectedZone
                      ? 3.8 * diamScale
                      : 2.3 * diamScale) * inv

              const innerColor = isTop1
                ? '#E11D48'
                : isTop2
                  ? '#D97706'
                  : isSelectedZone
                    ? currentPhase === 'OFF_EMPTY'
                      ? '#CBD5E1'
                      : '#0369A1'
                    : '#CBD5E1'

              return (
                <g
                  key={p.id}
                  data-hit="true"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredPipeId(p.id)}
                  onMouseLeave={() => setHoveredPipeId(null)}
                  onClick={() =>
                    onInspect({
                      kind: 'pipe',
                      id: p.id,
                      dmaId: p.dmaId,
                      areaId: p.areaId,
                      properties: p.props,
                    })
                  }
                >
                  <line
                    x1={p.x1}
                    y1={p.y1}
                    x2={p.x2}
                    y2={p.y2}
                    stroke="transparent"
                    strokeWidth={18 * inv}
                  />
                  {isActiveFlow && !isTop1 && !isTop2 && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke="#38BDF8"
                      strokeWidth={baseWidth + 5.5 * inv}
                      strokeOpacity={0.2}
                      strokeLinecap="round"
                    />
                  )}
                  {isTop1 && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke="#E11D48"
                      strokeWidth={13 * inv}
                      strokeOpacity={0.22}
                      strokeLinecap="round"
                    />
                  )}
                  {isTop2 && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke="#D97706"
                      strokeWidth={10 * inv}
                      strokeOpacity={0.18}
                      strokeLinecap="round"
                    />
                  )}
                  {/* Architectural white conduit casing */}
                  <line
                    x1={p.x1}
                    y1={p.y1}
                    x2={p.x2}
                    y2={p.y2}
                    stroke="#FFFFFF"
                    strokeWidth={baseWidth + 2.4 * inv}
                    strokeLinecap="round"
                    strokeOpacity={isSelectedZone ? 0.94 : 0.6}
                  />
                  {/* Main inner pipe stroke */}
                  <line
                    x1={p.x1}
                    y1={p.y1}
                    x2={p.x2}
                    y2={p.y2}
                    stroke={isHovered ? '#0C2340' : innerColor}
                    strokeWidth={isHovered ? baseWidth * 1.32 : baseWidth}
                    strokeOpacity={isSelectedZone ? 0.98 : 0.72}
                    strokeLinecap="round"
                  />
                  {/* Animated directional flow pulses */}
                  {isActiveFlow && !p.isFeeder && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke={
                        isTop1
                          ? '#FFE4E6'
                          : isTop2
                            ? '#FEF3C7'
                            : currentPhase === 'FILLING_SURGE'
                              ? '#FEF3C7'
                              : '#BAE6FD'
                      }
                      strokeWidth={1.8 * inv}
                      strokeLinecap="round"
                      className={flowAnimClass}
                    />
                  )}
                </g>
              )
            })}

            {/* Valves, 12 Sparse Pressure Loggers & Unmonitored Junctions */}
            {nodes.map((n) => {
              const isSelectedZone = n.dmaId === activeZone
              const pDrop = sensorDrops[n.id] ?? 0
              const isHovered = hoveredNodeId === n.id

              if (n.isInlet) {
                const sz = 12.5 * inv
                return (
                  <g
                    key={n.id}
                    data-hit="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNodeId(n.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() =>
                      onInspect({
                        kind: 'node',
                        id: n.id,
                        dmaId: n.dmaId,
                        properties: { ...n.props, live_pressure_m: currentInletP },
                      })
                    }
                  >
                    <g transform={`translate(${n.x}, ${n.y}) rotate(45)`}>
                      <rect
                        x={-sz / 2}
                        y={-sz / 2}
                        width={sz}
                        height={sz}
                        rx={3 * inv}
                        fill={isSelectedZone ? '#0C2340' : '#94A3B8'}
                        stroke="#FFFFFF"
                        strokeWidth={2 * inv}
                      />
                    </g>
                    <text
                      x={n.x}
                      y={n.y - 12 * inv}
                      textAnchor="middle"
                      fill={isSelectedZone ? '#0C2340' : '#64748B'}
                      fontSize={10.5 * inv}
                      fontWeight={700}
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      PRV
                    </text>
                  </g>
                )
              }

              if (n.isSensor) {
                const ringColor =
                  leakActive && isSelectedZone && pDrop >= 0.75
                    ? '#E11D48'
                    : leakActive && isSelectedZone && pDrop >= 0.35
                      ? '#D97706'
                      : '#0369A1'
                const rOuter = (isSelectedZone ? (isHovered ? 10.5 : 8.2) : 5.5) * inv
                const estP = n.isTail
                  ? currentTailP
                  : Math.max(0, currentInletP - (3.2 + Math.max(0, pDrop)))
                return (
                  <g
                    key={n.id}
                    data-hit="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNodeId(n.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() =>
                      onInspect({
                        kind: 'node',
                        id: n.id,
                        dmaId: n.dmaId,
                        properties: {
                          ...n.props,
                          live_pressure_m:
                            currentPhase === 'OFF_EMPTY' ? 0 : Number(estP.toFixed(1)),
                          pressure_drop_m: pDrop,
                        },
                      })
                    }
                  >
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={rOuter}
                      fill="#FFFFFF"
                      stroke={ringColor}
                      strokeWidth={2.6 * inv}
                      strokeOpacity={isSelectedZone ? 1 : 0.55}
                    />
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={3.2 * inv}
                      fill={ringColor}
                      fillOpacity={isSelectedZone ? 1 : 0.55}
                    />
                    {isSelectedZone && (isHovered || (showSensorTags && n.isTail)) && (
                      <g transform={`translate(${n.x + 12 * inv}, ${n.y - 7 * inv})`}>
                        <rect
                          x={0}
                          y={-12 * inv}
                          width={88 * inv}
                          height={21 * inv}
                          rx={10.5 * inv}
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                          strokeWidth={1.2 * inv}
                        />
                        <text
                          x={9 * inv}
                          y={2 * inv}
                          fill="#0C2340"
                          fontSize={10.5 * inv}
                          fontWeight={600}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {n.isTail ? 'Tail' : n.id.split('_')[1]} ·{' '}
                          {currentPhase === 'OFF_EMPTY' ? '0.0m' : `${estP.toFixed(1)}m`}
                        </text>
                      </g>
                    )}
                  </g>
                )
              }

              return (
                <circle
                  key={n.id}
                  cx={n.x}
                  cy={n.y}
                  r={(isHovered ? 5.5 : 3.4) * inv}
                  fill={isHovered ? '#0C2340' : isSelectedZone ? '#64748B' : '#CBD5E1'}
                  stroke="#FFFFFF"
                  strokeWidth={1.2 * inv}
                  data-hit="true"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredNodeId(n.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onClick={() =>
                    onInspect({
                      kind: 'node',
                      id: n.id,
                      dmaId: n.dmaId,
                      properties: n.props,
                    })
                  }
                />
              )
            })}

            {/* Crisp Ranked Suspect Pill Callouts */}
            {top1Callout && (
              <g
                transform={`translate(${top1Callout.x}, ${top1Callout.y - 26 * inv})`}
                style={{ pointerEvents: 'none' }}
              >
                <rect
                  x={-75 * inv}
                  y={-12.5 * inv}
                  width={150 * inv}
                  height={23 * inv}
                  rx={11.5 * inv}
                  fill="#E11D48"
                  stroke="#FFFFFF"
                  strokeWidth={1.6 * inv}
                />
                <text
                  x={0}
                  y={2.8 * inv}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize={10.5 * inv}
                  fontWeight={700}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  #1 · {top1Callout.label.replace(' Sector', '')}
                </text>
              </g>
            )}

            {top2Callout && (
              <g
                transform={`translate(${top2Callout.x}, ${top2Callout.y + 24 * inv})`}
                style={{ pointerEvents: 'none' }}
              >
                <rect
                  x={-71 * inv}
                  y={-11.5 * inv}
                  width={142 * inv}
                  height={21 * inv}
                  rx={10.5 * inv}
                  fill="#FFFBEB"
                  stroke="#D97706"
                  strokeWidth={1.4 * inv}
                />
                <text
                  x={0}
                  y={2.5 * inv}
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize={10.5 * inv}
                  fontWeight={700}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  #2 · {top2Callout.label.replace(' Sector', '')}
                </text>
              </g>
            )}
          </g>
        </svg>

        {/* Bottom-Left Frosted Legend Pill */}
        <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-10 flex flex-wrap items-center gap-x-3.5 gap-y-1 rounded-full border border-slate-200/85 bg-white/92 px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-2xs backdrop-blur-md">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rotate-45 bg-[#0C2340]" />
            PRV
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#0369A1] bg-white" />
            Logger
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-3.5 rounded-full bg-[#0369A1]" />
            Flow
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-3.5 rounded-full bg-[#E11D48]" />
            #1 Leak
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-3.5 rounded-full bg-[#D97706]" />
            #2 Next
          </span>
        </div>

        {/* Bottom-Right Frosted Zoom & Fit Controls */}
        <div className="absolute bottom-3.5 right-3.5 z-10 flex items-center gap-0.5 rounded-full border border-slate-200/85 bg-white/92 p-1 shadow-2xs backdrop-blur-md">
          <button
            type="button"
            onClick={() => zoomAt(1.25)}
            className="rounded-full p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-[#0C2340]"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomAt(0.8)}
            className="rounded-full p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-[#0C2340]"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <div className="mx-0.5 h-3.5 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => fitToScope(zoneScope)}
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-[#0C2340] transition hover:bg-sky-50 hover:text-[#0369A1]"
            title="Fit active zone"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Fit
          </button>
        </div>
      </div>
    </div>
  )
}
