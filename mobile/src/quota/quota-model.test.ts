import { describe, expect, it } from 'vitest'
import {
  parseQuotaResponse,
  quotaQuotasUrl,
  quotaStripView,
  vendorGroupQuotaProviders,
  vendorTimeframeBlocks,
  type QuotaProviderData,
  type QuotaSnapshot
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
})
