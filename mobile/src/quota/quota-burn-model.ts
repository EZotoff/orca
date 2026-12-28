export type QuotaBurnHeat = 'idle' | 'cruise' | 'hot' | 'critical'

export type QuotaWindowBurn = {
  /** Post-reset clamped change in usedPercent over lookbackMinutes (>0 drained, <0 rolling recovery). */
  deltaLookbackPct: number
  /** 30 for 5h/window; 1440 (24h) for weekly and monthly/30d. */
  lookbackMinutes: number
  /** Short-horizon (~18m OLS, post-reset clamped) burn velocity in %/hour. */
  ratePerHourPct: number
  /** Normalized pace ratio (>1 = above sustainable pace; null when <=0 or unavailable). */
  paceRatio: number | null
  /** Projected epoch ms when remaining fuel hits 0% at ratePerHourPct (null if <=0 or empties after resetsAtMs). */
  etaEmptyMs: number | null
  /** 4-state live thermal meniscus level driven by ratePerHourPct. */
  heat: QuotaBurnHeat
  /** Tint for the drain wake (allows "burned earlier, stopped now": wakeHeat='cruise', heat='idle'). */
  wakeHeat: QuotaBurnHeat
  /** 12-point remaining-fuel % history (0..100 integers, oldest -> newest) for hover/tap sparkline (2h for 5h/window, 24h for W/M). */
  sparkRemainingPct: number[]
}

export type DrainWakeGeometry = {
  top: number
  height: number
  heat: Exclude<QuotaBurnHeat, 'idle'>
}

export type QuotaRunwayTone = 'idle' | 'safe' | 'warn' | 'critical' | 'locked'

export type QuotaRunwayVerdict = {
  text: string
  tone: QuotaRunwayTone
}

const QUOTA_BURN_HEATS = new Set<QuotaBurnHeat>(['idle', 'cruise', 'hot', 'critical'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function isQuotaBurnHeat(value: unknown): value is QuotaBurnHeat {
  return typeof value === 'string' && QUOTA_BURN_HEATS.has(value as QuotaBurnHeat)
}

/** Validates optional window.burn at the network boundary; returns null when missing or malformed. */
export function parseQuotaWindowBurn(raw: unknown): QuotaWindowBurn | null {
  if (!isRecord(raw)) {
    return null
  }
  const deltaLookbackPct = finiteNumberOrNull(raw.deltaLookbackPct)
  const lookbackMinutes = finiteNumberOrNull(raw.lookbackMinutes)
  const ratePerHourPct = finiteNumberOrNull(raw.ratePerHourPct)
  if (
    deltaLookbackPct === null ||
    lookbackMinutes === null ||
    (lookbackMinutes !== 30 && lookbackMinutes !== 1440) ||
    ratePerHourPct === null
  ) {
    return null
  }
  if (!isQuotaBurnHeat(raw.heat) || !isQuotaBurnHeat(raw.wakeHeat)) {
    return null
  }
  if (raw.paceRatio !== null && finiteNumberOrNull(raw.paceRatio) === null) {
    return null
  }
  const rawPace = finiteNumberOrNull(raw.paceRatio)
  const paceRatio = rawPace !== null && rawPace > 0 ? rawPace : null

  if (raw.etaEmptyMs !== null && finiteNumberOrNull(raw.etaEmptyMs) === null) {
    return null
  }
  const etaEmptyMs = finiteNumberOrNull(raw.etaEmptyMs)

  const sparkRemainingPct = raw.sparkRemainingPct
  if (
    !Array.isArray(sparkRemainingPct) ||
    sparkRemainingPct.length !== 12 ||
    !sparkRemainingPct.every((point) => Number.isInteger(point) && point >= 0 && point <= 100)
  ) {
    return null
  }

  return {
    deltaLookbackPct,
    lookbackMinutes,
    ratePerHourPct,
    paceRatio,
    etaEmptyMs,
    heat: raw.heat,
    wakeHeat: raw.wakeHeat,
    sparkRemainingPct
  }
}

/** Headspace drain wake (yPrev -> yNow) above the liquid; null when suppressed, locked, below 2% deadband, or <0.4dp tall. */
export function computeDrainWake(params: {
  usedPercent: number
  burn: QuotaWindowBurn | null | undefined
  suppressed?: boolean
  chamberHeight?: number
}): DrainWakeGeometry | null {
  const { usedPercent, burn, suppressed = false, chamberHeight = 20 } = params
  if (suppressed || !burn || !Number.isFinite(usedPercent) || chamberHeight <= 0) {
    return null
  }
  if (usedPercent >= 100 || burn.deltaLookbackPct < 2) {
    return null
  }
  const clampedUsed = Math.min(100, Math.max(0, usedPercent))
  const prevUsed = Math.max(0, clampedUsed - burn.deltaLookbackPct)
  const yNow = chamberHeight - ((100 - clampedUsed) / 100) * chamberHeight
  const yPrev = chamberHeight - ((100 - prevUsed) / 100) * chamberHeight
  const wakeH = Math.max(0, yNow - yPrev)
  if (wakeH + 1e-9 < 0.4) {
    return null
  }
  const heat: Exclude<QuotaBurnHeat, 'idle'> = burn.wakeHeat === 'idle' ? 'cruise' : burn.wakeHeat
  return { top: Math.max(0, yPrev), height: wakeH, heat }
}

/** Live thermal meniscus heat; falls back to 'idle' when burn is absent or the chamber is empty/suppressed. */
export function meniscusHeatFor(
  burn: QuotaWindowBurn | null | undefined,
  options?: { isEmpty?: boolean; suppressed?: boolean }
): QuotaBurnHeat {
  if (options?.isEmpty || options?.suppressed || !burn) {
    return 'idle'
  }
  return burn.heat
}

function formatCompactNumber(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 10) {
    return String(Math.round(abs))
  }
  const rounded = Math.round(abs * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function formatLookbackLabel(lookbackMinutes: number): string {
  if (lookbackMinutes >= 60 && lookbackMinutes % 60 === 0) {
    return `${lookbackMinutes / 60}h`
  }
  return `${Math.round(lookbackMinutes)}m`
}

export function formatBurnDelta(deltaLookbackPct: number, lookbackMinutes: number): string {
  const lookback = formatLookbackLabel(lookbackMinutes)
  const remainingDelta = -deltaLookbackPct
  const rounded = Math.round(remainingDelta * 10) / 10
  if (rounded === 0) {
    return `Δ${lookback} 0%`
  }
  const sign = rounded > 0 ? '+' : '-'
  return `Δ${lookback} ${sign}${formatCompactNumber(rounded)}%`
}

export function formatBurnRate(ratePerHourPct: number): string {
  const rate = Math.max(0, ratePerHourPct)
  const rounded = Math.round(rate * 10) / 10
  if (rounded === 0) {
    return '0%/h'
  }
  return `${formatCompactNumber(rounded)}%/h`
}

/** Concise per-window burn telemetry line, e.g. "Δ30m -14% · 28%/h"; null when burn data is absent. */
export function formatBurnSummary(burn: QuotaWindowBurn | null | undefined): string | null {
  if (!burn) {
    return null
  }
  return `${formatBurnDelta(burn.deltaLookbackPct, burn.lookbackMinutes)} · ${formatBurnRate(burn.ratePerHourPct)}`
}

function formatDurationShort(durationMs: number): string {
  const totalMinutes = Math.max(1, Math.round(durationMs / 60_000))
  const days = Math.floor(totalMinutes / 1440)
  const remAfterDays = totalMinutes % 1440
  const hours = Math.floor(remAfterDays / 60)
  const minutes = remAfterDays % 60
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  }
  return `${minutes}m`
}

/** Color-coded runway verdict for the tap-to-inspect telemetry pill. */
export function formatRunwayVerdict(
  window: {
    id?: string
    shortLabel?: string
    label?: string
    usedPercent: number
    resetsAt: number | null
    burn?: QuotaWindowBurn | null
    suppressed?: boolean
  },
  nowMs: number
): QuotaRunwayVerdict {
  if (window.usedPercent >= 100) {
    if (window.resetsAt !== null && window.resetsAt > nowMs) {
      return {
        text: `Locked · resets in ${formatDurationShort(window.resetsAt - nowMs)}`,
        tone: 'locked'
      }
    }
    return { text: 'Locked', tone: 'locked' }
  }
  if (window.suppressed) {
    return { text: 'Blocked by longer window', tone: 'locked' }
  }
  const burn = window.burn
  if (!burn) {
    if (window.resetsAt !== null && window.resetsAt > nowMs) {
      return { text: `Resets in ${formatDurationShort(window.resetsAt - nowMs)}`, tone: 'idle' }
    }
    return { text: 'Safe', tone: 'safe' }
  }
  if (burn.etaEmptyMs !== null && (window.resetsAt === null || burn.etaEmptyMs < window.resetsAt)) {
    const tone: QuotaRunwayTone =
      burn.heat === 'critical' || window.usedPercent >= 90 ? 'critical' : 'warn'
    if (burn.etaEmptyMs <= nowMs) {
      const text =
        window.resetsAt !== null && window.resetsAt > nowMs
          ? `Empty soon · ${formatDurationShort(window.resetsAt - nowMs)} before reset`
          : 'Empty soon'
      return { text, tone: 'critical' }
    }
    const etaStr = formatDurationShort(burn.etaEmptyMs - nowMs)
    const text =
      window.resetsAt !== null && window.resetsAt > burn.etaEmptyMs
        ? `Empty in ~${etaStr} · ${formatDurationShort(window.resetsAt - burn.etaEmptyMs)} before reset`
        : `Empty in ~${etaStr}`
    return { text, tone }
  }
  if (burn.heat === 'idle' && burn.deltaLookbackPct >= 2) {
    return { text: 'Burned earlier, idle now', tone: 'idle' }
  }
  if (burn.heat === 'hot' || burn.heat === 'critical') {
    return { text: 'Safe', tone: 'warn' }
  }
  return { text: 'Safe', tone: 'safe' }
}
