export type QuotaLevel = 'ok' | 'warn' | 'danger' | 'locked'

export type QuotaWindowData = {
  id: string
  shortLabel: string
  label: string
  usedPercent: number
  /** Next reset as epoch ms; null when the server doesn't report one. */
  resetsAt: number | null
}

export type QuotaProviderData = {
  providerId: string
  name: string
  symbol: string
  /** The server's status word; only 'ok' providers carry usable windows. */
  status: string
  windows: QuotaWindowData[]
}

export type QuotaSnapshot = { providers: QuotaProviderData[] }

/** Usage → level: <75% ok, >=75% warn, >=90% danger, >=100% locked. */
export function quotaLevelFor(usedPercent: number): QuotaLevel {
  if (usedPercent >= 100) {
    return 'locked'
  }
  if (usedPercent >= 90) {
    return 'danger'
  }
  if (usedPercent >= 75) {
    return 'warn'
  }
  return 'ok'
}

const WINDOW_RANK: Record<string, number> = { '5h': 0, weekly: 1, monthly: 2 }

function windowRank(id: string): number {
  return WINDOW_RANK[id] ?? Number.MAX_SAFE_INTEGER
}

/** Shortest window first; unknown ids keep their relative order after the known ones. */
export function sortQuotaWindows(windows: QuotaWindowData[]): QuotaWindowData[] {
  return [...windows].sort((a, b) => windowRank(a.id) - windowRank(b.id))
}

/** Hours until a used-up window resets: "14h" or "<1h"; null when unknown or already past. */
export function exhaustedHoursLabel(resetsAt: number | null, nowMs: number): string | null {
  if (resetsAt === null) {
    return null
  }
  const deltaMs = resetsAt - nowMs
  if (deltaMs <= 0) {
    return null
  }
  if (deltaMs <= 3_600_000) {
    return '<1h'
  }
  return `${Math.ceil(deltaMs / 3_600_000)}h`
}

export function windowDisplayLabel(window: QuotaWindowData, nowMs: number): string {
  if (window.usedPercent >= 100) {
    return exhaustedHoursLabel(window.resetsAt, nowMs) ?? window.shortLabel
  }
  return window.shortLabel
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Validates the payload at the network boundary; null when the shape is unusable. */
export function parseQuotaResponse(payload: unknown): QuotaSnapshot | null {
  if (!isRecord(payload) || payload.ok !== true || !Array.isArray(payload.providers)) {
    return null
  }
  const providers: QuotaProviderData[] = []
  for (const entry of payload.providers) {
    if (!isRecord(entry)) {
      continue
    }
    const windows: QuotaWindowData[] = []
    if (Array.isArray(entry.windows)) {
      for (const raw of entry.windows) {
        if (!isRecord(raw)) {
          continue
        }
        const usedPercent = finiteNumberOrNull(raw.usedPercent)
        if (usedPercent === null) {
          continue
        }
        windows.push({
          id: stringOf(raw.id),
          shortLabel: stringOf(raw.shortLabel),
          label: stringOf(raw.label),
          usedPercent,
          resetsAt: finiteNumberOrNull(raw.resetsAt)
        })
      }
    }
    providers.push({
      providerId: stringOf(entry.providerId),
      name: stringOf(entry.name),
      symbol: stringOf(entry.symbol),
      status: stringOf(entry.status),
      windows
    })
  }
  return { providers }
}
