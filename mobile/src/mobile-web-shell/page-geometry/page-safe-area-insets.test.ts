import { describe, expect, it } from 'vitest'
import { pageSafeAreaInsets } from './page-safe-area-insets'

const insets = { top: 42, right: 0, bottom: 24, left: 0 }

describe('pageSafeAreaInsets', () => {
  it('passes the status-bar inset through when nothing covers the top', () => {
    expect(pageSafeAreaInsets({ insets, topCovered: false })).toEqual({
      top: 42,
      right: 0,
      bottom: 24,
      left: 0
    })
  })

  it('drops the top inset while the shell covers the top (banner or measured quota band)', () => {
    expect(pageSafeAreaInsets({ insets, topCovered: true })).toEqual({
      top: 0,
      right: 0,
      bottom: 24,
      left: 0
    })
  })
})
