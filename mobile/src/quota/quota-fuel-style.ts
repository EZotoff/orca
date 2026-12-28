import type { MobileColorScheme } from '../theme/mobile-theme'
import type { QuotaBurnHeat } from './quota-model'

export type FuelWakeTokens = {
  top: string
  bottom: string
  hairline: string
}

export type FuelThermalTokens = {
  cruise: string
  hotGlow: string
  hotCore: string
  criticalGlow: string
  criticalCore: string
  criticalContrastCore: string
}

// Fuel style tokens from ez-omo-dash v1 QuotaStrip (C4 depth gradient family, fused monoblocks,
// 0.7px left-wall reset rail, genuinely empty tank), rendered with native views.
export type FuelPalette = {
  labelInk: string
  clock: string
  emptyBg: string
  emptyBorder: string
  emptyText: string
  track: string
  okTop: string
  okMid: string
  okBot: string
  okBright: string
  warn: string
  warnBright: string
  danger: string
  dangerBright: string
  suppressed: string
  wake: Record<Exclude<QuotaBurnHeat, 'idle'>, FuelWakeTokens>
  thermal: FuelThermalTokens
}

const FUEL_DARK: FuelPalette = {
  labelInk: '#f6f7fb',
  clock: 'rgba(246, 248, 255, 0.96)',
  emptyBg: '#121018',
  emptyBorder: '#6e3538',
  emptyText: '#ff9a9a',
  track: '#161826',
  okTop: '#093830',
  okMid: '#0d4e43',
  okBot: '#177867',
  okBright: '#209983',
  warn: '#f59e0b',
  warnBright: '#fde047',
  danger: '#ff3b3b',
  dangerBright: '#ff9e9e',
  suppressed: '#8f8f8f',
  wake: {
    cruise: {
      top: 'rgba(94, 234, 212, 0.06)',
      bottom: 'rgba(94, 234, 212, 0.26)',
      hairline: 'rgba(94, 234, 212, 0.52)'
    },
    hot: {
      top: 'rgba(251, 191, 36, 0.06)',
      bottom: 'rgba(251, 191, 36, 0.38)',
      hairline: 'rgba(251, 191, 36, 0.62)'
    },
    critical: {
      top: 'rgba(255, 59, 59, 0.07)',
      bottom: 'rgba(255, 59, 59, 0.46)',
      hairline: 'rgba(255, 59, 59, 0.72)'
    }
  },
  thermal: {
    cruise: '#5eead4',
    hotGlow: '#fbbf24',
    hotCore: '#fef9c3',
    criticalGlow: '#ff3b3b',
    criticalCore: '#fff1f2',
    criticalContrastCore: '#ffffff'
  }
}

const FUEL_LIGHT: FuelPalette = {
  labelInk: '#111122',
  clock: 'rgba(30, 41, 59, 0.92)',
  emptyBg: '#f4ecee',
  emptyBorder: '#b86c70',
  emptyText: '#9e2d33',
  track: '#e6e9f2',
  okTop: '#0a6654',
  okMid: '#0f7e68',
  okBot: '#14967c',
  okBright: '#10b981',
  warn: '#d97706',
  warnBright: '#fbbf24',
  danger: '#e11d48',
  dangerBright: '#fb7185',
  suppressed: '#8a8a8a',
  wake: {
    cruise: {
      top: 'rgba(13, 148, 136, 0.06)',
      bottom: 'rgba(13, 148, 136, 0.26)',
      hairline: 'rgba(13, 148, 136, 0.52)'
    },
    hot: {
      top: 'rgba(217, 119, 6, 0.06)',
      bottom: 'rgba(217, 119, 6, 0.38)',
      hairline: 'rgba(217, 119, 6, 0.62)'
    },
    critical: {
      top: 'rgba(225, 29, 72, 0.07)',
      bottom: 'rgba(225, 29, 72, 0.46)',
      hairline: 'rgba(225, 29, 72, 0.72)'
    }
  },
  thermal: {
    cruise: '#0d9488',
    hotGlow: '#d97706',
    hotCore: '#fef9c3',
    criticalGlow: '#e11d48',
    criticalCore: '#fff1f2',
    criticalContrastCore: '#ffffff'
  }
}

export function fuelPalette(scheme: MobileColorScheme): FuelPalette {
  return scheme === 'dark' ? FUEL_DARK : FUEL_LIGHT
}

export const FUEL_SIZE = 20
export const FUEL_CELL_W = Math.max(6.5, Math.round(FUEL_SIZE * 0.4 * 2) / 2)
export const FUEL_SEAM = 0.9
export const FUEL_RAIL_W = 0.7
export const FUEL_FILL_LEFT = FUEL_RAIL_W * 0.65
export const RUNE_FONT_SIZE = Math.max(5.8, +(FUEL_CELL_W * 0.86).toFixed(1))
