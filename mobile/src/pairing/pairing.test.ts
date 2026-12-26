import { describe, expect, it } from 'vitest'
import { decodePairingUrl, endpointScheme, parsePairingCode } from './pairing'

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
