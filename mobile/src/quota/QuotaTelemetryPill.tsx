import Animated from 'react-native-reanimated'
import { usePillMotion } from './use-quota-motion'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'
import { X } from 'lucide-react-native'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { feedback, radii, spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColorScheme, useMobileColors } from '../theme/use-mobile-color-scheme'
import { QuotaBadge } from './quota-badge'
import { fuelPalette, type FuelPalette } from './quota-fuel-style'
import {
  formatBurnSummary,
  formatRunwayVerdict,
  quotaLevelFor,
  quotaWindowStates,
  windowRune,
  type QuotaProviderData,
  type QuotaRunwayTone,
  type QuotaWindowState
} from './quota-model'

const SPARK_HEIGHT = 14
const SPARK_BAR_WIDTH = 3

export type QuotaTelemetryPillProps = {
  accounts: QuotaProviderData[] | null
  nowMs: number
  anchorTop: number
  onClose: () => void
}

/** Floating tap-to-inspect telemetry pill rendered in a transparent Modal so the 20dp strip band layout never changes. */
export function QuotaTelemetryPill({
  accounts,
  nowMs,
  anchorTop,
  onClose
}: QuotaTelemetryPillProps) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const scheme = useMobileColorScheme()
  const palette = fuelPalette(scheme)

  const motion = usePillMotion()
  const usableAccounts = (accounts ?? []).filter(
    (account) => account.status === 'ok' && account.windows.length > 0
  )
  const visible = usableAccounts.length > 0
  if (!visible) {
    return null
  }
  const lead = usableAccounts[0]
  const multiAccount = usableAccounts.length > 1
  const headerTitle = multiAccount ? (lead.vendor ?? lead.name) : lead.name

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlayRoot} pointerEvents="box-none">
        <Pressable
          testID="quota-telemetry-backdrop"
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('quotaStrip.closeTelemetry', 'Close quota details')}
        />
        <View style={[styles.cardAnchor, { top: anchorTop }]} pointerEvents="box-none">
          <Animated.View
            testID="quota-telemetry-pill"
            style={[styles.card, motion.card]}
            accessibilityRole="summary"
          >
            <View style={styles.header}>
              <View style={styles.headerIdentity}>
                <QuotaBadge provider={lead} />
                <Text numberOfLines={1} style={styles.headerTitle}>
                  {headerTitle}
                </Text>
                {multiAccount ? (
                  <Text style={styles.accountCount}>
                    {t('quotaStrip.accountsCount', '{{count}} accounts', {
                      count: usableAccounts.length
                    })}
                  </Text>
                ) : null}
              </View>
              <Pressable
                testID="quota-telemetry-close"
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('quotaStrip.closeTelemetry', 'Close quota details')}
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <X size={15} color={colors.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={styles.bodyScroll}
              contentContainerStyle={styles.bodyContent}
            >
              {usableAccounts.map((account, accountIndex) => (
                <View
                  key={`${account.providerId}:${accountIndex}`}
                  style={[styles.accountSection, accountIndex > 0 && styles.accountDivider]}
                >
                  {multiAccount ? (
                    <Text numberOfLines={1} style={styles.accountName}>
                      {account.name}
                    </Text>
                  ) : null}
                  {quotaWindowStates(account.windows).map((window, windowIndex) => (
                    <QuotaTelemetryWindowRow
                      key={`${account.providerId}:${window.id}:${windowIndex}`}
                      window={window}
                      nowMs={nowMs}
                      palette={palette}
                      bars={motion.bars}
                    />
                  ))}
                </View>
              ))}
            </ScrollView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  )
}

function QuotaTelemetryWindowRow({
  bars,
  window,
  nowMs,
  palette
}: {
  bars: ReturnType<typeof usePillMotion>['bars']
  window: QuotaWindowState
  nowMs: number
  palette: FuelPalette
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const level = quotaLevelFor(window.usedPercent)
  const remFuel = Math.max(0, Math.round(100 - Math.min(100, window.usedPercent)))
  const burnSummary = formatBurnSummary(window.burn)
  const verdict = formatRunwayVerdict(window, nowMs)
  const verdictColor = runwayToneColor(verdict.tone, palette, colors.textSecondary)
  const remColor =
    level === 'locked'
      ? palette.emptyInk
      : level === 'danger'
        ? palette.danger
        : level === 'warn'
          ? palette.warn
          : palette.okBright
  const sparkPoints = window.burn?.sparkRemainingPct ?? []
  const sparkColor = sparkBarColor(window, palette)

  return (
    <View testID={`quota-telemetry-window-${window.id}`} style={styles.windowRow}>
      <View style={styles.windowTop}>
        <View style={styles.windowStats}>
          <Text style={styles.windowLabel}>{window.shortLabel || windowRune(window)}</Text>
          <Text style={[styles.windowRemaining, { color: remColor }]}>{remFuel}%</Text>
          {burnSummary ? (
            <Text numberOfLines={1} style={styles.windowBurnSummary}>
              {burnSummary}
            </Text>
          ) : null}
        </View>
        {sparkPoints.length > 0 ? (
          <Animated.View testID="quota-telemetry-sparkline" style={[styles.sparkline, bars]}>
            {sparkPoints.map((pct, index) => {
              const barHeight = Math.max(1.5, Math.round((pct / 100) * SPARK_HEIGHT * 2) / 2)
              const opacity =
                index === sparkPoints.length - 1
                  ? 1
                  : 0.45 + (index / Math.max(1, sparkPoints.length - 1)) * 0.35
              return (
                <View
                  key={sparkPoints.length - 1 - index}
                  style={[
                    styles.sparkBar,
                    { height: barHeight, backgroundColor: sparkColor, opacity }
                  ]}
                />
              )
            })}
          </Animated.View>
        ) : null}
      </View>
      <View style={styles.verdictRow}>
        <View style={[styles.verdictDot, { backgroundColor: verdictColor }]} />
        <Text numberOfLines={1} style={[styles.verdictText, { color: verdictColor }]}>
          {verdict.text}
        </Text>
      </View>
    </View>
  )
}

function runwayToneColor(tone: QuotaRunwayTone, palette: FuelPalette, idleColor: string): string {
  if (tone === 'critical') {
    return palette.thermal.criticalGlow
  }
  if (tone === 'warn') {
    return palette.thermal.hotGlow
  }
  if (tone === 'safe') {
    return palette.okBright
  }
  if (tone === 'locked') {
    return palette.emptyInk
  }
  return idleColor
}

function sparkBarColor(window: QuotaWindowState, palette: FuelPalette): string {
  const heat = window.burn?.heat ?? 'idle'
  if (heat === 'critical') {
    return palette.thermal.criticalGlow
  }
  if (heat === 'hot') {
    return palette.thermal.hotGlow
  }
  if (heat === 'cruise') {
    return palette.thermal.cruise
  }
  const level = quotaLevelFor(window.usedPercent)
  if (level === 'locked') {
    return palette.emptyInk
  }
  if (level === 'danger') {
    return palette.danger
  }
  if (level === 'warn') {
    return palette.warn
  }
  return palette.okBright
}

const stylesSheet = themedStyleSheet((colors) => ({
  overlayRoot: {
    flex: 1
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.42)'
  },
  cardAnchor: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'center'
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.composerSurface,
    borderRadius: radii.surface,
    borderWidth: 1,
    borderColor: colors.floatingCardBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    elevation: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingBottom: spacing.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.separator
  },
  headerIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flex: 1,
    minWidth: 0
  },
  headerTitle: {
    ...type.sectionHeader,
    color: colors.textPrimary,
    flexShrink: 1
  },
  accountCount: {
    ...type.badge,
    color: colors.textMuted
  },
  closeButton: {
    padding: spacing.xxs,
    borderRadius: radii.pill
  },
  pressed: {
    opacity: feedback.pressedOpacity
  },
  bodyScroll: {
    maxHeight: 340
  },
  bodyContent: {
    paddingTop: spacing.xs + 2,
    gap: spacing.sm
  },
  accountSection: {
    gap: spacing.xs + 2
  },
  accountDivider: {
    paddingTop: spacing.xs + 2,
    borderTopWidth: 1,
    borderTopColor: colors.separator
  },
  accountName: {
    ...type.badge,
    color: colors.textSecondary
  },
  windowRow: {
    gap: 2
  },
  windowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  windowStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flex: 1,
    minWidth: 0
  },
  windowLabel: {
    ...type.badge,
    color: colors.textPrimary,
    fontFamily: type.code.fontFamily,
    minWidth: 22
  },
  windowRemaining: {
    ...type.badge,
    fontFamily: type.code.fontFamily,
    fontVariant: ['tabular-nums'],
    minWidth: 30
  },
  windowBurnSummary: {
    ...type.badge,
    fontWeight: '400',
    fontFamily: type.code.fontFamily,
    fontVariant: ['tabular-nums'],
    color: colors.textSecondary,
    flexShrink: 1
  },
  sparkline: {
    transformOrigin: 'center bottom',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1.5,
    height: SPARK_HEIGHT,
    paddingBottom: 0.5
  },
  sparkBar: {
    width: SPARK_BAR_WIDTH,
    borderRadius: 1
  },
  verdictRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 1,
    paddingLeft: 1
  },
  verdictDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5
  },
  verdictText: {
    ...type.badge,
    fontWeight: '500',
    flexShrink: 1
  }
}))
