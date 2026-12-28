import { memo, useCallback, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View, type HostInstance } from 'react-native'
import { Gauge } from 'lucide-react-native'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { feedback, spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { QuotaBadge } from './quota-badge'
import { quotaEndpointBaseUrlPreference } from './quota-endpoint-preference'
import { FUEL_SIZE } from './quota-fuel-style'
import { QuotaFuelMonoblock } from './QuotaFuelMonoblock'
import {
  quotaStripView,
  quotaWindowStates,
  vendorGroupQuotaProviders,
  vendorTimeframeBlocks,
  type QuotaProviderData
} from './quota-model'
import { QuotaTelemetryPill } from './QuotaTelemetryPill'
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
  const stripRef = useRef<HostInstance | null>(null)
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null)
  const [anchorTop, setAnchorTop] = useState(() => stripTopPad(topInset) + FUEL_SIZE + 8)
  const closeTelemetry = useCallback(() => setSelectedGroupKey(null), [])
  const toggleGroup = useCallback(
    (groupKey: string) => {
      if (selectedGroupKey === groupKey) {
        closeTelemetry()
        return
      }
      const fallbackTop = stripTopPad(topInset) + FUEL_SIZE + 8
      const node = stripRef.current
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((_x, y, _w, h) => {
          if (Number.isFinite(y) && Number.isFinite(h) && h > 0) {
            setAnchorTop(Math.max(fallbackTop, Math.min(y + h + 6, 160)))
          } else {
            setAnchorTop(fallbackTop)
          }
        })
      } else {
        setAnchorTop(fallbackTop)
      }
      setSelectedGroupKey(groupKey)
    },
    [topInset, selectedGroupKey, closeTelemetry]
  )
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
  const groups = vendorGroupQuotaProviders(snapshot.providers)
  const selectedAccounts =
    selectedGroupKey === null
      ? null
      : (groups.find((accounts) => providerGroupKey(accounts) === selectedGroupKey) ?? null)
  return (
    <View
      ref={stripRef}
      testID="quota-strip"
      style={[styles.strip, { paddingTop: stripTopPad(topInset) }]}
    >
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
        {groups.map((accounts) => {
          const groupKey = providerGroupKey(accounts)
          return (
            <QuotaProviderFuel
              key={groupKey}
              groupKey={groupKey}
              accounts={accounts}
              nowMs={status.fetchedAtMs}
              onPress={toggleGroup}
            />
          )
        })}
      </ScrollView>
      {selectedAccounts ? (
        <QuotaTelemetryPill
          accounts={selectedAccounts}
          nowMs={status.fetchedAtMs}
          anchorTop={anchorTop}
          onClose={closeTelemetry}
        />
      ) : null}
    </View>
  )
})

function providerGroupKey(accounts: QuotaProviderData[]): string {
  return accounts[0].vendor ?? accounts[0].providerId
}

function formatFailureTime(atMs: number): string {
  const date = new Date(atMs)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function QuotaProviderFuel({
  groupKey,
  accounts,
  nowMs,
  onPress
}: {
  groupKey: string
  accounts: QuotaProviderData[]
  nowMs: number
  onPress: (groupKey: string) => void
}) {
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
    <Pressable
      testID={`quota-provider-${groupKey}`}
      accessible
      accessibilityRole="button"
      accessibilityLabel={t('quotaStrip.providerA11y', '{{name}} quota: {{windows}}', {
        name: lead.name,
        windows: windowsText
      })}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      onPress={() => onPress(groupKey)}
      style={({ pressed }) => [styles.provider, pressed && styles.providerPressed]}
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
    </Pressable>
  )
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
  providerPressed: { opacity: feedback.pressedOpacity },
  clusters: { flexDirection: 'row', alignItems: 'center', gap: 4.5 }
}))
