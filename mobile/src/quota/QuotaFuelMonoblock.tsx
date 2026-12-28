import Animated from 'react-native-reanimated'
import { useFuelMotion, useHeartbeat, useShimmer } from './use-quota-motion'
import { Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColorScheme } from '../theme/use-mobile-color-scheme'
import {
  FUEL_CELL_W,
  FUEL_FILL_LEFT,
  FUEL_RAIL_W,
  FUEL_SEAM,
  FUEL_SIZE,
  RUNE_FONT_SIZE,
  fuelPalette,
  type FuelPalette
} from './quota-fuel-style'
import {
  QUOTA_WINDOW_DURATION_MS,
  computeDrainWake,
  exhaustedCountdownParts,
  meniscusHeatFor,
  quotaLevelFor,
  windowRune,
  type QuotaBurnHeat,
  type QuotaLevel,
  type QuotaProviderData,
  type QuotaWindowState
} from './quota-model'

export function QuotaFuelMonoblock({
  cells,
  nowMs,
  centerRuneOnly
}: {
  cells: { account: QuotaProviderData; window: QuotaWindowState | null }[]
  nowMs: number
  centerRuneOnly: boolean
}) {
  const scheme = useMobileColorScheme()
  const palette = fuelPalette(scheme)
  const styles = useThemedStyles(stylesSheet)
  const centerIdx = Math.floor((cells.length - 1) / 2)
  return (
    <View
      style={[
        styles.monoblock,
        {
          backgroundColor: palette.track,
          borderBottomLeftRadius: 2.5,
          borderBottomRightRadius: 2.5,
          overflow: 'hidden'
        }
      ]}
    >
      {cells.map((cell, index) => (
        <QuotaFuelChamber
          key={`${cell.account.providerId}:${cell.window?.id ?? 'none'}`}
          cell={cell}
          index={index}
          count={cells.length}
          nowMs={nowMs}
          showRune={!centerRuneOnly || index === centerIdx}
        />
      ))}
    </View>
  )
}

function QuotaFuelChamber({
  cell,
  index,
  count,
  nowMs,
  showRune
}: {
  cell: { account: QuotaProviderData; window: QuotaWindowState | null }
  index: number
  count: number
  nowMs: number
  showRune: boolean
}) {
  const scheme = useMobileColorScheme()
  const palette = fuelPalette(scheme)
  const styles = useThemedStyles(stylesSheet)
  const w = cell.window
  const roundLeft = index === 0
  const roundRight = index === count - 1
  const used = w?.usedPercent ?? 0
  const level = quotaLevelFor(used)
  const isEmpty = level === 'locked'
  const wake = computeDrainWake({
    usedPercent: used,
    burn: w?.burn,
    suppressed: w?.suppressed,
    chamberHeight: FUEL_SIZE
  })
  const heat = meniscusHeatFor(w?.burn, { isEmpty, suppressed: w?.suppressed })
  const motion = useFuelMotion(heat, used, wake?.height ?? 0)
  if (!w) {
    // Account lacks this timeframe: an unknown dim slot keeps the cluster geometry (dash unknown level).
    return (
      <View
        style={[
          styles.chamber,
          roundLeft && styles.chamberRoundLeft,
          roundRight && styles.chamberRoundRight,
          { width: FUEL_CELL_W, backgroundColor: palette.track, opacity: 0.45 }
        ]}
      />
    )
  }
  const duration = QUOTA_WINDOW_DURATION_MS[w.id]
  const remaining =
    w.resetsAt !== null && duration !== undefined
      ? Math.min(Math.max((w.resetsAt - nowMs) / duration, 0), 1)
      : null
  const elapsed = remaining === null ? null : 1 - remaining
  const railH = elapsed === null || elapsed <= 0 ? 0 : Math.max(1, elapsed * FUEL_SIZE)
  const countdown = isEmpty ? exhaustedCountdownParts(w.resetsAt, nowMs) : null
  const labelColor = isEmpty ? palette.emptyInk : palette.labelInk

  return (
    <View
      style={[
        styles.chamber,
        roundLeft && styles.chamberRoundLeft,
        roundRight && styles.chamberRoundRight,
        { width: FUEL_CELL_W, opacity: w.suppressed ? 0.22 : 1 },
        isEmpty
          ? {
              backgroundColor: palette.emptyBg,
              borderWidth: 0.65,
              borderColor: palette.emptyBorder
            }
          : { backgroundColor: palette.track }
      ]}
    >
      {wake ? (
        <>
          <Animated.View
            testID="quota-drain-wake"
            pointerEvents="none"
            style={[styles.wake, motion.wake]}
          >
            <LinearGradient
              style={styles.fillGradient}
              colors={[palette.wake[wake.heat].top, palette.wake[wake.heat].bottom]}
              locations={[0, 1]}
            />
            {motion.shimmer ? (
              <DrainShimmer duration={motion.shimmer} color={palette.wake[wake.heat].hairline} />
            ) : null}
          </Animated.View>
          <Animated.View
            testID="quota-drain-wake-hairline"
            style={[
              styles.wakeHairline,
              motion.hairline,
              { backgroundColor: palette.wake[wake.heat].hairline }
            ]}
          />
        </>
      ) : null}
      {!isEmpty ? (
        <Animated.View
          style={[
            styles.fill,
            motion.fill,
            {
              backgroundColor:
                level === 'warn'
                  ? palette.warn
                  : level === 'danger'
                    ? palette.danger
                    : palette.okBot
            }
          ]}
        >
          {level === 'ok' ? (
            <LinearGradient
              style={styles.fillGradient}
              colors={[palette.okTop, palette.okMid, palette.okBot]}
              locations={[0, 0.55, 1]}
            />
          ) : null}
          <QuotaThermalMeniscus
            heartbeat={motion.heartbeat}
            heat={heat}
            level={level}
            palette={palette}
          />
        </Animated.View>
      ) : null}
      {railH > 0 ? <View style={[styles.rail, { height: railH }]} /> : null}
      {countdown ? (
        <>
          <Text
            style={[
              styles.countValue,
              { color: labelColor, fontSize: countFontSize(countdown.value) }
            ]}
          >
            {countdown.value}
          </Text>
          <Text
            style={[
              styles.countUnit,
              { color: labelColor, fontSize: countUnitSize(countdown.value) }
            ]}
          >
            {countdown.unit}
          </Text>
        </>
      ) : showRune ? (
        <Text style={[styles.rune, { color: labelColor }]}>{windowRune(w)}</Text>
      ) : null}
    </View>
  )
}

function DrainShimmer({ duration, color }: { duration: number; color: string }) {
  const style = useShimmer(duration)
  return (
    <Animated.View testID="quota-drain-shimmer" style={[{ height: 8, opacity: 0.78 }, style]}>
      <LinearGradient
        style={{ flex: 1 }}
        colors={['transparent', color, 'transparent']}
        locations={[0, 0.5, 1]}
      />
    </Animated.View>
  )
}

function QuotaThermalMeniscus({
  heartbeat,
  heat,
  level,
  palette
}: {
  heat: QuotaBurnHeat
  heartbeat: number
  level: QuotaLevel
  palette: FuelPalette
}) {
  const styles = useThemedStyles(stylesSheet)
  if (heat === 'idle') {
    return (
      <View
        style={[
          styles.meniscus,
          {
            backgroundColor:
              level === 'warn'
                ? palette.warnBright
                : level === 'danger'
                  ? palette.dangerBright
                  : palette.okBright,
            opacity: level === 'warn' ? 0.85 : level === 'danger' ? 0.88 : 0.82
          }
        ]}
      />
    )
  }
  if (heat === 'cruise') {
    return (
      <View
        testID="quota-meniscus-cruise"
        style={[styles.meniscusCruise, { backgroundColor: palette.thermal.cruise }]}
      />
    )
  }
  if (heat === 'hot') {
    return (
      <View
        testID="quota-meniscus-hot"
        style={[styles.meniscusHot, { backgroundColor: palette.thermal.hotGlow }]}
      >
        <View style={[styles.meniscusHotCore, { backgroundColor: palette.thermal.hotCore }]} />
      </View>
    )
  }
  const coreColor =
    level === 'warn' || level === 'danger'
      ? palette.thermal.criticalContrastCore
      : palette.thermal.criticalCore
  return (
    <View
      testID="quota-meniscus-critical"
      style={[styles.meniscusCritical, { backgroundColor: palette.thermal.criticalGlow }]}
    >
      {heartbeat > 0 ? (
        <CriticalMeniscusCore duration={heartbeat} color={coreColor} />
      ) : (
        <View
          testID="quota-critical-core"
          style={[styles.meniscusCriticalCore, { backgroundColor: coreColor }]}
        />
      )}
    </View>
  )
}

function CriticalMeniscusCore({ duration, color }: { duration: number; color: string }) {
  const pulse = useHeartbeat(duration)
  const styles = useThemedStyles(stylesSheet)
  return (
    <Animated.View
      testID="quota-critical-core"
      style={[pulse, styles.meniscusCriticalCore, { backgroundColor: color }]}
    />
  )
}

function countFontSize(value: string): number {
  return Math.max(4.6, +(FUEL_CELL_W * (value.length > 1 ? 0.66 : 0.8)).toFixed(1))
}

function countUnitSize(value: string): number {
  return Math.max(3.8, +(countFontSize(value) * 0.82).toFixed(1))
}

const stylesSheet = themedStyleSheet(() => ({
  monoblock: { flexDirection: 'row', alignItems: 'flex-end', gap: FUEL_SEAM },
  chamber: {
    height: FUEL_SIZE,
    justifyContent: 'flex-end',
    overflow: 'hidden'
  },
  chamberRoundLeft: { borderBottomLeftRadius: 2.5 },
  chamberRoundRight: { borderBottomRightRadius: 2.5 },
  wake: {
    top: 0,
    height: FUEL_SIZE,
    transformOrigin: 'center top',
    overflow: 'hidden',
    position: 'absolute',
    left: FUEL_FILL_LEFT,
    right: 0
  },
  wakeHairline: { position: 'absolute', top: 0, left: FUEL_FILL_LEFT, right: 0, height: 0.6 },
  fill: { height: FUEL_SIZE, position: 'absolute', left: FUEL_FILL_LEFT, right: 0, bottom: 0 },
  fillGradient: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  meniscus: { position: 'absolute', top: 0, left: 0, right: 0, height: 0.75 },
  meniscusCruise: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.1, opacity: 0.92 },
  meniscusHot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.6,
    opacity: 0.96,
    justifyContent: 'center'
  },
  meniscusHotCore: { width: '100%', height: 0.7 },
  meniscusCritical: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.9,
    opacity: 0.98,
    justifyContent: 'center'
  },
  meniscusCriticalCore: { width: '100%', height: 1 },
  rail: {
    position: 'absolute',
    left: 0.5,
    top: 0,
    width: FUEL_RAIL_W,
    borderRadius: FUEL_RAIL_W / 2,
    backgroundColor: 'rgba(255, 255, 255, 0.85)'
  },
  rune: {
    position: 'absolute',
    top: 0,
    width: '100%',
    textAlign: 'center',
    fontSize: RUNE_FONT_SIZE,
    lineHeight: FUEL_SIZE,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontFamily: type.code.fontFamily
  },
  countValue: {
    position: 'absolute',
    top: 0,
    width: '100%',
    textAlign: 'center',
    lineHeight: FUEL_SIZE / 2,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontFamily: type.code.fontFamily
  },
  countUnit: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    textAlign: 'center',
    lineHeight: FUEL_SIZE / 2,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontFamily: type.code.fontFamily
  }
}))
