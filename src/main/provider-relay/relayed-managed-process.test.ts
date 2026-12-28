import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProviderRelayError } from '../daemon/protocol/provider-relay-error'
import {
  EMPTY_RELAY_ATTACH,
  fakeProviderRelayChannel
} from './fake-provider-relay-channel.test-fixture'
import { RelayedProviderChild } from './relayed-provider-child'
import { relayedManagedProcess } from './relayed-managed-process'

const policy = () => ({ idleStopMs: null, markers: [] })

/** An agent whose daemon answers each close from `replies` in turn; its clock is fake. */
async function agentClosedWith(replies: unknown[]) {
  vi.useFakeTimers()
  const relay = fakeProviderRelayChannel({ attach: async () => EMPTY_RELAY_ATTACH })
  const daemon = { daemonInstance: 'daemon-1' }
  const channel = Object.assign(relay.channel, daemon, {
    close: async () => {
      const reply = replies.shift()
      if (reply instanceof Error) {
        throw reply
      }
      return reply
    }
  })
  const child = new RelayedProviderChild({ channel, relayId: 'r', pid: 42, policy })
  await child.start(0)
  const managed = relayedManagedProcess(child)
  const closeAfterGrace = async () => {
    const closing = managed.close()
    await vi.advanceTimersByTimeAsync(15_000)
    return closing
  }
  return { relay, channel, managed, closeAfterGrace }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('relayed managed process', () => {
  it('reports tree unverifiable when relayClose returns closed:false and retries until proven', async () => {
    const replies = [{ closed: false }, { closed: true }]
    let closeCalls = 0
    const relay = fakeProviderRelayChannel({ attach: async () => EMPTY_RELAY_ATTACH })
    const channel = Object.assign(relay.channel, {
      close: async () => {
        closeCalls++
        if (closeCalls === 1) {
          relay.sink().exit({ code: 0, signal: null })
        }
        return replies[closeCalls - 1] ?? { closed: true }
      }
    })
    const child = new RelayedProviderChild({ channel, relayId: 'r-tree', pid: 42, policy })
    await child.start(0)
    const managed = relayedManagedProcess(child)

    await expect(managed.close()).resolves.toEqual({ root: 'exited', tree: 'unverifiable' })
    expect(closeCalls).toBe(1)

    await expect(managed.close()).resolves.toEqual({ root: 'exited', tree: 'exited' })
    expect(closeCalls).toBe(2)
  })

  it.each([
    ['closed:false', { closed: false }],
    ['a reply without a verdict', {}],
    ['a timeout', new Error('Request timed out')],
    ['a transport error', new Error('Connection lost')]
  ])('stays live after %s', async (_name, reply) => {
    const { managed, closeAfterGrace } = await agentClosedWith([reply])

    await expect(closeAfterGrace()).resolves.toEqual({ root: 'live', tree: null })
    expect(managed.rootVerdict).toBe('live')
    expect(managed.exitStatus).toBeNull()
  })

  it('ends the child lost, inside the close wait, when the close receipt says output was abandoned', async () => {
    vi.useFakeTimers()
    const relay = fakeProviderRelayChannel({ attach: async () => EMPTY_RELAY_ATTACH })
    const daemon = { daemonInstance: 'daemon-1', providerRelayCloseReceipt: true }
    const channel = Object.assign(relay.channel, daemon, {
      close: async () => ({
        closed: true,
        receipt: {
          execution: 'exited',
          output: 'abandoned',
          reason: 'drain-timeout',
          lastSeq: 9,
          ackedSeq: 2
        }
      })
    })
    const child = new RelayedProviderChild({ channel, relayId: 'r-abandon', pid: 42, policy })
    await child.start(0)
    const managed = relayedManagedProcess(child)

    let settled = false
    const closing = managed.close().finally(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(12_000)
    expect(settled).toBe(true)
    await expect(closing).resolves.toEqual({ root: 'exited', tree: 'exited' })
    expect(managed.exitStatus?.outcomeLost).toBe(true)
    expect(child.exited?.outputAbandoned).toBe(true)
  })

  it('ends lost when the abandonment arrives as the exit event and the close reply is lost', async () => {
    vi.useFakeTimers()
    const relay = fakeProviderRelayChannel({ attach: async () => EMPTY_RELAY_ATTACH })
    const daemon = { daemonInstance: 'daemon-1', providerRelayCloseReceipt: true }
    const channel = Object.assign(relay.channel, daemon, {
      close: async () => {
        relay.sink().exit({ code: null, signal: null, closed: true, outputAbandoned: true })
        throw new Error('Connection lost')
      }
    })
    const child = new RelayedProviderChild({ channel, relayId: 'r-event', pid: 42, policy })
    await child.start(0)
    const managed = relayedManagedProcess(child)

    const closing = managed.close()
    await vi.advanceTimersByTimeAsync(12_000)
    await expect(closing).resolves.toEqual({ root: 'exited', tree: 'exited' })
    expect(managed.exitStatus?.outcomeLost).toBe(true)
  })

  it('ends cleanly without abandonment when the close is confirmed but no receipt is present', async () => {
    vi.useFakeTimers()
    const relay = fakeProviderRelayChannel({ attach: async () => EMPTY_RELAY_ATTACH })
    const daemon = { daemonInstance: 'daemon-1', providerRelayCloseReceipt: true }
    const channel = Object.assign(relay.channel, daemon, {
      close: async () => ({ closed: true })
    })
    const child = new RelayedProviderChild({ channel, relayId: 'r-bare', pid: 42, policy })
    await child.start(0)
    const managed = relayedManagedProcess(child)

    let settled = false
    const closing = managed.close().finally(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(16_000)
    expect(settled).toBe(true)
    await expect(closing).resolves.toEqual({ root: 'exited', tree: 'exited' })
    expect(managed.exitStatus?.outcomeLost).toBeUndefined()
    expect(child.exited?.closed).toBe(true)
  })

  it('confirms the exit when the owning daemon reports the relay gone after a restart', async () => {
    vi.useFakeTimers()
    const relay = fakeProviderRelayChannel({ attach: async () => EMPTY_RELAY_ATTACH })
    const daemon = { daemonInstance: 'daemon-1' }
    const channel = Object.assign(relay.channel, daemon, {
      close: async () => {
        throw new ProviderRelayError('relay_not_found')
      }
    })
    const child = new RelayedProviderChild({ channel, relayId: 'r-instance', pid: 42, policy })
    await child.start(0)
    const managed = relayedManagedProcess(child)

    const closing = managed.close()
    await vi.advanceTimersByTimeAsync(16_000)
    await expect(closing).resolves.toEqual({ root: 'exited', tree: 'exited' })
    expect(managed.exitStatus?.outcomeLost).toBeUndefined()
  })
})
