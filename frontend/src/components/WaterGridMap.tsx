import { useEffect, useMemo, useRef, useState } from 'react'
import { LocateFixed, Minus, Plus } from 'lucide-react'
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
  selectedAssetId?: string | null
  currentPhase: HydraulicPhase
  leakActive: boolean
  top1AreaId: string
  top2AreaId: string
  top1PipeId: string
  top2PipeId: string
  sensorDrops: Record<string, number>
  currentInletP: number
  currentTailP: number
  heightClassName?: string
  headerExtra?: React.ReactNode
}

interface Pt {
  x: number
  y: number
}

const ZONE_STYLE: Record<
  string,
  { fill: string; activeFill: string; stroke: string; activeStroke: string }
> = {
  'DMA-1': {
    fill: 'rgba(224, 242, 254, 0.34)',
    activeFill: 'rgba(224, 242, 254, 0.56)',
    stroke: '#CBD5E1',
    activeStroke: '#0369A1',
  },
  'DMA-2': {
    fill: 'rgba(207, 250, 254, 0.32)',
    activeFill: 'rgba(207, 250, 254, 0.52)',
    stroke: '#CBD5E1',
    activeStroke: '#0891B2',
  },
  'DMA-3': {
    fill: 'rgba(241, 245, 249, 0.58)',
    activeFill: 'rgba(224, 242, 254, 0.45)',
    stroke: '#CBD5E1',
    activeStroke: '#0284C7',
  },
}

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
  selectedAssetId,
  currentPhase,
  leakActive,
  top1AreaId,
  top2AreaId,
  top1PipeId,
  top2PipeId,
  sensorDrops,
  currentInletP,
  currentTailP,
  heightClassName = 'h-[430px] sm:h-[490px]',
  headerExtra,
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
      const expanded = expandHull(convexHull(pts), 72)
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
  const [cam, setCam] = useState({ tx: 0, ty: 0, scale: 0.45 })
  const [dragging, setDragging] = useState(false)
  const dragOrigin = useRef({ px: 0, py: 0, tx: 0, ty: 0 })
  const [hoveredPipeId, setHoveredPipeId] = useState<string | null>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)

  // Explicit 4-layer map controls
  const [showZones, setShowZones] = useState(true)
  const [showFlow, setShowFlow] = useState(true)
  const [showSensors, setShowSensors] = useState(true)
  const [showLabels, setShowLabels] = useState(true)

  const fitToScope = (target: ZoneScope) => {
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width < 60 || rect.height < 60) return

    const scopedNodes = target === 'ALL' ? nodes : nodes.filter((n) => n.dmaId === target)
    if (scopedNodes.length === 0) return

    const padX = target === 'ALL' ? 140 : 145
    const padY = target === 'ALL' ? 120 : 125
    const minX = Math.min(...scopedNodes.map((n) => n.x)) - padX
    const maxX = Math.max(...scopedNodes.map((n) => n.x)) + padX
    const minY = Math.min(...scopedNodes.map((n) => n.y)) - padY - 22
    const maxY = Math.max(...scopedNodes.map((n) => n.y)) + padY + 18

    const worldW = Math.max(maxX - minX, 240)
    const worldH = Math.max(maxY - minY, 240)
    const scale = Math.min((rect.width - 28) / worldW, (rect.height - 28) / worldH)
    const cx = 0.5 * (minX + maxX)
    const cy = 0.5 * (minY + maxY)
    setCam({
      scale: Math.max(0.12, Math.min(2.5, scale)),
      tx: rect.width * 0.5 - cx * scale,
      ty: rect.height * 0.5 - cy * scale,
    })
  }

  useEffect(() => {
    // Fit on mount and whenever container resizes or scope changes
    const raf = window.requestAnimationFrame(() => fitToScope(zoneScope))
    const el = wrapRef.current
    if (!el) return () => window.cancelAnimationFrame(raf)
    const ro = new ResizeObserver(() => fitToScope(zoneScope))
    ro.observe(el)
    return () => {
      window.cancelAnimationFrame(raf)
      ro.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneScope, nodes])

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const ox = cx ?? rect.width / 2
    const oy = cy ?? rect.height / 2
    setCam((prev) => {
      const nextScale = Math.max(0.12, Math.min(3.5, prev.scale * factor))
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
    !showFlow
      ? ''
      : currentPhase === 'FILLING_SURGE'
        ? 'flow-dash-surge'
        : currentPhase === 'PRESSURIZED'
          ? 'flow-dash-steady'
          : ''

  const inv = 1 / Math.max(cam.scale, 0.12)

  return (
    <div className="panel flex min-w-0 flex-col overflow-hidden">
      {/* Structured Map Header Bar — Clean Layer Toggles, Zero Overlap on Mobile */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-bold text-[#0B1F3A]">
            Network Schematic
          </span>
          <span className="hidden font-mono-num text-xs text-[#64748B] sm:inline">
            · {bundle.dataset_summary.num_dmas} DMAs · {bundle.dataset_summary.num_pressure_sensors}/
            {bundle.dataset_summary.num_demand_junctions} sensors
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'Zones', active: showZones, toggle: () => setShowZones((v) => !v) },
            { key: 'Flow', active: showFlow, toggle: () => setShowFlow((v) => !v) },
            { key: 'Sensors', active: showSensors, toggle: () => setShowSensors((v) => !v) },
            { key: 'Labels', active: showLabels, toggle: () => setShowLabels((v) => !v) },
          ].map((layer) => (
            <button
              key={layer.key}
              type="button"
              aria-pressed={layer.active}
              onClick={layer.toggle}
              className={cn(
                'rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                layer.active
                  ? 'border-[#0369A1] bg-[#E0F2FE] text-[#0369A1]'
                  : 'border-[#CBD5E1] bg-white text-[#64748B] hover:text-[#0B1F3A]'
              )}
            >
              {layer.key}
            </button>
          ))}
          {headerExtra}
        </div>
      </div>

      {/* Interactive Pan/Zoom Vector SVG Canvas */}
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
          'gis-schematic-canvas relative w-full select-none overflow-hidden',
          heightClassName,
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        <svg
          className="block h-full w-full"
          role="img"
          aria-label="Interactive municipal water network topology map"
        >
          <g
            transform={`translate(${cam.tx.toFixed(1)}, ${cam.ty.toFixed(1)}) scale(${cam.scale.toFixed(4)})`}
          >
            {/* DMA Boundary Polygons */}
            {showZones &&
              zoneHulls.map((hull) => {
                const isSelected = hull.dmaId === activeZone
                const st = ZONE_STYLE[hull.dmaId] ?? ZONE_STYLE['DMA-1']
                return (
                  <g key={hull.dmaId}>
                    <path
                      d={hull.pathD}
                      fill={isSelected ? st.activeFill : st.fill}
                      stroke={isSelected ? st.activeStroke : st.stroke}
                      strokeWidth={(isSelected ? 1.8 : 1.2) * inv}
                      strokeDasharray={isSelected ? undefined : `${6 * inv} ${4 * inv}`}
                      data-hit="true"
                      className="cursor-pointer"
                      onClick={() => onSelectZone(hull.dmaId)}
                    />
                    {showLabels && (
                      <text
                        x={hull.labelX}
                        y={hull.labelY}
                        textAnchor="middle"
                        fill={isSelected ? '#0B1F3A' : '#64748B'}
                        fontSize={12.5 * inv}
                        fontWeight={700}
                        fontFamily="Inter, sans-serif"
                        style={{ pointerEvents: 'none' }}
                      >
                        {hull.dmaId} · {hull.name}
                      </text>
                    )}
                  </g>
                )
              })}

            {/* Pipe Segments */}
            {pipes.map((p) => {
              const isSelectedZone = p.dmaId === activeZone
              const isTop1 =
                leakActive && isSelectedZone && top1AreaId !== '' && p.areaId === top1AreaId
              const isTop2 =
                leakActive && isSelectedZone && top2AreaId !== '' && p.areaId === top2AreaId
              const isHovered = hoveredPipeId === p.id
              const isPicked = selectedAssetId === p.id
              const isActiveFlow =
                isSelectedZone &&
                (currentPhase === 'FILLING_SURGE' || currentPhase === 'PRESSURIZED')

              const diamScale = p.isFeeder ? 1.3 : p.diameterMm >= 120 ? 1.12 : 0.92
              const baseWidth =
                (isTop1
                  ? p.id === top1PipeId
                    ? 6
                    : 4.8
                  : isTop2
                    ? 4.4
                    : isSelectedZone
                      ? 3.6 * diamScale
                      : 2.2 * diamScale) * inv

              const innerColor = isTop1
                ? '#DC2626'
                : isTop2
                  ? '#D97706'
                  : isSelectedZone
                    ? currentPhase === 'OFF_EMPTY'
                      ? '#94A3B8'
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
                  {isTop1 && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke="#DC2626"
                      strokeWidth={13 * inv}
                      strokeLinecap="round"
                      className="leak-highlight-pulse"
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
                      strokeOpacity={0.2}
                      strokeLinecap="round"
                    />
                  )}
                  {isPicked && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke="#0B1F3A"
                      strokeWidth={baseWidth + 5 * inv}
                      strokeOpacity={0.28}
                      strokeLinecap="round"
                    />
                  )}
                  <line
                    x1={p.x1}
                    y1={p.y1}
                    x2={p.x2}
                    y2={p.y2}
                    stroke="#FFFFFF"
                    strokeWidth={baseWidth + 2.2 * inv}
                    strokeLinecap="round"
                    strokeOpacity={isSelectedZone ? 0.94 : 0.6}
                  />
                  <line
                    x1={p.x1}
                    y1={p.y1}
                    x2={p.x2}
                    y2={p.y2}
                    stroke={isHovered || isPicked ? '#0B1F3A' : innerColor}
                    strokeWidth={isHovered || isPicked ? baseWidth * 1.28 : baseWidth}
                    strokeOpacity={isSelectedZone ? 0.98 : 0.72}
                    strokeLinecap="round"
                  />
                  {showFlow && isActiveFlow && !p.isFeeder && (
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke={
                        isTop1
                          ? '#FEE2E2'
                          : isTop2
                            ? '#FEF3C7'
                            : currentPhase === 'FILLING_SURGE'
                              ? '#FEF3C7'
                              : '#BAE6FD'
                      }
                      strokeWidth={1.7 * inv}
                      strokeLinecap="round"
                      className={flowAnimClass}
                    />
                  )}
                </g>
              )
            })}

            {/* Valves, Sparse Pressure Loggers, and Unmonitored Junctions */}
            {nodes.map((n) => {
              const isSelectedZone = n.dmaId === activeZone
              const pDrop = sensorDrops[n.id] ?? 0
              const isHovered = hoveredNodeId === n.id
              const isPicked = selectedAssetId === n.id

              if (n.isInlet) {
                const sz = 11.5 * inv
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
                        rx={2.5 * inv}
                        fill={isSelectedZone ? '#0B1F3A' : '#94A3B8'}
                        stroke="#FFFFFF"
                        strokeWidth={2 * inv}
                      />
                    </g>
                    {showLabels && isSelectedZone && zoneScope !== 'ALL' && (
                      <g transform={`translate(${n.x}, ${n.y - 22 * inv})`} style={{ pointerEvents: 'none' }}>
                        <rect
                          x={-20 * inv}
                          y={-9 * inv}
                          width={40 * inv}
                          height={16 * inv}
                          rx={4 * inv}
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                          strokeWidth={1 * inv}
                        />
                        <text
                          x={0}
                          y={2.5 * inv}
                          textAnchor="middle"
                          fill="#0B1F3A"
                          fontSize={10 * inv}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          PRV
                        </text>
                      </g>
                    )}
                  </g>
                )
              }

              if (n.isSensor && showSensors) {
                const ringColor =
                  leakActive && isSelectedZone && pDrop >= 0.75
                    ? '#DC2626'
                    : leakActive && isSelectedZone && pDrop >= 0.35
                      ? '#D97706'
                      : '#0369A1'
                const rOuter = (isSelectedZone ? (isHovered || isPicked ? 10 : 7.8) : 5.2) * inv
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
                      stroke={isPicked ? '#0B1F3A' : ringColor}
                      strokeWidth={2.5 * inv}
                      strokeOpacity={isSelectedZone ? 1 : 0.55}
                    />
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={3 * inv}
                      fill={ringColor}
                      fillOpacity={isSelectedZone ? 1 : 0.55}
                    />
                    {isSelectedZone && (isHovered || (showLabels && n.isTail)) && (
                      <g
                        transform={`translate(${n.x - 42 * inv}, ${n.y + 18 * inv})`}
                        style={{ pointerEvents: 'none' }}
                      >
                        <rect
                          x={0}
                          y={-9 * inv}
                          width={84 * inv}
                          height={18 * inv}
                          rx={5 * inv}
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                          strokeWidth={1.1 * inv}
                        />
                        <text
                          x={42 * inv}
                          y={3 * inv}
                          textAnchor="middle"
                          fill="#0B1F3A"
                          fontSize={10 * inv}
                          fontWeight={600}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {n.isTail ? 'Tail' : n.id.split('_')[1]} {currentPhase === 'OFF_EMPTY' ? '0.0m' : `${estP.toFixed(1)}m`}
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
                  r={(isHovered || isPicked ? 5.2 : 3.2) * inv}
                  fill={isHovered || isPicked ? '#0B1F3A' : isSelectedZone ? '#64748B' : '#CBD5E1'}
                  stroke="#FFFFFF"
                  strokeWidth={1.1 * inv}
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

            {/* Ranked Leak Sector Callouts (readable, non-overlapping) */}
            {showLabels && top1Callout && (
              <g
                transform={`translate(${top1Callout.x}, ${top1Callout.y - 24 * inv})`}
                style={{ pointerEvents: 'none' }}
              >
                <rect
                  x={-72 * inv}
                  y={-11.5 * inv}
                  width={144 * inv}
                  height={21 * inv}
                  rx={6 * inv}
                  fill="#B91C1C"
                  stroke="#FFFFFF"
                  strokeWidth={1.5 * inv}
                />
                <text
                  x={0}
                  y={2.5 * inv}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize={10.5 * inv}
                  fontWeight={700}
                  fontFamily="Inter, sans-serif"
                >
                  #1 · {top1Callout.label.replace(' Sector', '')}
                </text>
              </g>
            )}

            {showLabels && top2Callout && (
              <g
                transform={`translate(${top2Callout.x}, ${top2Callout.y + 22 * inv})`}
                style={{ pointerEvents: 'none' }}
              >
                <rect
                  x={-68 * inv}
                  y={-10.5 * inv}
                  width={136 * inv}
                  height={19.5 * inv}
                  rx={6 * inv}
                  fill="#FFFBEB"
                  stroke="#D97706"
                  strokeWidth={1.3 * inv}
                />
                <text
                  x={0}
                  y={2.5 * inv}
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize={10 * inv}
                  fontWeight={700}
                  fontFamily="Inter, sans-serif"
                >
                  #2 · {top2Callout.label.replace(' Sector', '')}
                </text>
              </g>
            )}
          </g>
        </svg>
      </div>

      {/* Structured Map Footer Bar — Legend + Pan/Zoom Controls (never collides on mobile) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#475569]">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rotate-45 bg-[#0B1F3A]" />
            PRV
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#0369A1] bg-white" />
            Logger
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1 w-3 rounded bg-[#0369A1]" />
            Flow
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1 w-3 rounded bg-[#DC2626]" />
            #1 Leak
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1 w-3 rounded bg-[#D97706]" />
            #2 Suspect
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoomAt(1.25)}
            className="rounded border border-[#CBD5E1] bg-white p-1 text-[#334155] transition-colors hover:bg-[#F1F5F9]"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomAt(0.8)}
            className="rounded border border-[#CBD5E1] bg-white p-1 text-[#334155] transition-colors hover:bg-[#F1F5F9]"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitToScope(zoneScope)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#0369A1] transition-colors hover:bg-[#F0F9FF]"
            title="Fit selected zone"
          >
            <LocateFixed className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>
    </div>
  )
}
