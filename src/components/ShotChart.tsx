import { useState, type PointerEvent } from 'react'
import { steps } from '../lib/chart'
import { average } from '../lib/format'

export type Shot = { setting: number; time: number; dose: number | null }

type Props = {
  shots: Shot[] // one bean on one grinder
  coarserIsHigher: boolean | null // which way the dial goes; null = not known yet
  precision: number // decimals the grinder's settings are logged in
}

// Drawing size in SVG units. The SVG scales to the page width, so these are proportions, not pixels.
const W = 340
const H = 220
const PAD = { top: 16, right: 12, bottom: 36, left: 36 }
const REACH = 24 // how far from a point a tap still counts

// Every shot as it was logged: brew time against grind setting, one dot per shot, never
// scaled. The line runs through the average time at each setting. Tap a dot for its dose. Hand-drawn SVG: no chart library.
export default function ShotChart({ shots, coarserIsHigher, precision }: Props) {
  const [active, setActive] = useState<string | null>(null) // key of the dot that shows its label
  if (shots.length === 0) return null

  // Shots with the same setting and time land on the same spot, so they share a dot that lists every dose.
  const dots = new Map<string, { setting: number; time: number; doses: number[] }>()
  for (const s of shots) {
    const key = `${s.setting}/${s.time}`
    const dot = dots.get(key) ?? { setting: s.setting, time: s.time, doses: [] }
    if (s.dose != null && !dot.doses.includes(s.dose)) dot.doses.push(s.dose)
    dots.set(key, dot)
  }

  // The line: one point per setting, at the average of its logged times. Joining every dot instead
  // would zigzag up and down wherever a setting has several shots.
  const line = [...new Set(shots.map((s) => s.setting))]
    .sort((a, b) => a - b)
    .map((setting) => ({ setting, time: average(shots.filter((s) => s.setting === setting).map((s) => s.time))! }))

  // Scales: setting -> x, seconds -> y (slower shots higher up). A little air at both ends of x.
  const settings = shots.map((s) => s.setting)
  const times = shots.map((s) => s.time)
  const xMin = Math.min(...settings) - 0.3
  const xMax = Math.max(...settings) + 0.3
  const yStep = Math.max(...times) - Math.min(...times) > 60 ? 20 : 10
  const yMin = Math.floor(Math.min(...times) / yStep) * yStep
  const yMax = Math.max(Math.ceil(Math.max(...times) / yStep) * yStep, yMin + yStep)
  const x = (s: number) => PAD.left + ((s - xMin) / (xMax - xMin)) * (W - PAD.left - PAD.right)
  const y = (t: number) => PAD.top + ((yMax - t) / (yMax - yMin)) * (H - PAD.top - PAD.bottom)

  // Never finer ticks than the settings are logged in: a grinder logged in whole steps has no halves.
  const range = xMax - xMin
  const xStep = range > 12 ? 5 : range > 6 ? 2 : range > 5 || precision === 0 ? 1 : 0.5
  const xTicks = steps(Math.ceil(xMin / xStep) * xStep, xMax, xStep)

  // The dot closest to the pointer, or null when none is within reach. Dots can sit close together,
  // so "closest" is easier to hit with a finger than separate, overlapping touch areas.
  function closest(e: { currentTarget: SVGSVGElement; clientX: number; clientY: number }): string | null {
    const box = e.currentTarget.getBoundingClientRect()
    const scale = W / box.width // screen pixels -> SVG units
    const px = (e.clientX - box.left) * scale
    const py = (e.clientY - box.top) * scale
    let best: string | null = null
    let bestDistance = REACH
    for (const [key, d] of dots) {
      const distance = Math.hypot(x(d.setting) - px, y(d.time) - py)
      if (distance < bestDistance) [best, bestDistance] = [key, distance]
    }
    return best
  }

  // Mouse: follow the pointer. Touch: a tap shows the label, and it stays until the next tap.
  const hover = (e: PointerEvent<SVGSVGElement>) => e.pointerType === 'mouse' && setActive(closest(e))
  const leave = (e: PointerEvent) => e.pointerType === 'mouse' && setActive(null)

  const shown = active !== null ? dots.get(active) : undefined
  const dose = shown?.doses.length ? `${shown.doses.join(' / ')} g` : 'no dose'

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full cursor-pointer"
      role="img"
      aria-label="Brew time by grind setting, one dot per shot"
      onPointerMove={hover}
      onPointerLeave={leave}
      onClick={(e) => setActive(closest(e))}
    >
      {/* Grid and axes: hairlines, quiet. */}
      {steps(yMin, yMax, yStep).map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} />
          <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="num fill-muted text-[10px]">{t} s</text>
        </g>
      ))}
      {xTicks.map((s) => (
        <text key={s} x={x(s)} y={H - PAD.bottom + 14} textAnchor="middle" className="num fill-muted text-[10px]">{s}</text>
      ))}
      {coarserIsHigher !== null && (
        <>
          <text x={PAD.left} y={H - 4} className="fill-muted text-[10px]">{coarserIsHigher ? 'Finer' : 'Coarser'}</text>
          <text x={W - PAD.right} y={H - 4} textAnchor="end" className="fill-muted text-[10px]">{coarserIsHigher ? 'Coarser' : 'Finer'}</text>
        </>
      )}

      <polyline
        points={line.map((p) => `${x(p.setting)},${y(p.time)}`).join(' ')}
        fill="none"
        className="stroke-crema opacity-60"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {[...dots].map(([key, d]) => (
        <circle key={key} cx={x(d.setting)} cy={y(d.time)} r={4.5} className="fill-crema stroke-bg" strokeWidth={1.5} />
      ))}

      {/* The chosen dot, drawn again on top and larger, with its label. paint-order draws a
          background-coloured outline under the text. Near the top edge the label goes below the dot. */}
      {shown && (
        <>
          <circle cx={x(shown.setting)} cy={y(shown.time)} r={6} className="fill-crema stroke-ink" strokeWidth={2} />
          <text
            x={x(shown.setting)}
            y={y(shown.time) + (y(shown.time) < 32 ? 22 : -12)}
            textAnchor={x(shown.setting) < W * 0.3 ? 'start' : x(shown.setting) > W * 0.7 ? 'end' : 'middle'}
            className="num fill-ink stroke-bg text-sm"
            strokeWidth={4}
            paintOrder="stroke"
          >
            {shown.setting}: {shown.time} s, {dose}
          </text>
        </>
      )}
    </svg>
  )
}
