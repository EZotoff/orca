import { memo } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { Gauge } from 'lucide-react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColorScheme, useMobileColors } from '../theme/use-mobile-color-scheme'
import { QuotaBadge } from './quota-badge'
import { quotaEndpointBaseUrlPreference } from './quota-endpoint-preference'
import {
  FUEL_CELL_W,
  FUEL_RAIL_W,
  FUEL_SEAM,
  FUEL_SIZE,
  RUNE_FONT_SIZE,
  fuelPalette
} from './quota-fuel-style'
import {
  QUOTA_WINDOW_DURATION_MS,
  exhaustedCountdownParts,
  quotaLevelFor,
  quotaStripView,
  quotaWindowStates,
  vendorGroupQuotaProviders,
  vendorTimeframeBlocks,
  windowRune,
  type QuotaProviderData,
  type QuotaWindowState
} from './quota-model'
import { useQuotaProviders } from './use-quota-providers'

// The status bar's clock band ends ~4dp above the inset edge; overlap that dead space for the dash's tight top.
const stripTopPad = (topInset: number) => Math.max(topInset - 4, 0)

/** Under the chat top bar on every session screen: one fuel monoblock per provider, codes badge up front. */
export const MobileQuotaStrip = memo(function MobileQuotaStrip({
  topInset = 0
}: {
  /** Status-bar inset to pad when the host screen sits edge-to-edge with no native header. */
  topInset?: number
}) {
  const baseUrl = quotaEndpointBaseUrlPreference.useValue()
  const status = useQuotaProviders(baseUrl)
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const view = quotaStripView(baseUrl, status)
  // No endpoint or no data yet: render nothing; a failed first fetch renders the unreachable chip.
  if (view.kind === 'hidden') {
    return null
  }
  if (view.kind === 'unreachable') {
    const at = formatFailureTime(view.atMs)
    return (
      <View testID="quota-strip" style={[styles.strip, { paddingTop: stripTopPad(topInset) }]}>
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
    <View testID="quota-strip" style={[styles.strip, { paddingTop: stripTopPad(topInset) }]}>
      {degraded ? (
        <View style={styles.degraded}>
          <View style={styles.degradedDot} />
          <Text style={styles.degradedText}>{t('quotaStrip.degraded', 'stale')}</Text>
        </View>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        fadingEdgeLength={0}
        contentContainerStyle={styles.row}
      >
        {vendorGroupQuotaProviders(snapshot.providers).map((accounts, index) => (
          <QuotaProviderFuel
            key={`${accounts[0].providerId}:${index}`}
            accounts={accounts}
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

function QuotaProviderFuel({ accounts, nowMs }: { accounts: QuotaProviderData[]; nowMs: number }) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const lead = accounts[0]
  const usable = accounts.some((account) => account.status === 'ok' && account.windows.length > 0)
  if (!usable) {
    // Unconfigured/error providers have no usage to plot; a bare state word would just be noise.
    return null
  }
  const leadStates = lead.status === 'ok' ? quotaWindowStates(lead.windows) : []
  const windowsText = leadStates
    .map((state) => `${state.shortLabel} ${Math.round(state.usedPercent)}%`)
    .join(', ')
  return (
    <View
      accessible
      accessibilityLabel={t('quotaStrip.providerA11y', '{{name}} quota: {{windows}}', {
        name: lead.name,
        windows: windowsText
      })}
      style={styles.provider}
    >
      <QuotaBadge provider={lead} />
      {accounts.length > 1 ? (
        <View style={styles.clusters}>
          {vendorTimeframeBlocks(accounts).map((block) => (
            <QuotaFuelMonoblock
              key={block.windowId}
              cells={block.cells}
              nowMs={nowMs}
              centerRuneOnly
            />
          ))}
        </View>
      ) : (
        <QuotaFuelMonoblock
          cells={quotaWindowStates(lead.windows).map((window) => ({ account: lead, window }))}
          nowMs={nowMs}
          centerRuneOnly={false}
        />
      )}
    </View>
  )
}

function QuotaFuelMonoblock({
  cells,
  nowMs,
  centerRuneOnly
}: {
  cells: Array<{ account: QuotaProviderData; window: QuotaWindowState | null }>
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
          key={`${cell.account.providerId}:${cell.window?.id ?? 'none'}:${index}`}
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
  const level = quotaLevelFor(w.usedPercent)
  const isEmpty = level === 'locked'
  const remFuel = Math.max(0, 100 - Math.min(100, w.usedPercent))
  const duration = QUOTA_WINDOW_DURATION_MS[w.id]
  const remaining =
    w.resetsAt !== null && duration !== undefined
      ? Math.min(Math.max((w.resetsAt - nowMs) / duration, 0), 1)
      : null
  const elapsed = remaining === null ? null : 1 - remaining
  const railH = elapsed === null || elapsed <= 0 ? 0 : Math.max(1, elapsed * FUEL_SIZE)
  const countdown = isEmpty ? exhaustedCountdownParts(w.resetsAt, nowMs) : null
  const labelColor = isEmpty ? palette.emptyText : palette.labelInk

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
      {!isEmpty ? (
        <View
          style={[
            styles.fill,
            {
              height: `${remFuel}%`,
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
        </View>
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

function countFontSize(value: string): number {
  return Math.max(4.6, +(FUEL_CELL_W * (value.length > 1 ? 0.66 : 0.8)).toFixed(1))
}

function countUnitSize(value: string): number {
  return Math.max(3.8, +(countFontSize(value) * 0.82).toFixed(1))
}

const stylesSheet = themedStyleSheet((colors) => ({
  strip: { backgroundColor: colors.chatCanvas },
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
  monoblock: { flexDirection: 'row', alignItems: 'flex-end', gap: FUEL_SEAM },
  chamber: {
    height: FUEL_SIZE,
    justifyContent: 'flex-end',
    overflow: 'hidden'
  },
  chamberRoundLeft: { borderBottomLeftRadius: 2.5 },
  chamberRoundRight: { borderBottomRightRadius: 2.5 },
  fill: { position: 'absolute', left: FUEL_RAIL_W * 0.65, right: 0, bottom: 0 },
  fillGradient: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  clusters: { flexDirection: 'row', alignItems: 'center', gap: 4.5 },
  meniscus: { position: 'absolute', top: 0, left: 0, right: 0, height: 0.75 },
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
