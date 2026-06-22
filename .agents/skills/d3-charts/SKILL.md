---
name: d3-charts
description: d3 v7 + chart.js v4 for charts in apps/web. Use when building a custom data visualization with d3 scales/axes/transitions, integrating chart.js in a React 19 component, making charts responsive with ResizeObserver, or SSR-safe loading of chart libs. The project uses both libraries: d3 for custom report charts, chart.js for dashboards.
license: MIT
metadata:
  author: d3 + chartjs
  version: "1.0"
---

# d3 + chart.js

The project has both `d3@7.9` and `chart.js@4.4` in `apps/web`. Pick the right tool:

- **chart.js** — fast to ship, good defaults, recommended for dashboards and standard chart types.
- **d3** — full control, custom layouts, when chart.js can't do it.

## chart.js in React 19 (canonical)

```tsx
'use client'
import { Line } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend } from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend)

export function TrendChart({ points }: { points: { date: string; value: number }[] }) {
  return (
    <Line
      data={{
        labels: points.map((p) => p.date),
        datasets: [{ label: 'Trend', data: points.map((p) => p.value), tension: 0.3 }],
      }}
      options={{ responsive: true, maintainAspectRatio: false }}
    />
  )
}
```

Always register only the components you need — keeps the bundle small.

## d3 — Custom Report Charts

```tsx
'use client'
import { useEffect, useRef } from 'react'
import * as d3 from 'd3'

export function BarChart({ data }: { data: { label: string; value: number }[] }) {
  const ref = useRef<SVGSVGElement>(null)

  useEffect(() => {
    if (!ref.current) return
    const width = 600
    const height = 300
    const margin = { top: 20, right: 20, bottom: 30, left: 40 }

    const x = d3.scaleBand().domain(data.map((d) => d.label)).range([margin.left, width - margin.right]).padding(0.1)
    const y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.value) ?? 0]).nice().range([height - margin.bottom, margin.top])

    const svg = d3.select(ref.current).attr('viewBox', `0 0 ${width} ${height}`)
    svg.selectAll('*').remove() // re-render safety
    svg.append('g').attr('transform', `translate(0,${height - margin.bottom})`).call(d3.axisBottom(x))
    svg.append('g').attr('transform', `translate(${margin.left},0)`).call(d3.axisLeft(y))
    svg.append('g')
      .selectAll('rect')
      .data(data)
      .join('rect')
      .attr('x', (d) => x(d.label)!)
      .attr('y', (d) => y(d.value))
      .attr('width', x.bandwidth())
      .attr('height', (d) => y(0) - y(d.value))
      .attr('fill', 'currentColor')
  }, [data])

  return <svg ref={ref} className="w-full h-auto" />
}
```

## Responsive Charts

For chart.js, use `responsive: true, maintainAspectRatio: false` and a wrapping `<div>` with explicit height.

For d3, use `ResizeObserver` instead of fixed `width`:

```tsx
useEffect(() => {
  const ro = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width
    drawChart(width, 300)
  })
  ro.observe(containerRef.current!)
  return () => ro.disconnect()
}, [])
```

## SSR Caveat

Both libs touch `window` at import time. Import inside the component or use `next/dynamic`:

```tsx
const TrendChart = dynamic(() => import('./trend-chart').then((m) => m.TrendChart), { ssr: false })
```

## Accessibility

- Always set `aria-label` on the wrapping element.
- For chart.js, enable `plugins.legend.display` and `plugins.tooltip` (default).
- For d3, add `<title>` children inside the SVG, or render a hidden `<table>` with the same data for screen readers.

## Anti-Patterns

1. **Importing all of d3** — `import * as d3 from 'd3'` is fine for server, but for client bundle use `import { scaleLinear } from 'd3-scale'`.
2. **Forgetting to clear the SVG** — `svg.selectAll('*').remove()` before re-draw.
3. **Hardcoded `width` / `height`** — use `viewBox` + responsive parent.
4. **`maintainAspectRatio: true`** with a fluid parent — pick one.
5. **No `key` prop on `<Line data={...}>`** — chart.js won't re-init animations.

## Reference

- https://d3js.org
- https://www.chartjs.org/docs/latest
- Project: `apps/web/src/components/charts/`, `apps/web/src/components/reports/`
