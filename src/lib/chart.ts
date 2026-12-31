// Axis ticks: from, from + step, ... up to and including to (rounded, so 0.1 steps don't drift).
export function steps(from: number, to: number, step: number): number[] {
  const out: number[] = []
  for (let v = from; v <= to + 1e-9; v += step) out.push(Math.round(v * 100) / 100)
  return out
}
