import { useState, type ReactNode } from 'react'
import { Image, Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useMobileColorScheme, useMobileColors } from '../theme/use-mobile-color-scheme'
import { radii } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { FUEL_SIZE, fuelPalette } from './quota-fuel-style'
import type { QuotaProviderData } from './quota-model'

const ARROW_WIDTH = Math.max(2, +(FUEL_SIZE * 0.13).toFixed(2))
const ARROW_HEIGHT = +(ARROW_WIDTH * 1.32).toFixed(2)

export function QuotaBadge({ provider }: { provider: QuotaProviderData }) {
  const [iconFailed, setIconFailed] = useState(false)
  const styles = useThemedStyles(stylesSheet)
  const symbol = provider.symbol === '' ? provider.name.slice(0, 2).toUpperCase() : provider.symbol
  let box: ReactNode
  if (provider.vendor === 'openai') {
    box = (
      <View style={styles.symbolBox}>
        <OpenAiLogo />
      </View>
    )
  } else if (provider.icon !== null && !iconFailed) {
    box = (
      <View style={styles.symbolBox}>
        <Image
          source={{ uri: provider.icon }}
          resizeMode="contain"
          style={styles.symbolIcon}
          onError={() => setIconFailed(true)}
        />
      </View>
    )
  } else {
    box = (
      <View style={styles.symbolBox}>
        <Text numberOfLines={1} style={styles.symbolText}>
          {symbol}
        </Text>
      </View>
    )
  }
  return (
    <View style={styles.identity}>
      {box}
      <ConcavePointer />
    </View>
  )
}

function ConcavePointer() {
  const scheme = useMobileColorScheme()
  const styles = useThemedStyles(stylesSheet)
  return (
    <Svg width={ARROW_WIDTH} height={ARROW_HEIGHT} viewBox="0 0 6 7.5" style={styles.arrow}>
      <Path d="M0 0.3 L6 3.75 L0 7.2 Q2.0 3.75 0 0.3 Z" fill={fuelPalette(scheme).clock} />
    </Svg>
  )
}

function OpenAiLogo() {
  const colors = useMobileColors()
  return (
    <Svg width={FUEL_SIZE * 0.62} height={FUEL_SIZE * 0.62} viewBox="0 0 24 24">
      <Path d={OPENAI_LOGO_PATH} fill={colors.textMuted} />
    </Svg>
  )
}

// Dash badge special case: the OpenAI mark renders as a vector even when the payload omits the icon.
const OPENAI_LOGO_PATH =
  'M22.282 9.821a5.985 5.985 0 0 0-.516-4.911 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.182a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.998-2.9 6.056 6.056 0 0 0-.748-7.073zm-9.022 12.608a4.476 4.476 0 0 1-2.876-1.04l.142-.08 4.778-2.758a.795.795 0 0 0 .393-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.495 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.844-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.677l5.815 3.354-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786a4.504 4.504 0 0 1-1.648-6.116zm16.597 3.855-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023-.141-.085-4.783-2.758a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.662zm-12.554 1.503V8.385a.076.076 0 0 1 .038-.068l4.83-2.786a4.5 4.5 0 0 1 6.68 4.663zM4.708 17.295a4.485 4.485 0 0 1-2.366-1.973A4.485 4.485 0 0 1 3.085 8.226l4.83 2.786a.766.766 0 0 0 .388.677l5.815 3.354-2.02 1.168a.076.076 0 0 1-.071 0z'

const stylesSheet = themedStyleSheet((colors) => ({
  identity: { flexDirection: 'row', alignItems: 'center' },
  arrow: { marginLeft: 1.2 },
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
    fontSize: Math.max(7, FUEL_SIZE * 0.45),
    fontWeight: '700',
    letterSpacing: 0.4,
    lineHeight: 11
  },
  symbolIcon: { width: FUEL_SIZE * 0.66, height: FUEL_SIZE * 0.66, borderRadius: 3 }
}))
