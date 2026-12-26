import { memo } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { spacing, type, type MobilePalette } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { quotaEndpointBaseUrlPreference } from './quota-endpoint-preference'
import {
  quotaLevelFor,
  sortQuotaWindows,
  windowDisplayLabel,
  type QuotaLevel,
  type QuotaProviderData,
  type QuotaWindowData
} from './quota-model'
import { useQuotaProviders } from './use-quota-providers'

// Usage colour per level, ported from OC Beacon's QuotaIndicatorRow thresholds.
function levelColor(colors: MobilePalette, level: QuotaLevel): string {
  switch (level) {
    case 'ok':
      return colors.statusGreen
    case 'warn':
      return colors.statusAmber
    case 'danger':
      return colors.statusRed
    case 'locked':
      return colors.textMuted
  }
}

/** Under the chat top bar on every session screen: one compact group per provider symbol, one bar per window. */
export const MobileQuotaStrip = memo(function MobileQuotaStrip() {
  const baseUrl = quotaEndpointBaseUrlPreference.useValue()
  const { snapshot, degraded, fetchedAtMs } = useQuotaProviders(baseUrl)
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  // No endpoint or nothing fetched yet: render nothing, so no empty gap.
  if (baseUrl === '' || snapshot === null || snapshot.providers.length === 0) {
    return null
  }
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
          <QuotaProviderGroup
            key={`${provider.providerId}:${index}`}
            provider={provider}
            nowMs={fetchedAtMs}
          />
        ))}
      </ScrollView>
    </View>
  )
})

function QuotaProviderGroup({ provider, nowMs }: { provider: QuotaProviderData; nowMs: number }) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const windows = sortQuotaWindows(provider.windows)
  const windowsText = windows
    .map((window) => `${window.shortLabel} ${Math.round(window.usedPercent)}%`)
    .join(', ')
  return (
    <View
      accessible
      accessibilityLabel={t('quotaStrip.providerA11y', '{{name}} quota: {{windows}}', {
        name: provider.name,
        windows: windowsText
      })}
      style={styles.provider}
    >
      <Text numberOfLines={1} style={styles.symbol}>
        {provider.symbol === '' ? provider.name : provider.symbol}
      </Text>
      {windows.map((window) => (
        <QuotaWindowBar key={window.id} window={window} nowMs={nowMs} />
      ))}
    </View>
  )
}

function QuotaWindowBar({ window, nowMs }: { window: QuotaWindowData; nowMs: number }) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const color = levelColor(colors, quotaLevelFor(window.usedPercent))
  const width = `${Math.min(100, Math.max(0, window.usedPercent))}%`
  return (
    <View style={styles.window}>
      <View style={styles.track}>
        <View style={[styles.fill, { width, backgroundColor: color }]} />
      </View>
      <Text numberOfLines={1} style={[styles.windowLabel, { color }]}>
        {windowDisplayLabel(window, nowMs)}
      </Text>
    </View>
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
  row: { gap: spacing.md, paddingHorizontal: spacing.md, alignItems: 'center' },
  provider: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  symbol: { ...type.buttonCompact, color: colors.textSecondary },
  window: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  track: {
    width: 28,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.translucentFill,
    overflow: 'hidden'
  },
  fill: { height: '100%', borderRadius: 2 },
  windowLabel: { ...type.badge, fontVariant: ['tabular-nums'] }
}))
