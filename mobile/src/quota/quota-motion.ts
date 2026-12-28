import type { QuotaBurnHeat } from './quota-model'

export function burnCycles(heat: QuotaBurnHeat, active: boolean, reducedMotion: boolean) {
  if (active && !reducedMotion) {
    if (heat === 'critical') {
      return { shimmer: 1400, heartbeat: 1800 }
    }
    if (heat === 'hot') {
      return { shimmer: 3200, heartbeat: 0 }
    }
  }
  return { shimmer: 0, heartbeat: 0 }
}

export function pillMotion(reducedMotion: boolean) {
  return {
    initial: reducedMotion ? 1 : 0,
    enterMs: reducedMotion ? 0 : 180,
    riseMs: reducedMotion ? 0 : 220
  }
}

export function pillFrame(progress: number) {
  'worklet'
  return {
    opacity: progress,
    transform: [{ translateY: 6 * progress - 6 }, { scale: 0.97 + 0.03 * progress }]
  }
}
