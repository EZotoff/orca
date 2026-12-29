import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it, vi } from 'vitest'
import type { QuotaFailure, QuotaSnapshot } from './quota-model'

const hookState = vi.hoisted(
  (): {
    current: {
      snapshot: QuotaSnapshot | null
      degraded: boolean
      fetchedAtMs: number
      failure: QuotaFailure | null
    }
  } => ({
    current: {
      snapshot: null,
      degraded: false,
      fetchedAtMs: 0,
      failure: null
    }
  })
)
const endpoint = vi.hoisted(() => ({ current: 'https://dash.example:4300' }))

vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  View: 'View',
  Text: 'Text',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Image: 'Image'
}))
vi.mock('../platform/accessibility/use-reduced-motion', () => ({ useReduceMotion: () => false }))
vi.mock('react-native-reanimated', () => ({
  default: { View: 'View' },
  Easing: { bezier: () => (value: number) => value, linear: (value: number) => value },
  useSharedValue: (initial: number) => ({ get: () => initial, set: () => {} }),
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: number) => value,
  withRepeat: (value: number) => value,
  cancelAnimation: () => {}
}))
vi.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }))
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path' }))
vi.mock('lucide-react-native', () => ({ Gauge: 'Gauge', X: 'X' }))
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
  feedback: { pressedOpacity: 0.7, disabledOpacity: 0.4 },
  radii: { mark: 4, pill: 999, surface: 16 },
  spacing: { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16 },
  type: { badge: {}, sectionHeader: {}, code: { fontFamily: 'monospace' } }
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

it('keeps idle chambers free of burn overlays and renders wake + thermal meniscus on active burn', () => {
  const nowMs = 1_800_000_000_000
  hookState.current = {
    snapshot: {
      providers: [
        {
          providerId: 'idle-prov',
          name: 'Idle Provider',
          symbol: 'ID',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour',
              usedPercent: 30,
              resetsAt: nowMs + 3_600_000
            }
          ]
        },
        {
          providerId: 'hot-prov',
          name: 'Hot Provider',
          symbol: 'HT',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour',
              usedPercent: 80,
              resetsAt: nowMs + 3 * 3_600_000,
              burn: {
                deltaLookbackPct: 16,
                lookbackMinutes: 30,
                ratePerHourPct: 32,
                paceRatio: 2.1,
                etaEmptyMs: nowMs + 35 * 60_000,
                heat: 'critical',
                wakeHeat: 'critical',
                sparkRemainingPct: [60, 56, 52, 48, 44, 40, 36, 32, 28, 25, 22, 20]
              }
            }
          ]
        }
      ]
    },
    degraded: false,
    fetchedAtMs: nowMs,
    failure: null
  }
  renderStrip()
  if (!renderer) {
    throw new Error('strip did not render')
  }
  expect(renderer.root.findAllByProps({ testID: 'quota-drain-wake' })).toHaveLength(1)
  const critMeniscus = renderer.root.findAllByProps({ testID: 'quota-meniscus-critical' })
  expect(critMeniscus).toHaveLength(1)
  // Warn/danger liquid body uses pure #ffffff core contrast on critical meniscus.
  const coreStyles = critMeniscus[0]
    .findAll((node) => String(node.type) === 'View')
    .map((node) => JSON.stringify(node.props.style))
    .join(' ')
  expect(coreStyles).toContain('#ffffff')
})

function publishPoll(usedPercent: number, nowMs = 1_800_000_000_000) {
  hookState.current = {
    snapshot: {
      providers: [
        {
          providerId: 'agy',
          name: 'Antigravity',
          symbol: 'AG',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour',
              usedPercent,
              resetsAt: nowMs + 3 * 3_600_000,
              burn: {
                deltaLookbackPct: 12,
                lookbackMinutes: 30,
                ratePerHourPct: 24,
                paceRatio: 1.5,
                etaEmptyMs: nowMs + 45 * 60_000,
                heat: 'hot',
                wakeHeat: 'hot',
                sparkRemainingPct: [80, 78, 74, 70, 68, 66, 62, 60, 58, 55, 52, 50]
              }
            }
          ]
        }
      ]
    },
    degraded: false,
    fetchedAtMs: nowMs,
    failure: null
  }
}

it('settles a new usage poll while the telemetry pill remains open', () => {
  publishPoll(50)
  renderStrip()
  const strip = renderer
  if (!strip) {
    throw new Error('strip did not render')
  }
  act(() => {
    strip.root.findByProps({ testID: 'quota-provider-agy' }).props.onPress()
  })
  const remaining = () =>
    strip.root
      .findByProps({ testID: 'quota-telemetry-window-5h' })
      .findAll((node) => String(node.type) === 'Text')
      .map((node) => node.children.join(''))
  expect(remaining()).toContain('50%')
  publishPoll(62, 1_800_000_060_000)
  act(() => {
    strip.update(createElement(MobileQuotaStrip, { topInset: 0 }))
  })
  expect(remaining()).toContain('38%')
})

it('opens the modal telemetry pill on provider tap and closes on re-tap or dismiss', () => {
  publishPoll(50)
  renderStrip()
  if (!renderer) {
    throw new Error('strip did not render')
  }
  expect(renderer.root.findAllByProps({ testID: 'quota-telemetry-pill' })).toHaveLength(0)

  const providerButton = renderer.root.findByProps({ testID: 'quota-provider-agy' })
  act(() => {
    providerButton.props.onPress()
  })

  expect(renderer.root.findAllByProps({ testID: 'quota-telemetry-pill' })).toHaveLength(1)
  expect(renderer.root.findAllByProps({ testID: 'quota-telemetry-sparkline' })).toHaveLength(1)
  const openJson = JSON.stringify(renderer.toJSON())
  expect(openJson).toContain('Antigravity')
  expect(openJson).toContain('Δ30m -12% · 24%/h')
  expect(openJson).toContain('Empty in ~45m · 2h 15m before reset')

  // Tapping the same provider again toggles it closed.
  act(() => {
    providerButton.props.onPress()
  })
  expect(renderer.root.findAllByProps({ testID: 'quota-telemetry-pill' })).toHaveLength(0)

  // Re-open and close via close button.
  act(() => {
    providerButton.props.onPress()
  })
  const closeButton = renderer.root.findByProps({ testID: 'quota-telemetry-close' })
  act(() => {
    closeButton.props.onPress()
  })
  expect(renderer.root.findAllByProps({ testID: 'quota-telemetry-pill' })).toHaveLength(0)
})
