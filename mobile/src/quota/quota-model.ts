import { parseQuotaWindowBurn, type QuotaWindowBurn } from './quota-burn-model'

export {
  computeDrainWake,
  formatBurnDelta,
  formatBurnRate,
  formatBurnSummary,
  formatLookbackLabel,
  formatRunwayVerdict,
  meniscusHeatFor,
  parseQuotaWindowBurn,
  type DrainWakeGeometry,
  type QuotaBurnHeat,
  type QuotaRunwayTone,
  type QuotaRunwayVerdict,
  type QuotaWindowBurn
} from './quota-burn-model'

export type QuotaLevel = 'ok' | 'warn' | 'danger' | 'locked'

export type QuotaWindowData = {
  id: string
  shortLabel: string
  label: string
  usedPercent: number
  /** Next reset as epoch ms; null when the server doesn't report one. */
  resetsAt: number | null
  burn?: QuotaWindowBurn | null
}

export type QuotaProviderData = {
  providerId: string
  name: string
  symbol: string
  /** The server's status word; only 'ok' providers carry usable windows. */
  status: string
  windows: QuotaWindowData[]
  /** Same-vendor accounts (e.g. several openai workspaces) fuse into one timeframe cluster. */
  vendor?: string | null
  /** Logo from the payload: data: URI or URL; missing renders the symbol fallback. */
  icon?: string | null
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

const WINDOW_RANK: Record<string, number> = { '5h': 0, window: 0, weekly: 1, monthly: 2 }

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

/** Window duration (ms) by id — drives the left-wall elapsed reset rail. */
export const QUOTA_WINDOW_DURATION_MS: Record<string, number> = {
  '5h': 5 * 3_600_000,
  window: 5 * 3_600_000,
  weekly: 7 * 86_400_000,
  monthly: 30 * 86_400_000
}

export type ExhaustedCountdown = { value: string; unit: 'm' | 'h' | 'd' }

/** Stacked countdown for an exhausted window, capped at 99 per unit (m → h → d); null when reset is unknown or past. */
export function exhaustedCountdownParts(
  resetsAt: number | null,
  nowMs: number
): ExhaustedCountdown | null {
  if (resetsAt === null) {
    return null
  }
  const deltaMs = resetsAt - nowMs
  if (deltaMs <= 0) {
    return null
  }
  const minutes = Math.max(1, Math.ceil(deltaMs / 60_000))
  if (minutes <= 99) {
    return { value: String(minutes), unit: 'm' }
  }
  const hours = Math.ceil(deltaMs / 3_600_000)
  if (hours <= 99) {
    return { value: String(hours), unit: 'h' }
  }
  return { value: String(Math.ceil(deltaMs / 86_400_000)), unit: 'd' }
}

const WINDOW_RUNE: Record<string, string> = { '5h': '5', weekly: 'W', monthly: 'M' }

/** Single-char rune for the fuel label: 5h's "5", weekly's "W", monthly's "M", else the first letter of shortLabel. */
export function windowRune(window: QuotaWindowData): string {
  const fixed = WINDOW_RUNE[window.id]
  if (fixed !== undefined) {
    return fixed
  }
  return (window.shortLabel.slice(0, 1) || window.id.slice(0, 1)).toUpperCase()
}

export type QuotaWindowState = QuotaWindowData & { suppressed: boolean }

/** Shortest window first; shorter windows are suppressed when a longer one is exhausted (locked out). */
export function quotaWindowStates(windows: QuotaWindowData[]): QuotaWindowState[] {
  const sorted = sortQuotaWindows(windows)
  const firstExhausted = sorted.findIndex((window) => window.usedPercent >= 100)
  return sorted.map((window, index) => ({
    ...window,
    suppressed: firstExhausted !== -1 && index < firstExhausted
  }))
}

/** Same-vendor accounts fuse into one indicator; everything else groups by itself (dash groupByVendor). */
export function vendorGroupQuotaProviders(providers: QuotaProviderData[]): QuotaProviderData[][] {
  const groups = new Map<string, QuotaProviderData[]>()
  for (const provider of providers) {
    const key = provider.vendor ?? provider.providerId
    const group = groups.get(key)
    if (group) {
      group.push(provider)
    } else {
      groups.set(key, [provider])
    }
  }
  return [...groups.values()]
}

export type QuotaTimeframeBlock = {
  windowId: string
  cells: Array<{ account: QuotaProviderData; window: QuotaWindowState | null }>
}

/** Timeframe-clustered blocks for a vendor group: [5 5 5] · [W W W], one positional slot per account. */
export function vendorTimeframeBlocks(accounts: QuotaProviderData[]): QuotaTimeframeBlock[] {
  const stateByAccount = new Map<string, QuotaWindowState[]>()
  const windowIds = new Set<string>()
  for (const account of accounts) {
    const states = account.status === 'ok' ? quotaWindowStates(account.windows) : []
    stateByAccount.set(account.providerId, states)
    for (const state of states) {
      windowIds.add(state.id)
    }
  }
  const orderedIds = [...windowIds].sort((a, b) => windowRank(a) - windowRank(b))
  return orderedIds.map((windowId) => ({
    windowId,
    cells: accounts.map((account) => ({
      account,
      window: (stateByAccount.get(account.providerId) ?? []).find((w) => w.id === windowId) ?? null
    }))
  }))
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
          resetsAt: finiteNumberOrNull(raw.resetsAt) ?? finiteNumberOrNull(raw.resetsAtMs),
          burn: parseQuotaWindowBurn(raw.burn)
        })
      }
    }
    providers.push({
      providerId: stringOf(entry.providerId),
      name: stringOf(entry.name),
      symbol: stringOf(entry.symbol),
      status: stringOf(entry.status),
      windows,
      vendor: typeof entry.vendor === 'string' && entry.vendor !== '' ? entry.vendor : null,
      icon: typeof entry.icon === 'string' && entry.icon !== '' ? entry.icon : null
    })
  }
  return { providers }
}

/** `<baseUrl>/api/quotas`, tolerating trailing slashes or an already-complete quota URL. */
export function quotaQuotasUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  return trimmed.endsWith('/api/quotas') ? trimmed : `${trimmed}/api/quotas`
}

export type QuotaFailure = { reason: string; atMs: number }

export type QuotaStripView =
  | { kind: 'hidden' }
  | { kind: 'unreachable'; reason: string; atMs: number }
  | { kind: 'data'; snapshot: QuotaSnapshot; degraded: boolean }

/** What the strip shows: an endpoint that never succeeded gets an unreachable chip instead of silence. */
export function quotaStripView(
  baseUrl: string,
  state: { snapshot: QuotaSnapshot | null; degraded: boolean; failure: QuotaFailure | null }
): QuotaStripView {
  if (baseUrl.trim() === '') {
    return { kind: 'hidden' }
  }
  if (state.snapshot === null) {
    return state.failure === null
      ? { kind: 'hidden' }
      : { kind: 'unreachable', reason: state.failure.reason, atMs: state.failure.atMs }
  }
  if (state.snapshot.providers.length === 0) {
    return { kind: 'hidden' }
  }
  return { kind: 'data', snapshot: state.snapshot, degraded: state.degraded }
}
