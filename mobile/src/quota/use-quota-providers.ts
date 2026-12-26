import { useEffect, useState } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { errorMessage } from '../../../src/shared/errors/error-message'
import {
  parseQuotaResponse,
  quotaQuotasUrl,
  type QuotaFailure,
  type QuotaSnapshot
} from './quota-model'

// Poll while the app is foregrounded only; backgrounded means no fetches.
const POLL_INTERVAL_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 15_000

export type QuotaProvidersState = {
  /** null until the first successful fetch. */
  snapshot: QuotaSnapshot | null
  /** The last poll failed and the snapshot shown is the last good one. */
  degraded: boolean
  /** When the snapshot was fetched (epoch ms); drives the hours-until-reset labels. */
  fetchedAtMs: number
  /** Last fetch failure, kept so a configured endpoint that never succeeded shows its chip. */
  failure: QuotaFailure | null
}

const INITIAL_STATE: QuotaProvidersState = {
  snapshot: null,
  degraded: false,
  fetchedAtMs: 0,
  failure: null
}

// AppState.currentState is null before the native initial value lands; only background/inactive are not foreground.
function isForeground(status: string | null | undefined): boolean {
  return status !== 'background' && status !== 'inactive'
}

/** Polls `<baseUrl>/api/quotas` every 5 minutes while foregrounded, keeping the last good data on failures. */
export function useQuotaProviders(baseUrl: string): QuotaProvidersState {
  const [state, setState] = useState<QuotaProvidersState>(INITIAL_STATE)
  useEffect(() => {
    setState(INITIAL_STATE)
    if (baseUrl.trim() === '') {
      console.log('[quota] effect: baseUrl empty, strip hidden')
      return
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    let disposed = false
    let inFlight = false
    let foreground = isForeground(AppState.currentState)
    let activeController: AbortController | null = null
    let snapshot: QuotaSnapshot | null = null
    let degraded = false
    let fetchedAtMs = 0
    let failure: QuotaFailure | null = null

    const publish = () => {
      if (!disposed) {
        console.log(
          '[quota] publish:',
          JSON.stringify({
            providers: snapshot === null ? null : snapshot.providers.length,
            degraded,
            failure: failure === null ? null : failure.reason
          })
        )
        setState({ snapshot, degraded, fetchedAtMs, failure })
      }
    }

    const fetchOnce = async () => {
      if (inFlight || disposed) {
        return
      }
      inFlight = true
      const controller = new AbortController()
      activeController = controller
      let timedOut = false
      const timeout = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, FETCH_TIMEOUT_MS)
      try {
        const url = quotaQuotasUrl(baseUrl)
        console.log('[quota] fetch:', url)
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' }
        })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        const parsed = parseQuotaResponse(await response.json())
        if (parsed === null) {
          throw new Error('unexpected /api/quotas payload')
        }
        snapshot = parsed
        degraded = false
        fetchedAtMs = Date.now()
        failure = null
        console.log('[quota] fetch ok:', response.status, 'providers:', parsed.providers.length)
      } catch (error) {
        const reason = timedOut ? 'timed out' : errorMessage(error)
        failure = { reason, atMs: Date.now() }
        console.log('[quota] fetch fail:', reason)
        // Keep the last good data, marked degraded; before the first success the strip shows the chip.
        degraded = snapshot !== null
      } finally {
        clearTimeout(timeout)
        if (activeController === controller) {
          activeController = null
        }
        inFlight = false
        publish()
      }
    }

    const schedule = () => {
      if (disposed || !foreground || timer !== null) {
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
      console.log('[quota] appState:', status)
      foreground = isForeground(status)
      if (foreground) {
        void fetchOnce()
        schedule()
      } else {
        stopPolling()
      }
    }

    if (foreground) {
      void fetchOnce()
      schedule()
    }
    console.log(
      '[quota] effect: baseUrl=' +
        JSON.stringify(baseUrl) +
        ' appState=' +
        String(AppState.currentState) +
        ' foreground=' +
        String(foreground)
    )
    const subscription = AppState.addEventListener('change', onAppStateChange)
    return () => {
      disposed = true
      subscription.remove()
      stopPolling()
      activeController?.abort()
      console.log('[quota] cleanup')
    }
  }, [baseUrl])
  return state
}
