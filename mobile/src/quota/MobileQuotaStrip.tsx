import { memo } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { Gauge } from 'lucide-react-native'
import Svg, {
  ClipPath,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText
} from 'react-native-svg'
import type { Translate } from '../i18n/mobile-i18n'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { radii, spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColorScheme, useMobileColors } from '../theme/use-mobile-color-scheme'
import { quotaEndpointBaseUrlPreference } from './quota-endpoint-preference'
import {
  QUOTA_WINDOW_DURATION_MS,
  exhaustedCountdownParts,
  quotaLevelFor,
  quotaStripView,
  quotaWindowStates,
  windowRune,
  type QuotaProviderData,
  type QuotaWindowState
} from './quota-model'
import {
  ARROW_H,
  ARROW_W,
  FUEL_CELL_W,
  FUEL_RAIL_W,
  FUEL_SEAM,
  FUEL_SIZE,
  RUNE_FONT_SIZE,
  TEXT_OFFSET_X,
  fuelPalette,
  monoblockCellPath,
  type FuelPalette
} from './quota-fuel-style'
import { useQuotaProviders } from './use-quota-providers'

function statusWord(provider: QuotaProviderData, t: Translate): string {
  if (provider.status === 'unconfigured') {
    return t('quotaStrip.statusUnconfigured', 'unconfigured')
  }
  if (provider.status === 'error') {
    return t('quotaStrip.statusUnavailable', 'unavailable')
  }
  return t('quotaStrip.statusNoData', 'no data')
}

/** Under the chat top bar on every session screen: one fuel monoblock per provider, codes badge up front. */
export const MobileQuotaStrip = memo(function MobileQuotaStrip() {
  const baseUrl = quotaEndpointBaseUrlPreference.useValue()
  const status = useQuotaProviders(baseUrl)
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const view = quotaStripView(baseUrl, status)
  console.log('[quota] strip view:', view.kind)
  // No endpoint or no data yet: render nothing; a failed first fetch renders the unreachable chip.
  if (view.kind === 'hidden') {
    return null
  }
  if (view.kind === 'unreachable') {
    const at = formatFailureTime(view.atMs)
    return (
      <View style={styles.strip}>
        <View
          accessible
          accessibilityLabel={t(
            'quotaStrip.unreachableA11y',
            'Quota endpoint unreachable: {{reason}} at {{time}}',
            { reason: view.reason, time: at }
          )}
          style={styles.chipRow}
        >
          <Gauge size={12} color={colors.statusAmber} />
          <Text style={styles.chipText}>{t('quotaStrip.unreachable', 'unreachable')}</Text>
          <Text numberOfLines={1} style={styles.chipDetail}>
            {view.reason} · {at}
          </Text>
        </View>
      </View>
    )
  }
  const { snapshot, degraded } = view
  return (
    <View style={styles.strip}>
      {degraded ? (
        <View style={styles.degraded}>
          <View style={styles.degradedDot} />
          <Text style={styles.degradedText}>{t('quotaStrip.degraded', 'stale')}</Text>
        </View>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {snapshot.providers.map((provider, index) => (
          <QuotaProviderFuel
            key={`${provider.providerId}:${index}`}
            blockId={`${provider.providerId}:${index}`}
            provider={provider}
            nowMs={status.fetchedAtMs}
          />
        ))}
      </ScrollView>
    </View>
  )
})

function formatFailureTime(atMs: number): string {
  const date = new Date(atMs)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function QuotaProviderFuel({
  blockId,
  provider,
  nowMs
}: {
  blockId: string
  provider: QuotaProviderData
  nowMs: number
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const palette = fuelPalette(useMobileColorScheme())
  const states = quotaWindowStates(provider.windows)
  const usable = provider.status === 'ok' && states.length > 0
  const symbol = provider.symbol === '' ? provider.name.slice(0, 2).toUpperCase() : provider.symbol
  const windowsText = states
    .map((state) => `${state.shortLabel} ${Math.round(state.usedPercent)}%`)
    .join(', ')
  return (
    <View
      accessible
      accessibilityLabel={t('quotaStrip.providerA11y', '{{name}} quota: {{windows}}', {
        name: provider.name,
        windows: usable ? windowsText : statusWord(provider, t)
      })}
      style={styles.provider}
    >
      <View style={styles.identity}>
        <View style={styles.symbolBox}>
          <Text numberOfLines={1} style={styles.symbolText}>
            {symbol}
          </Text>
        </View>
        <Svg width={ARROW_W} height={ARROW_H} viewBox="0 0 6 7.5" style={styles.arrow}>
          <Path d="M0 0.3 L6 3.75 L0 7.2 Q2.0 3.75 0 0.3 Z" fill={palette.clock} />
        </Svg>
      </View>
      {usable ? (
        <QuotaFuelMonoblock blockId={blockId} states={states} nowMs={nowMs} palette={palette} />
      ) : (
        <Text numberOfLines={1} style={styles.statusWord}>
          {statusWord(provider, t)}
        </Text>
      )}
    </View>
  )
}

function QuotaFuelMonoblock({
  blockId,
  states,
  nowMs,
  palette
}: {
  blockId: string
  states: QuotaWindowState[]
  nowMs: number
  palette: FuelPalette
}) {
  const totalW = +(states.length * FUEL_CELL_W + (states.length - 1) * FUEL_SEAM).toFixed(2)
  const gradientId = `quotaOkGrad-${blockId}`
  return (
    <Svg width={totalW} height={FUEL_SIZE} viewBox={`0 0 ${totalW} ${FUEL_SIZE}`}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={palette.okTop} />
          <Stop offset="0.55" stopColor={palette.okMid} />
          <Stop offset="1" stopColor={palette.okBot} />
        </LinearGradient>
      </Defs>
      {states.map((window, index) => (
        <QuotaFuelChamber
          key={`${window.id}:${index}`}
          blockId={blockId}
          gradientId={gradientId}
          window={window}
          index={index}
          count={states.length}
          nowMs={nowMs}
          palette={palette}
        />
      ))}
    </Svg>
  )
}

function QuotaFuelChamber({
  blockId,
  gradientId,
  window: w,
  index,
  count,
  nowMs,
  palette
}: {
  blockId: string
  gradientId: string
  window: QuotaWindowState
  index: number
  count: number
  nowMs: number
  palette: FuelPalette
}) {
  const x = +(index * (FUEL_CELL_W + FUEL_SEAM)).toFixed(2)
  const path = monoblockCellPath(x, FUEL_CELL_W, FUEL_SIZE, index === 0, index === count - 1)
  const level = quotaLevelFor(w.usedPercent)
  const isEmpty = level === 'locked'
  const remFuel = Math.max(0, 100 - Math.min(100, w.usedPercent))
  const fuelH = isEmpty ? 0 : Math.max(1.4, (remFuel / 100) * FUEL_SIZE)
  const duration = QUOTA_WINDOW_DURATION_MS[w.id]
  const remaining =
    w.resetsAt !== null && duration !== undefined
      ? Math.min(Math.max((w.resetsAt - nowMs) / duration, 0), 1)
      : null
  const elapsed = remaining === null ? null : 1 - remaining
  const railH = elapsed === null || elapsed <= 0 ? 0 : Math.max(1, elapsed * FUEL_SIZE)
  const countdown = isEmpty ? exhaustedCountdownParts(w.resetsAt, nowMs) : null
  const fillX = +(x + FUEL_RAIL_W * 0.65).toFixed(2)
  const fillW = Math.max(1, FUEL_CELL_W - FUEL_RAIL_W * 0.65)
  const fillY = +(FUEL_SIZE - fuelH).toFixed(2)
  const textX = +(x + FUEL_CELL_W / 2 + TEXT_OFFSET_X).toFixed(2)
  const clipId = `fuelClip-${blockId}-${w.id}-${index}`
  const numFontSize = countdown
    ? Math.max(4.6, +(FUEL_CELL_W * (countdown.value.length > 1 ? 0.66 : 0.8)).toFixed(1))
    : RUNE_FONT_SIZE
  const unitFontSize = Math.max(3.8, +(numFontSize * 0.82).toFixed(1))
  const dy = +(numFontSize * 0.52).toFixed(2)
  const labelColor = isEmpty ? palette.emptyText : palette.labelInk
  const fillColor = w.suppressed
    ? palette.suppressed
    : level === 'ok'
      ? `url(#${gradientId})`
      : level === 'warn'
        ? palette.warn
        : palette.danger
  const meniscusColor = w.suppressed
    ? palette.suppressed
    : level === 'ok'
      ? palette.okBright
      : level === 'warn'
        ? palette.warnBright
        : palette.dangerBright
  const meniscusOpacity = level === 'ok' ? 0.82 : level === 'warn' ? 0.85 : 0.88
  // Baseline offsets stand in for dominantBaseline="central", which react-native-svg lacks on Android.
  const runeY = +(FUEL_SIZE / 2 + RUNE_FONT_SIZE * 0.34).toFixed(2)
  const valueY = +(FUEL_SIZE / 2 - dy + numFontSize * 0.34).toFixed(2)
  const unitY = +(FUEL_SIZE / 2 + dy + unitFontSize * 0.34).toFixed(2)

  return (
    <G opacity={w.suppressed ? 0.22 : 1}>
      <Defs>
        <ClipPath id={clipId}>
          <Path d={path} />
        </ClipPath>
      </Defs>
      <Path
        d={path}
        fill={isEmpty ? palette.emptyBg : palette.track}
        stroke={isEmpty ? palette.emptyBorder : 'none'}
        strokeWidth={isEmpty ? 0.65 : 0}
      />
      {!isEmpty ? (
        <G clipPath={`url(#${clipId})`}>
          <Rect x={fillX} y={fillY} width={fillW} height={fuelH} fill={fillColor} />
          <Rect
            x={fillX}
            y={fillY}
            width={fillW}
            height={0.75}
            fill={meniscusColor}
            fillOpacity={meniscusOpacity}
          />
        </G>
      ) : null}
      {railH > 0 ? (
        <>
          {/* Stands in for the dash rail glow filter, which react-native-svg lacks. */}
          <Rect
            x={x}
            y={0}
            width={1.6}
            height={railH}
            rx={0.8}
            fill={palette.clock}
            opacity={0.28}
          />
          <Rect
            x={+(x + 0.05).toFixed(2)}
            y={0}
            width={FUEL_RAIL_W}
            height={railH}
            rx={FUEL_RAIL_W / 2}
            fill={palette.clock}
          />
        </>
      ) : null}
      {countdown ? (
        <>
          <SvgText
            x={textX}
            y={valueY}
            fontSize={numFontSize}
            fontWeight="800"
            fontFamily={type.code.fontFamily}
            textAnchor="middle"
            fill={labelColor}
          >
            {countdown.value}
          </SvgText>
          <SvgText
            x={textX}
            y={unitY}
            fontSize={unitFontSize}
            fontWeight="800"
            fontFamily={type.code.fontFamily}
            textAnchor="middle"
            fill={labelColor}
          >
            {countdown.unit}
          </SvgText>
        </>
      ) : (
        <SvgText
          x={textX}
          y={runeY}
          fontSize={RUNE_FONT_SIZE}
          fontWeight="800"
          fontFamily={type.code.fontFamily}
          textAnchor="middle"
          fill={labelColor}
        >
          {windowRune(w)}
        </SvgText>
      )}
    </G>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  strip: { backgroundColor: colors.chatCanvas, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  degraded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xxs
  },
  degradedDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.statusAmber },
  degradedText: { ...type.badge, color: colors.statusAmberText },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md
  },
  chipText: { ...type.badge, color: colors.statusAmberText },
  chipDetail: { ...type.badge, color: colors.textMuted, flexShrink: 1 },
  row: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: 'center' },
  provider: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  symbolBox: {
    width: FUEL_SIZE * 1.06,
    height: FUEL_SIZE,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.mark,
    alignItems: 'center',
    justifyContent: 'center'
  },
  symbolText: {
    color: colors.textMuted,
    fontFamily: type.code.fontFamily,
    fontSize: Math.max(7, FUEL_SIZE * 0.45),
    fontWeight: '700',
    letterSpacing: 0.4,
    lineHeight: 11
  },
  arrow: { marginLeft: 1.2 },
  statusWord: {
    color: colors.textMuted,
    fontFamily: type.code.fontFamily,
    fontSize: 12,
    lineHeight: 14
  }
}))
