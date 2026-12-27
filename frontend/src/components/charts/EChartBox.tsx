import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

interface EChartBoxProps {
  option: echarts.EChartsOption
  height?: number | string
  className?: string
  onPointClick?: (params: unknown) => void
}

/**
 * Responsive HiDPI Apache ECharts container with ResizeObserver and reduced-motion awareness.
 * Strictly constrained to `min-w-0 max-w-full overflow-hidden` to prevent mobile horizontal overflow.
 */
export function EChartBox({
  option,
  height = 280,
  className = '',
  onPointClick,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const instance = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
    })
    chartRef.current = instance

    const observer = new ResizeObserver(() => {
      instance.resize()
    })
    observer.observe(el)

    return () => {
      observer.disconnect()
      instance.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const instance = chartRef.current
    if (!instance) return
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    instance.setOption(
      reduced ? { ...option, animation: false } : option,
      { notMerge: true, lazyUpdate: true }
    )
  }, [option])

  useEffect(() => {
    const instance = chartRef.current
    if (!instance || !onPointClick) return
    instance.on('click', onPointClick)
    return () => {
      instance.off('click', onPointClick)
    }
  }, [onPointClick])

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      className={`min-w-0 w-full max-w-full overflow-hidden ${className}`}
    />
  )
}
