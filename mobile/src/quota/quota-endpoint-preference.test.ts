import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const stored = new Map<string, string>()
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void stored.set(key, value),
    removeItem: async (key: string) => void stored.delete(key)
  }
}))

type Preference = { useValue: () => string; setValue: (next: string) => void }

let observed: string | undefined
let renderer: ReactTestRenderer | undefined

function Probe({ preference }: { preference: Preference }): null {
  observed = preference.useValue()
  return null
}

async function loadPreference(): Promise<Preference> {
  vi.resetModules()
  const module = await import('./quota-endpoint-preference')
  return module.quotaEndpointBaseUrlPreference
}

function renderPreference(preference: Preference): void {
  act(() => {
    const element = createElement(Probe, { preference })
    if (renderer) {
      renderer.update(element)
    } else {
      renderer = create(element)
    }
  })
}

async function waitForObserved(expected: string): Promise<void> {
  await act(async () => {
    await vi.waitFor(() => {
      expect(observed).toBe(expected)
    })
  })
}

beforeEach(() => {
  stored.clear()
  observed = undefined
})

afterEach(() => {
  act(() => renderer?.unmount())
  renderer = undefined
})

it('round-trips the endpoint URL through storage, trimmed, and reloads it on a fresh reader', async () => {
  const first = await loadPreference()
  renderPreference(first)
  await act(async () => {
    first.setValue('  https://dash.example:4300/  ')
  })
  await vi.waitFor(() => {
    expect(stored.get('orca:quota:endpointBaseUrl')).toBe('https://dash.example:4300/')
  })

  const second = await loadPreference()
  renderPreference(second)
  await waitForObserved('https://dash.example:4300/')
})

it('starts empty and decodes a stored value trimmed', async () => {
  const fresh = await loadPreference()
  renderPreference(fresh)
  await waitForObserved('')

  stored.set('orca:quota:endpointBaseUrl', '  https://dash.example:4300  ')
  const reloaded = await loadPreference()
  renderPreference(reloaded)
  await waitForObserved('https://dash.example:4300')
})
