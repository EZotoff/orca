import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MAX_INVITE_TTL_MS,
  PairingOfferSchema,
  type PairingOffer
} from '#shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { encodePairingOffer } from '#shared/remote-runtime/pairing/pairing'
import { cleanPastedPairingCode } from '#shared/remote-runtime/pairing/pasted-pairing-code'
import type { Translate } from '../i18n/mobile-i18n'
import { pairingRelay } from '../test-support/pairing-relay-fixture'
import { resolvePairConfirmRouteState } from './pair-confirm-state'
import {
  decodePairingUrl,
  endpointScheme,
  extractPairingCodeFromUrl,
  isExpiredPairingCode,
  parsePairingCode,
  parsePastedPairingCode
} from './pairing'

const PHONE_NOW = 1_700_000_000_000
const translate: Translate = (_key, fallback) => fallback

function relayOffer(inviteExpiresAt: number): PairingOffer {
  return {
    v: 2,
    endpoint: 'ws://192.168.1.20:6768',
    deviceToken: 'device-token',
    publicKeyB64: 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=',
    relay: { ...pairingRelay(), inviteExpiresAt }
  }
}

function offerCode(offer: Record<string, unknown>): string {
  return btoa(JSON.stringify(offer)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const innerOffer = {
  v: 2,
  endpoint: 'ws://10.0.0.5:6768',
  deviceToken: 'tok',
  publicKeyB64: 'pk',
  pairedDeviceId: 'device-1234',
  scope: 'mobile'
}

describe('mobile pairing code parsing', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(PHONE_NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('accepts lagging-clock Relay offers while keeping expiry and desktop TTL strict', () => {
    const serverNow = PHONE_NOW + 5 * 60 * 1000
    const laggedOffer = relayOffer(serverNow + MAX_INVITE_TTL_MS)
    const laggedUrl = encodePairingOffer(laggedOffer, () => serverNow)

    expect(decodePairingUrl(laggedUrl)).toEqual(laggedOffer)
    expect(parsePastedPairingCode(laggedUrl)).toEqual(laggedOffer)
    expect(PairingOfferSchema.safeParse(laggedOffer).success).toBe(false)

    const expiredOffer = relayOffer(PHONE_NOW)
    const expiredUrl = encodePairingOffer(expiredOffer, () => PHONE_NOW - 1_000)

    expect(decodePairingUrl(expiredUrl)).toBeNull()
    expect(parsePastedPairingCode(expiredUrl)).toBeNull()
    expect(isExpiredPairingCode(expiredUrl)).toBe(true)
  })

  it('resolves wrapped, quoted, multiline pasted URLs in extraction and pair-confirm', () => {
    const offer = relayOffer(PHONE_NOW + 5 * 60 * 1000)
    const url = encodePairingOffer(offer, () => PHONE_NOW)
    const wrapped = `"<${url.replace(/.{40}/g, '$&\n ')}>"`

    const cleaned = cleanPastedPairingCode(wrapped)
    expect(extractPairingCodeFromUrl(cleaned)).toBe(url.slice('orca://pair?code='.length))
    expect(resolvePairConfirmRouteState(wrapped, translate)).toEqual({
      kind: 'ready',
      offer,
      errorMessage: ''
    })
  })
})

describe('decodePairingUrl', () => {
  it('decodes a plain pairing URL', () => {
    const url = `orca://pair?code=${offerCode(innerOffer)}`
    expect(decodePairingUrl(url)?.endpoint).toBe('ws://10.0.0.5:6768')
  })

  it('unwraps an offer whose endpoint is itself a pairing URL', () => {
    const wrapper = {
      v: 2,
      endpoint: `orca://pair?code=${offerCode(innerOffer)}`,
      deviceToken: 'wrapper-token',
      publicKeyB64: 'pk',
      pairedDeviceId: 'wrapper-device',
      scope: 'mobile'
    }
    const decoded = decodePairingUrl(`orca://pair?code=${offerCode(wrapper)}`)
    expect(decoded?.endpoint).toBe('ws://10.0.0.5:6768')
    expect(decoded?.deviceToken).toBe('tok')
  })

  it('leaves non-pairing endpoints untouched', () => {
    const offer = { ...innerOffer, endpoint: 'orca://' }
    const decoded = decodePairingUrl(`orca://pair?code=${offerCode(offer)}`)
    expect(decoded?.endpoint).toBe('orca://')
  })
})

describe('endpointScheme', () => {
  it('names the scheme for dial guards', () => {
    expect(endpointScheme('orca://pair?code=x')).toBe('orca')
    expect(endpointScheme('ws://host:6768')).toBe('ws')
    expect(endpointScheme('wss://host')).toBe('wss')
    expect(endpointScheme('https://host')).toBe('https')
    expect(endpointScheme('no-scheme')).toBe('')
  })
})

describe('parsePairingCode', () => {
  it('rejects non-pairing hosts', () => {
    expect(parsePairingCode('orca://other?code=x')).toBeNull()
  })
})
