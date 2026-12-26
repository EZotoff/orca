import { useEffect, useState } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { parseQuotaResponse, type QuotaSnapshot } from './quota-model'

// Poll while the app is foregrounded only; backgrounded means no fetches.
const POLL_INTERVAL_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 15_000

export type QuotaProvidersState = {
  /** null until the first successful fetch, so the strip renders nothing. */
  snapshot: QuotaSnapshot | null
  /** The last poll failed and the snapshot shown is the last good one. */
  degraded: boolean
  /** When the snapshot was fetched (epoch ms); drives the hours-until-reset labels. */
  fetchedAtMs: number
}

/** Polls `<baseUrl>/api/quotas` every 5 minutes while foregrounded, keeping the last good data on failures. */
export function useQuotaProviders(baseUrl: string): QuotaProvidersState {
  const [state, setState] = useState<QuotaProvidersState>({
    snapshot: null,
    degraded: false,
    fetchedAtMs: 0
  })
  useEffect(() => {
    if (baseUrl === '') {
      setState({ snapshot: null, degraded: false, fetchedAtMs: 0 })
      return
    }
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | null = null
    let disposed = false
    let inFlight = false
    let snapshot: QuotaSnapshot | null = null
    let degraded = false
    let fetchedAtMs = 0

    const publish = () => {
      if (!disposed) {
        setState({ snapshot, degraded, fetchedAtMs })
      }
    }

    const fetchOnce = async () => {
      if (inFlight) {
        return
      }
      inFlight = true
      const timeout = setTimeout(() => {
        controller.abort()
      }, FETCH_TIMEOUT_MS)
      try {
        const response = await fetch(`${baseUrl}/api/quotas`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' }
        })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        const parsed = parseQuotaResponse(await response.json())
        if (parsed === null) {
          throw new Error('Unexpected /api/quotas payload')
        }
        snapshot = parsed
        degraded = false
        fetchedAtMs = Date.now()
      } catch {
        // Keep the last good data, marked degraded; before the first success keep rendering nothing.
        degraded = snapshot !== null
      } finally {
        clearTimeout(timeout)
        inFlight = false
      }
      publish()
    }

    const schedule = () => {
      if (disposed || timer !== null) {
        return
      }
      timer = setTimeout(() => {
        timer = null
        void fetchOnce().then(schedule)
      }, POLL_INTERVAL_MS)
    }

    const stopPolling = () => {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    }

    const onAppStateChange = (status: AppStateStatus) => {
      if (status === 'active') {
        void fetchOnce()
        schedule()
      } else {
        stopPolling()
      }
    }

    if (AppState.currentState === 'active') {
      void fetchOnce()
      schedule()
    }
    const subscription = AppState.addEventListener('change', onAppStateChange)
    return () => {
      disposed = true
      subscription.remove()
      stopPolling()
      controller.abort()
    }
  }, [baseUrl])
  return state
}
