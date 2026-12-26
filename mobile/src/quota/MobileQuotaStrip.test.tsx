import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it, vi } from 'vitest'
import type { QuotaFailure, QuotaSnapshot } from './quota-model'

const hookState = vi.hoisted(() => ({
  current: {
    snapshot: null as QuotaSnapshot | null,
    degraded: false,
    fetchedAtMs: 0,
    failure: null as QuotaFailure | null
  }
}))
const endpoint = vi.hoisted(() => ({ current: 'https://dash.example:4300' }))

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  ScrollView: 'ScrollView'
}))
vi.mock('lucide-react-native', () => ({ Gauge: 'Gauge' }))
vi.mock('./use-quota-providers', () => ({ useQuotaProviders: () => hookState.current }))
vi.mock('./quota-endpoint-preference', () => ({
  quotaEndpointBaseUrlPreference: { useValue: () => endpoint.current }
}))
vi.mock('../i18n/use-mobile-translation', () => ({
  useMobileTranslation:
    () =>
    (key: string, fallback: string, options?: Record<string, string>): string => {
      let text = fallback
      for (const [name, value] of Object.entries(options ?? {})) {
        text = text.replace(`{{${name}}}`, value)
      }
      return text
    }
}))
vi.mock('../theme/themed-styles', () => ({
  themedStyleSheet: (factory: unknown) => factory,
  useThemedStyles: (sheet: (colors: Record<string, string>) => Record<string, object>) => sheet({})
}))
vi.mock('../theme/use-mobile-color-scheme', () => ({
  useMobileColorScheme: () => 'dark',
  useMobileColors: () => ({ statusAmber: '#eab308' })
}))
vi.mock('../theme/mobile-theme', () => ({
  radii: { mark: 4 },
  spacing: { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16 },
  type: { badge: {}, code: { fontFamily: 'monospace' } }
}))

import { MobileQuotaStrip } from './MobileQuotaStrip'

let renderer: ReactTestRenderer | undefined

function renderStrip(): unknown {
  act(() => {
    renderer = create(createElement(MobileQuotaStrip))
  })
  if (!renderer) {
    throw new Error('strip did not render')
  }
  return renderer.toJSON()
}

afterEach(() => {
  act(() => renderer?.unmount())
  renderer = undefined
  hookState.current = { snapshot: null, degraded: false, fetchedAtMs: 0, failure: null }
  endpoint.current = 'https://dash.example:4300'
})

it('renders the unreachable chip with reason and timestamp when a configured endpoint never succeeded', () => {
  const atMs = new Date(2026, 11, 26, 9, 5).getTime()
  hookState.current = {
    snapshot: null,
    degraded: false,
    fetchedAtMs: 0,
    failure: { reason: 'HTTP 400', atMs }
  }
  const text = JSON.stringify(renderStrip())
  expect(text).toContain('unreachable')
  expect(text).toContain('HTTP 400')
  expect(text).toContain('09:05')
})

it('renders nothing while the endpoint is unconfigured', () => {
  endpoint.current = ''
  hookState.current = {
    snapshot: null,
    degraded: false,
    fetchedAtMs: 0,
    failure: { reason: 'HTTP 400', atMs: 1 }
  }
  expect(renderStrip()).toBeNull()
})

it('renders nothing before the first fetch settles', () => {
  expect(renderStrip()).toBeNull()
})
