import { Linking } from 'react-native'
import type { NativeStackState } from './routing/native-stack-return'
import { nativeSessionReturn, nativeStackReturn } from './routing/native-stack-return'
import { isHostRouteOf } from './routing/page-route-policy'
import { isStandaloneSessionHref } from '../navigation/host-stack-navigation'

type Deps = {
  overlay: boolean
  hostId: string
  router: {
    replace: (href: string) => void
    push: (href: string) => void
    dismissTo: (href: string) => void
  }
  navigation: {
    dispatch: (action: { type: string; payload?: object; target?: string; source?: string }) => void
  }
  navigationContainer: { getRootState: () => NativeStackState }
}

// Both externalLink and cancelled navigation use this filtered opener. Report device-handler failure without throwing from a native frame callback; neither path has a reply.
export function createShellPageOpener(deps: Deps) {
  const openUrlForPage = (url: string) => {
    void Linking.openURL(url).catch((error: unknown) => {
      console.warn('[web-shell] could not open a URL for the page', { url, error })
    })
  }

  const openPageRoute = (href: string, replace = false) => {
    if (deps.overlay) {
      return void deps.router.replace(href)
    }
    // Return to an existing screen rather than pushing a duplicate over the live one.
    const rootState = deps.navigationContainer.getRootState()
    // A pane request goes to the session's existing entry, whose spent paneKey no longer equals the href's.
    const session = rootState ? nativeSessionReturn(rootState, href) : null
    if (session) {
      const { target, source, count, routeKey, params } = session
      if (count > 0) {
        deps.navigation.dispatch({ type: 'POP', payload: { count }, target, source })
      }
      deps.navigation.dispatch({
        type: 'SET_PARAMS',
        target,
        source: routeKey,
        payload: { params }
      })
      return
    }
    const onStack = rootState ? nativeStackReturn(rootState, href) : null
    if (onStack === 'current') {
      return
    }
    if (onStack) {
      deps.navigation.dispatch({
        type: 'POP',
        payload: { count: onStack.count },
        target: onStack.target,
        source: onStack.source
      })
      return
    }
    // Host exits preserve notice params and replace cold deep links at either width.
    if (isHostRouteOf(href, deps.hostId)) {
      deps.router.dismissTo(href)
      return
    }
    // A standalone session takes the host list's place, so Back leaves the host.
    return void (replace || isStandaloneSessionHref(href)
      ? deps.router.replace(href)
      : deps.router.push(href))
  }

  return { openUrlForPage, openPageRoute }
}
