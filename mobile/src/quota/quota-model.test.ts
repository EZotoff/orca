import { burnCycles, pillMotion, pillFrame } from './quota-motion'
import { describe, expect, it } from 'vitest'
import {
  computeDrainWake,
  formatBurnSummary,
  formatRunwayVerdict,
  meniscusHeatFor,
  parseQuotaResponse,
  quotaQuotasUrl,
  quotaStripView,
  vendorGroupQuotaProviders,
  vendorTimeframeBlocks,
  type QuotaProviderData,
  type QuotaSnapshot,
  type QuotaWindowBurn
} from './quota-model'

describe('quotaQuotasUrl', () => {
  it('joins the quotas path without a trailing slash', () => {
    expect(quotaQuotasUrl('https://dash.example:4300')).toBe('https://dash.example:4300/api/quotas')
  })

  it('tolerates trailing slashes and surrounding whitespace', () => {
    expect(quotaQuotasUrl('https://dash.example:4300/')).toBe(
      'https://dash.example:4300/api/quotas'
    )
    expect(quotaQuotasUrl('  https://dash.example:4300///  ')).toBe(
      'https://dash.example:4300/api/quotas'
    )
    expect(quotaQuotasUrl('https://dash.example:4300/base/')).toBe(
      'https://dash.example:4300/base/api/quotas'
    )
  })

  it('keeps a URL that already names the quotas endpoint', () => {
    expect(quotaQuotasUrl('https://dash.example:4300/api/quotas')).toBe(
      'https://dash.example:4300/api/quotas'
    )
    expect(quotaQuotasUrl('https://dash.example:4300/api/quotas/')).toBe(
      'https://dash.example:4300/api/quotas'
    )
  })
})

const snapshot: QuotaSnapshot = {
  providers: [
    {
      providerId: 'p1',
      name: 'Provider',
      symbol: 'P',
      status: 'ok',
      windows: [{ id: '5h', shortLabel: '5H', label: '5-hour', usedPercent: 40, resetsAt: 123 }]
    }
  ]
}

describe('quotaStripView', () => {
  it('stays hidden while no endpoint is configured, even after a failure', () => {
    expect(
      quotaStripView('', {
        snapshot: null,
        degraded: false,
        failure: { reason: 'HTTP 400', atMs: 10 }
      })
    ).toEqual({ kind: 'hidden' })
    expect(quotaStripView('   ', { snapshot: null, degraded: false, failure: null })).toEqual({
      kind: 'hidden'
    })
  })

  it('stays hidden until a configured endpoint has a failure to show', () => {
    expect(
      quotaStripView('https://dash.example:4300', {
        snapshot: null,
        degraded: false,
        failure: null
      })
    ).toEqual({ kind: 'hidden' })
  })

  it('shows the unreachable chip when a configured endpoint never succeeded', () => {
    expect(
      quotaStripView('https://dash.example:4300', {
        snapshot: null,
        degraded: false,
        failure: { reason: 'HTTP 400', atMs: 1700000000000 }
      })
    ).toEqual({ kind: 'unreachable', reason: 'HTTP 400', atMs: 1700000000000 })
  })

  it('renders data once a fetch succeeded and passes the degraded flag through', () => {
    expect(
      quotaStripView('https://dash.example:4300', {
        snapshot,
        degraded: true,
        failure: { reason: 'timed out', atMs: 5 }
      })
    ).toEqual({ kind: 'data', snapshot, degraded: true })
  })

  it('stays hidden when a successful payload carries no providers', () => {
    expect(
      quotaStripView('https://dash.example:4300', {
        snapshot: { providers: [] },
        degraded: false,
        failure: null
      })
    ).toEqual({ kind: 'hidden' })
  })
})

describe('parseQuotaResponse', () => {
  const liveShape = {
    ok: true,
    providers: [
      {
        providerId: 'zai-coding-plan',
        name: 'sample',
        symbol: 'Z',
        icon: 'data:image/png;base64,AAAA',
        status: 'ok',
        configured: true,
        subscription: 'indistinguishable',
        lastSuccessAtMs: 1,
        fetchedAtMs: 1,
        visibility: { mode: 'manual', visible: true },
        windows: [
          {
            id: '0',
            shortLabel: '5H',
            label: '5-hour rolling',
            usedPercent: 100,
            resetsAtMs: 1798293869783
          },
          {
            id: '1',
            shortLabel: 'MO',
            label: 'Monthly tools',
            usedPercent: 0,
            resetsAtMs: 1799342626998
          }
        ]
      }
    ],
    serverNowMs: 1798292703785
  }

  it('reads resetsAtMs from the dashboard payload and keeps the resetsAt alias', () => {
    const parsed = parseQuotaResponse(liveShape)
    expect(parsed?.providers[0]?.windows.map((window) => window.resetsAt)).toEqual([
      1798293869783, 1799342626998
    ])

    const alias = parseQuotaResponse({
      ok: true,
      providers: [
        {
          providerId: 'p',
          name: 'P',
          symbol: 'P',
          status: 'ok',
          windows: [{ id: '5h', shortLabel: '5H', label: '5h', usedPercent: 1, resetsAt: 42 }]
        }
      ]
    })
    expect(alias?.providers[0]?.windows[0]?.resetsAt).toBe(42)
  })

  it('carries vendor and icon through to the provider', () => {
    const parsed = parseQuotaResponse({
      ok: true,
      providers: [
        {
          providerId: 'gp',
          name: 'GPT',
          symbol: 'GP',
          status: 'ok',
          vendor: 'openai',
          icon: 'data:image/png;base64,AAAA',
          windows: []
        },
        {
          providerId: 'z',
          name: 'Z',
          symbol: 'Z',
          status: 'ok',
          windows: []
        }
      ]
    })
    expect(parsed?.providers.map((p) => [p.vendor, p.icon])).toEqual([
      ['openai', 'data:image/png;base64,AAAA'],
      [null, null]
    ])
  })

  it('groups same-vendor accounts and clusters timeframes with positional slots', () => {
    const win = (id: string, usedPercent: number) => ({
      id,
      shortLabel: '',
      label: '',
      usedPercent,
      resetsAt: null
    })
    const accounts: QuotaProviderData[] = [
      {
        providerId: 'a1',
        name: 'A one',
        symbol: 'GP',
        status: 'ok',
        vendor: 'openai',
        icon: null,
        windows: [win('5h', 10), win('weekly', 20)]
      },
      {
        providerId: 'a2',
        name: 'A two',
        symbol: 'GP',
        status: 'ok',
        vendor: 'openai',
        icon: null,
        windows: [win('5h', 30), win('weekly', 40), win('monthly', 100)]
      },
      {
        providerId: 'solo',
        name: 'Solo',
        symbol: 'S',
        status: 'ok',
        vendor: null,
        icon: null,
        windows: [win('5h', 50)]
      }
    ]
    const groups = vendorGroupQuotaProviders(accounts)
    expect(groups.map((group) => group.map((account) => account.providerId))).toEqual([
      ['a1', 'a2'],
      ['solo']
    ])
    const blocks = vendorTimeframeBlocks(groups[0])
    expect(blocks.map((block) => block.windowId)).toEqual(['5h', 'weekly', 'monthly'])
    expect(blocks[0].cells.map((cell) => cell.window?.usedPercent)).toEqual([10, 30])
    expect(blocks[2].cells.map((cell) => cell.window?.usedPercent ?? null)).toEqual([null, 100])
  })

  it('parses valid burn telemetry and tolerates missing or malformed burn payloads', () => {
    const validBurn: QuotaWindowBurn = {
      deltaLookbackPct: 14,
      lookbackMinutes: 30,
      ratePerHourPct: 28,
      paceRatio: 1.4,
      etaEmptyMs: 1_800_000_000_000,
      heat: 'hot',
      wakeHeat: 'hot',
      sparkRemainingPct: [92, 90, 88, 86, 84, 82, 80, 78, 76, 72, 68, 62]
    }
    const parsed = parseQuotaResponse({
      ok: true,
      providers: [
        {
          providerId: 'claude',
          name: 'Claude',
          symbol: 'CL',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour',
              usedPercent: 38,
              resetsAtMs: 1_800_010_000_000,
              burn: validBurn
            },
            {
              id: 'weekly',
              shortLabel: 'WK',
              label: 'Weekly',
              usedPercent: 20,
              resetsAtMs: 1_800_500_000_000
            },
            {
              id: 'monthly',
              shortLabel: 'MO',
              label: 'Monthly',
              usedPercent: 10,
              resetsAtMs: null,
              burn: {
                deltaLookbackPct: 'bad',
                lookbackMinutes: 1440,
                ratePerHourPct: 1,
                paceRatio: null,
                etaEmptyMs: null,
                heat: 'nuclear',
                wakeHeat: 'idle',
                sparkRemainingPct: []
              }
            }
          ]
        }
      ]
    })

    const windows = parsed?.providers[0]?.windows ?? []
    expect(windows).toHaveLength(3)
    expect(windows[0]?.burn).toEqual(validBurn)
    expect(windows[1]?.burn).toBeNull()
    expect(windows[2]?.burn).toBeNull()

    const badShapes = [
      'not-an-object',
      { ...validBurn, sparkRemainingPct: [105.4, -3, 88.6, 62] },
      { ...validBurn, sparkRemainingPct: Array(12).fill(101) },
      { ...validBurn, lookbackMinutes: 0 },
      { ...validBurn, heat: 'warm' },
      { ...validBurn, wakeHeat: 'boiling' },
      { ...validBurn, paceRatio: 'fast' },
      { ...validBurn, etaEmptyMs: Number.NaN },
      { ...validBurn, sparkRemainingPct: '1,2,3' }
    ]
    for (const badBurn of badShapes) {
      const result = parseQuotaResponse({
        ok: true,
        providers: [
          {
            providerId: 'p',
            name: 'P',
            symbol: 'P',
            status: 'ok',
            windows: [{ id: '5h', shortLabel: '5H', label: '5h', usedPercent: 30, burn: badBurn }]
          }
        ]
      })
      expect(result?.providers[0]?.windows[0]?.burn).toBeNull()
    }
  })
})

const makeBurn = (overrides: Partial<QuotaWindowBurn> = {}): QuotaWindowBurn => ({
  deltaLookbackPct: 10,
  lookbackMinutes: 30,
  ratePerHourPct: 20,
  paceRatio: 1.2,
  etaEmptyMs: null,
  heat: 'cruise',
  wakeHeat: 'cruise',
  sparkRemainingPct: [80, 78, 76, 74, 72, 70],
  ...overrides
})

describe('computeDrainWake and meniscusHeatFor', () => {
  it('returns null below 2% deadband, on rolling recovery, when locked, or when suppressed', () => {
    expect(computeDrainWake({ usedPercent: 40, burn: null })).toBeNull()
    expect(
      computeDrainWake({ usedPercent: 40, burn: makeBurn({ deltaLookbackPct: 1.99 }) })
    ).toBeNull()
    expect(
      computeDrainWake({ usedPercent: 40, burn: makeBurn({ deltaLookbackPct: -6 }) })
    ).toBeNull()
    expect(
      computeDrainWake({ usedPercent: 100, burn: makeBurn({ deltaLookbackPct: 20 }) })
    ).toBeNull()
    expect(
      computeDrainWake({
        usedPercent: 40,
        burn: makeBurn({ deltaLookbackPct: 12 }),
        suppressed: true
      })
    ).toBeNull()
    expect(
      computeDrainWake({ usedPercent: 1.5, burn: makeBurn({ deltaLookbackPct: 5 }) })
    ).toBeNull()
  })

  it('computes exact wake geometry including 94% full clamp, 94% used, and exact 2% threshold', () => {
    // 94% full (6% used) with 4% drain -> yPrev=0.4, yNow=1.2, wakeH=0.8
    const full94 = computeDrainWake({
      usedPercent: 6,
      burn: makeBurn({ deltaLookbackPct: 4, wakeHeat: 'cruise' }),
      chamberHeight: 20
    })
    expect(full94).not.toBeNull()
    expect(full94?.top).toBeCloseTo(0.4, 5)
    expect(full94?.height).toBeCloseTo(0.8, 5)
    expect(full94?.heat).toBe('cruise')

    // 94% full (6% used) with 10% drain -> prevUsed clamped to 0, top=0, height=1.2
    const clampedTop = computeDrainWake({
      usedPercent: 6,
      burn: makeBurn({ deltaLookbackPct: 10, wakeHeat: 'hot' }),
      chamberHeight: 20
    })
    expect(clampedTop?.top).toBeCloseTo(0, 5)
    expect(clampedTop?.height).toBeCloseTo(1.2, 5)
    expect(clampedTop?.heat).toBe('hot')

    // 94% used (6% remaining) with 10% drain -> prevUsed=84, yPrev=16.8, wakeH=2.0
    const nearEmpty = computeDrainWake({
      usedPercent: 94,
      burn: makeBurn({ deltaLookbackPct: 10, wakeHeat: 'critical' }),
      chamberHeight: 20
    })
    expect(nearEmpty?.top).toBeCloseTo(16.8, 5)
    expect(nearEmpty?.height).toBeCloseTo(2, 5)
    expect(nearEmpty?.heat).toBe('critical')

    // Exact 2% delta at H=20 (0.4dp) must not drop from IEEE-754 drift
    const threshold = computeDrainWake({
      usedPercent: 12,
      burn: makeBurn({ deltaLookbackPct: 2, heat: 'idle', wakeHeat: 'cruise' }),
      chamberHeight: 20
    })
    expect(threshold).not.toBeNull()
    expect(threshold?.height).toBeCloseTo(0.4, 5)
    expect(threshold?.heat).toBe('cruise')
  })

  it('selects meniscus heat and falls back to idle when empty, suppressed, or missing burn', () => {
    expect(meniscusHeatFor(null)).toBe('idle')
    expect(meniscusHeatFor(makeBurn({ heat: 'critical' }))).toBe('critical')
    expect(meniscusHeatFor(makeBurn({ heat: 'hot' }), { isEmpty: true })).toBe('idle')
    expect(meniscusHeatFor(makeBurn({ heat: 'hot' }), { suppressed: true })).toBe('idle')
  })
})

describe('telemetry formatting', () => {
  it('formats burn summaries across 30m, 24h, recovery, and zero-delta cases', () => {
    expect(formatBurnSummary(null)).toBeNull()
    expect(
      formatBurnSummary(makeBurn({ deltaLookbackPct: 14, lookbackMinutes: 30, ratePerHourPct: 28 }))
    ).toBe('Δ30m -14% · 28%/h')
    expect(
      formatBurnSummary(
        makeBurn({ deltaLookbackPct: 3.5, lookbackMinutes: 1440, ratePerHourPct: 1.2 })
      )
    ).toBe('Δ24h -3.5% · 1.2%/h')
    expect(
      formatBurnSummary(makeBurn({ deltaLookbackPct: -6, lookbackMinutes: 30, ratePerHourPct: 0 }))
    ).toBe('Δ30m +6% · 0%/h')
    expect(
      formatBurnSummary(
        makeBurn({ deltaLookbackPct: 0.02, lookbackMinutes: 30, ratePerHourPct: -2 })
      )
    ).toBe('Δ30m 0% · 0%/h')
  })

  it('formats runway verdicts for projected empty, safe, burned-earlier-idle, locked, and suppressed', () => {
    const now = 1_800_000_000_000
    const min = 60_000
    const hr = 60 * min

    expect(
      formatRunwayVerdict(
        {
          id: '5h',
          shortLabel: '5H',
          label: '5-hour',
          usedPercent: 60,
          resetsAt: now + 3 * hr,
          burn: makeBurn({ etaEmptyMs: now + 45 * min, heat: 'hot', wakeHeat: 'hot' })
        },
        now
      )
    ).toEqual({ text: 'Empty in ~45m · 2h 15m before reset', tone: 'warn' })

    expect(
      formatRunwayVerdict(
        {
          id: '5h',
          shortLabel: '5H',
          label: '5-hour',
          usedPercent: 85,
          resetsAt: now + 2 * hr,
          burn: makeBurn({ etaEmptyMs: now + 20 * min, heat: 'critical', wakeHeat: 'critical' })
        },
        now
      )
    ).toEqual({ text: 'Empty in ~20m · 1h 40m before reset', tone: 'critical' })

    expect(
      formatRunwayVerdict(
        {
          id: '5h',
          shortLabel: '5H',
          label: '5-hour',
          usedPercent: 40,
          resetsAt: now + 3 * hr,
          burn: makeBurn({ etaEmptyMs: null, heat: 'cruise', wakeHeat: 'cruise' })
        },
        now
      )
    ).toEqual({ text: 'Safe', tone: 'safe' })

    expect(
      formatRunwayVerdict(
        {
          id: '5h',
          shortLabel: '5H',
          label: '5-hour',
          usedPercent: 40,
          resetsAt: now + 3 * hr,
          burn: makeBurn({
            deltaLookbackPct: 8,
            ratePerHourPct: 0,
            etaEmptyMs: null,
            heat: 'idle',
            wakeHeat: 'cruise'
          })
        },
        now
      )
    ).toEqual({ text: 'Burned earlier, idle now', tone: 'idle' })

    expect(
      formatRunwayVerdict(
        {
          id: '5h',
          shortLabel: '5H',
          label: '5-hour',
          usedPercent: 100,
          resetsAt: now + 90 * min,
          burn: null
        },
        now
      )
    ).toEqual({ text: 'Locked · resets in 1h 30m', tone: 'locked' })

    expect(
      formatRunwayVerdict(
        {
          id: '5h',
          shortLabel: '5H',
          label: '5-hour',
          usedPercent: 30,
          resetsAt: now + 2 * hr,
          suppressed: true,
          burn: null
        },
        now
      )
    ).toEqual({ text: 'Blocked by longer window', tone: 'locked' })
  })
})

describe('quota motion', () => {
  it('uses only live heat for continuous cycles', () => {
    expect(burnCycles('idle', true, false)).toEqual({ shimmer: 0, heartbeat: 0 })
    expect(burnCycles('cruise', true, false)).toEqual({ shimmer: 0, heartbeat: 0 })
    expect(burnCycles('hot', true, false)).toEqual({ shimmer: 3200, heartbeat: 0 })
    expect(burnCycles('critical', true, false)).toEqual({ shimmer: 1400, heartbeat: 1800 })
  })
  it('stops both cycles outside the active app or with reduced motion', () => {
    expect(burnCycles('critical', false, false)).toEqual({ shimmer: 0, heartbeat: 0 })
    expect(burnCycles('critical', true, true)).toEqual({ shimmer: 0, heartbeat: 0 })
  })
  it('opens at the final frame with reduced motion', () => {
    expect(pillMotion(false)).toEqual({ initial: 0, enterMs: 180, riseMs: 220 })
    expect(pillMotion(true)).toEqual({ initial: 1, enterMs: 0, riseMs: 0 })
    expect(pillFrame(0)).toEqual({ opacity: 0, transform: [{ translateY: -6 }, { scale: 0.97 }] })
    expect(pillFrame(1)).toEqual({ opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] })
  })
})
