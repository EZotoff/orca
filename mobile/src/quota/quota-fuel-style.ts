import type { MobileColorScheme } from '../theme/mobile-theme'

// Fuel style tokens and geometry from ez-omo-dash v1 QuotaStrip (C4 depth gradient,
// fused monoblocks, 0.7px left-wall reset rail, genuinely empty tank).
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
  suppressed: '#8f8f8f'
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
  suppressed: '#8a8a8a'
}

export function fuelPalette(scheme: MobileColorScheme): FuelPalette {
  return scheme === 'dark' ? FUEL_DARK : FUEL_LIGHT
}

export const FUEL_SIZE = 20
export const FUEL_CELL_W = Math.max(6.5, Math.round(FUEL_SIZE * 0.4 * 2) / 2)
export const FUEL_SEAM = 0.9
export const FUEL_RAIL_W = 0.7
export const ARROW_W = Math.max(2, +(FUEL_SIZE * 0.13).toFixed(2))
export const ARROW_H = +(ARROW_W * 1.32).toFixed(2)
export const RUNE_FONT_SIZE = Math.max(5.8, +(FUEL_CELL_W * 0.86).toFixed(1))
export const TEXT_OFFSET_X = Math.max(0.7, +(FUEL_CELL_W * 0.09).toFixed(2))

/** Chamber path for a fused fuel monoblock: flat top corners, rounded bottom corners only on outer edges. */
export function monoblockCellPath(
  x: number,
  width: number,
  height: number,
  roundLeft: boolean,
  roundRight: boolean
): string {
  const r = Math.min(width / 2, 2.5)
  const rightDown = roundRight ? height - r : height
  const bottomLeftX = roundLeft ? x + r : x
  const br = roundRight
    ? `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${(x + width - r).toFixed(2)} ${height.toFixed(2)}`
    : `L ${(x + width).toFixed(2)} ${height.toFixed(2)}`
  const bl = roundLeft
    ? `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${(height - r).toFixed(2)}`
    : `L ${x.toFixed(2)} ${height.toFixed(2)}`
  return `M ${x.toFixed(2)} 0 L ${(x + width).toFixed(2)} 0 L ${(x + width).toFixed(2)} ${rightDown.toFixed(2)} ${br} L ${bottomLeftX.toFixed(2)} ${height.toFixed(2)} ${bl} Z`
}
