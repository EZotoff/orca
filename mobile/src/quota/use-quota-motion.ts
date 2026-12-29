import { useEffect, useRef, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'
import { useReduceMotion } from '../platform/accessibility/use-reduced-motion'
import { FUEL_SIZE } from './quota-fuel-style'
import type { QuotaBurnHeat } from './quota-model'
import { burnCycles, pillFrame, pillMotion } from './quota-motion'

function subscribe(listener: () => void) {
  const subscription = AppState.addEventListener('change', listener)
  return () => subscription.remove()
}

function isActive() {
  return AppState.currentState === 'active'
}

function useSettle(target: number, reduced: boolean) {
  const value = useSharedValue(target)
  const previous = useRef(target)
  useEffect(() => {
    if (!reduced && previous.current === target) {
      return
    }
    previous.current = target
    value.set(
      reduced
        ? target
        : withTiming(target, { duration: 650, easing: Easing.bezier(0.22, 1, 0.36, 1) })
    )
  }, [value, target, reduced])
  return value
}

export function useFuelMotion(heat: QuotaBurnHeat, used: number, wakeHeight: number) {
  const active = useSyncExternalStore(subscribe, isActive, isActive)
  const reduced = useReduceMotion()
  const cycles = burnCycles(heat, active, reduced)
  const clampedUsed = Math.min(100, Math.max(0, used))
  const depth = useSettle((clampedUsed * FUEL_SIZE) / 100, reduced)
  const span = useSettle(wakeHeight, reduced)
  const fill = useAnimatedStyle(() => ({ transform: [{ translateY: depth.get() }] }), [depth])
  const wake = useAnimatedStyle(
    () => ({
      transform: [{ translateY: depth.get() - span.get() }, { scaleY: span.get() / FUEL_SIZE }]
    }),
    [depth, span]
  )
  const hairline = useAnimatedStyle(
    () => ({
      transform: [{ translateY: depth.get() - span.get() }]
    }),
    [depth, span]
  )
  return { fill, wake, hairline, ...cycles }
}

function useCycle(duration: number) {
  const phase = useSharedValue(0)
  useEffect(() => {
    phase.set(0)
    if (duration) {
      phase.set(withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1))
    }
    return () => cancelAnimation(phase)
  }, [duration, phase])
  return phase
}

export function useShimmer(duration: number) {
  const phase = useCycle(duration)
  return useAnimatedStyle(
    () => ({
      transform: [{ translateY: (FUEL_SIZE + 8) * phase.get() - 8 }]
    }),
    [phase]
  )
}

export function useHeartbeat(duration: number) {
  const phase = useCycle(duration)
  return useAnimatedStyle(
    () => ({ opacity: 0.74 + 0.26 * Math.cos(2 * Math.PI * phase.get()) }),
    [phase]
  )
}

export function usePillMotion() {
  const { initial, enterMs, riseMs } = pillMotion(useReduceMotion())
  const enter = useSharedValue(initial)
  const rise = useSharedValue(initial)
  useEffect(() => {
    const easing = Easing.bezier(0.22, 1, 0.36, 1)
    enter.set(enterMs ? withTiming(1, { duration: enterMs, easing }) : 1)
    rise.set(riseMs ? withTiming(1, { duration: riseMs, easing }) : 1)
  }, [enter, rise, enterMs, riseMs])
  const card = useAnimatedStyle(() => pillFrame(enter.get()), [enter])
  const bars = useAnimatedStyle(() => ({ transform: [{ scaleY: rise.get() }] }), [rise])
  return { card, bars }
}
