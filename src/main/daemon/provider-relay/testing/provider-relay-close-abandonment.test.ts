import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ManagedProviderProcess } from '../../../provider-process/managed-provider-process'
import type { ProviderProcessCloseResult } from '../../../provider-process/provider-process-close'
import { forgetListedProviderRelayChat } from '../../../provider-relay/provider-relay-launch-inventory'
import { installProviderRelayRoute } from '../../../provider-relay/provider-relay-route'
import { installProviderRelayRunGate } from '../../../provider-relay/provider-relay-run-liveness'
import { ProviderRelayHost } from '../provider-relay-host'
import { RELAY_CLOSE_DRAIN_WAIT_MS } from '../provider-relay-stdout-pipe'

const tempDirs: string[] = []
type LogEvent = { event: string; details?: Record<string, unknown> }

afterEach(async () => {
  installProviderRelayRunGate(null)
  installProviderRelayRoute(null)
  vi.useRealTimers()
  forgetListedProviderRelayChat('chat-abandon')
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

type ScriptedAgent = {
  stdout: PassThrough
  stderr: PassThrough
  stdin: PassThrough
}

/** A scripted child whose stdout is a live stream; `close()` proves root and tree exited. */
function scriptedAgent(nextCloseResult: () => ProviderProcessCloseResult): {
  agent: ScriptedAgent
  spawn: () => ManagedProviderProcess
} {
  const child = Object.assign(new EventEmitter(), {
    pid: 42_421,
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    ready: Promise.resolve()
  })
  const exitListeners: ((exit: { code: number | null; signal: NodeJS.Signals | null }) => void)[] =
    []
  let exited = false
  let lastCloseResult: ProviderProcessCloseResult | null = null
  let exitStatus: { code: number | null; signal: NodeJS.Signals | null } | null = null
  let resolveExit = (): void => {}
  const exitPromise = new Promise<void>((resolve) => {
    resolveExit = resolve
  })
  const managed = {
    child,
    supervised: false,
    processless: false,
    get rootVerdict() {
      return exited ? 'exited' : 'live'
    },
    get rootExitObserved() {
      return exited
    },
    get lastCloseResult() {
      return lastCloseResult
    },
    get exitStatus() {
      return exitStatus
    },
    exitPromise,
    executableMissing: false,
    spawnAbsence: null,
    stderrTail: () => '',
    onExit: (listener: (exit: { code: number | null; signal: NodeJS.Signals | null }) => void) => {
      exitListeners.push(listener)
    },
    terminateTree: async () => ({ root: 'exited', tree: 'exited' }),
    close: async () => {
      const result = nextCloseResult()
      lastCloseResult = result
      if (result.root === 'exited' && !exited) {
        exited = true
        exitStatus = { code: 0, signal: null }
        // A paused pipe holds its `end` back, so the unread tail stays buffered.
        child.stdout.end()
        for (const listener of exitListeners) {
          listener(exitStatus)
        }
        resolveExit()
      }
      return result
    },
    closeWriter: async () => nextCloseResult()
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ProviderRelay uses only these ManagedProviderProcess members.
  return {
    agent: { stdout: child.stdout, stderr: child.stderr, stdin: child.stdin },
    spawn: () => managed as unknown as ManagedProviderProcess
  }
}

/** The daemon's event stream for one attached client, with writes captured. */
function unackingClientStream(): {
  stream: Parameters<ProviderRelayHost['attach']>[1]
  sent: string[]
} {
  const underlying = new PassThrough()
  // Consumed, so replay sends never stall on this socket's drain.
  underlying.on('data', () => {})
  const sent: string[] = []
  const socket = {
    write: (chunk: string | Uint8Array): unknown => {
      sent.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))
      return underlying.write(chunk)
    },
    once: underlying.once.bind(underlying),
    off: underlying.off.bind(underlying),
    get destroyed() {
      return underlying.destroyed
    },
    get writableNeedDrain() {
      return underlying.writableNeedDrain
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the object is a complete ProviderRelayStream over a PassThrough; attach only reads these members.
  return { stream: { socket } as Parameters<ProviderRelayHost['attach']>[1], sent }
}

async function relayHostOver(
  spawn: () => ManagedProviderProcess,
  log: LogEvent[]
): Promise<{ host: ProviderRelayHost; dir: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'orca-relay-close-abandon-'))
  tempDirs.push(dir)
  const host = new ProviderRelayHost({
    runtimeDir: dir,
    appVersion: '1.0.0',
    entryPath: null,
    platform: 'linux',
    acceptsWork: () => true,
    onLiveCountChanged: () => {},
    log: (event, details) => void log.push({ event, details }),
    prepareDirectory: async () => ({
      directory: dir,
      spawn,
      reaper: () => ({
        capture: async () => {},
        reap: async () => 'exited',
        treeVerdict: 'exited',
        forcedReapAttempted: false
      })
    })
  })
  return { host, dir }
}

/** A real relay with an attached client holding 3.5k lines unacked, so its drain stalls. */
async function stalledRelay(
  log: LogEvent[],
  closeResult: () => ProviderProcessCloseResult = () => ({ root: 'exited', tree: 'exited' })
) {
  const { agent, spawn } = scriptedAgent(closeResult)
  const { host, dir } = await relayHostOver(spawn, log)
  const spec = {
    command: '/usr/bin/codex',
    args: ['app-server'],
    cwd: dir,
    env: {},
    ownerExecutable: '/usr/local/bin/orca-provider-exec'
  }
  const spawned = await host.spawn(spec, 'chat-abandon', undefined, 'codex-app-server')
  if (!('relayId' in spawned)) {
    throw new Error('expected a relay')
  }
  const feed = (lines: number): void => {
    const line = `${'x'.repeat(999)}\n`
    for (let index = 0; index < lines; index += 1) {
      agent.stdout.write(line)
    }
  }
  return { host, dir, agent, spec, relayId: spawned.relayId, feed }
}

/** Advances the fake clock until the close settles, bounded past the drain wait. */
async function settleClose(closing: Promise<unknown>): Promise<void> {
  let settled = false
  void closing.finally(() => {
    settled = true
  })
  await vi.advanceTimersByTimeAsync(RELAY_CLOSE_DRAIN_WAIT_MS + 200)
  for (let step = 0; !settled && step < 40; step += 1) {
    await vi.advanceTimersByTimeAsync(50)
  }
  expect(settled).toBe(true)
}

describe('ProviderRelayHost.close with negotiated abandonment', () => {
  it('closes in bounded time with an explicit abandonment when a proven-exited tree cannot drain its unread output', async () => {
    const log: LogEvent[] = []
    const { host, dir, agent, spec, relayId, feed } = await stalledRelay(log)

    // A reader that consumes frames but never acks, so the spool pressure never clears.
    const { stream, sent } = unackingClientStream()
    await host.attach('client-1', stream, relayId, 0)
    feed(3500)
    // Paused reading is the stall itself: no EOF, so `exitAnnounced` never comes.
    expect(agent.stdout.isPaused()).toBe(true)
    expect(sent.some((frame) => frame.includes('"relayData"'))).toBe(true)

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const closing = host.close(relayId, undefined, false, 'receipt')
    await settleClose(closing)
    vi.useRealTimers()
    const outcome = await closing

    expect(outcome).toEqual({
      closed: true,
      receipt: {
        execution: 'exited',
        output: 'abandoned',
        reason: 'drain-timeout',
        lastSeq: expect.any(Number),
        ackedSeq: 0
      }
    })
    // A real tail was sealed: the drain admitted up to its allowance before the stall held it.
    expect(
      outcome.receipt && outcome.receipt.lastSeq !== undefined ? outcome.receipt.lastSeq : 0
    ).toBeGreaterThan(900)

    expect(host.list([relayId]).relays).toHaveLength(0)
    await expect(host.close(relayId, undefined, false)).rejects.toMatchObject({
      relayErrorCode: 'relay_not_found'
    })

    const exitEvents = sent.filter((frame) => frame.includes('"relayExit"'))
    expect(exitEvents).toHaveLength(1)
    expect(exitEvents[0]).toContain('"outputAbandoned":true')

    const abandonmentLogs = log.filter(({ event }) => event === 'relay-close-abandoned')
    expect(abandonmentLogs).toHaveLength(1)
    expect(log.some(({ event }) => event === 'relay-close-result')).toBe(true)
    expect(log.find(({ event }) => event === 'relay-close-result')?.details).toMatchObject({
      relayId,
      closed: true,
      execution: 'exited',
      output: 'abandoned',
      // The incident's exact stall sub-conditions, now observable.
      stdoutEnded: false,
      exitAnnounced: false,
      readingPaused: true,
      closeDrainFull: true,
      attached: true
    })

    await expect(stat(join(dir, `${relayId}.ndjson`))).rejects.toMatchObject({ code: 'ENOENT' })
    const respawned = await host.spawn(spec, 'chat-abandon', undefined, 'codex-app-server')
    expect('relayId' in respawned && respawned.relayId !== relayId).toBe(true)
    await host.dispose()
  })

  it('closes drained through the ordinary path when the client acks, with no abandonment', async () => {
    const log: LogEvent[] = []
    const { host, agent, relayId, feed } = await stalledRelay(log)
    const { stream, sent } = unackingClientStream()
    await host.attach('client-1', stream, relayId, 0)
    feed(3500)
    expect(agent.stdout.isPaused()).toBe(true)

    host.ack('client-1', relayId, 4000)
    await vi.waitFor(() => expect(agent.stdout.isPaused()).toBe(false))

    const outcome = await host.close(relayId, undefined, false, 'receipt')
    expect(outcome).toMatchObject({
      closed: true,
      receipt: { execution: 'exited', output: 'drained' }
    })
    expect(host.list([relayId]).relays).toHaveLength(0)
    const exitEvents = sent.filter((frame) => frame.includes('"relayExit"'))
    expect(exitEvents).toHaveLength(1)
    expect(exitEvents[0]).not.toContain('outputAbandoned')
    expect(log.some(({ event }) => event === 'relay-close-abandoned')).toBe(false)
    await host.dispose()
  })

  it('closes drained once the client detaches mid-drain, with no abandonment', async () => {
    const log: LogEvent[] = []
    const { host, relayId, feed } = await stalledRelay(log)
    const { stream } = unackingClientStream()
    await host.attach('client-1', stream, relayId, 0)
    feed(3500)

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const closing = host.close(relayId, undefined, false, 'receipt')
    await vi.advanceTimersByTimeAsync(200)
    await host.detach('client-1', relayId)
    await settleClose(closing)
    vi.useRealTimers()

    expect(await closing).toMatchObject({
      closed: true,
      receipt: { execution: 'exited', output: 'drained' }
    })
    expect(host.list([relayId]).relays).toHaveLength(0)
    expect(log.some(({ event }) => event === 'relay-close-abandoned')).toBe(false)
    await host.dispose()
  })

  it('notifies only the replacement attachment when it seals the unread tail', async () => {
    const log: LogEvent[] = []
    const { host, relayId, feed } = await stalledRelay(log)
    const first = unackingClientStream()
    await host.attach('client-1', first.stream, relayId, 0)
    feed(3500)
    const replacement = unackingClientStream()
    await host.attach('client-2', replacement.stream, relayId, 0)

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const closing = host.close(relayId, undefined, false, 'receipt')
    await settleClose(closing)
    vi.useRealTimers()

    expect(await closing).toMatchObject({
      closed: true,
      receipt: { execution: 'exited', output: 'abandoned', reason: 'drain-timeout' }
    })
    expect(replacement.sent.filter((frame) => frame.includes('"relayExit"'))).toHaveLength(1)
    expect(first.sent.some((frame) => frame.includes('"relayExit"'))).toBe(false)
    expect(log.filter(({ event }) => event === 'relay-close-abandoned')).toHaveLength(1)
    expect(host.list([relayId]).relays).toHaveLength(0)
    await host.dispose()
  })

  it('settles two racing receipt closes on one abandonment and one exit event', async () => {
    const log: LogEvent[] = []
    const { host, relayId, feed } = await stalledRelay(log)
    const { stream, sent } = unackingClientStream()
    await host.attach('client-1', stream, relayId, 0)
    feed(3500)

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const closeA = host.close(relayId, undefined, false, 'receipt')
    const closeB = host.close(relayId, undefined, false, 'receipt')
    await settleClose(closeA)
    vi.useRealTimers()
    const [outcomeA, outcomeB] = await Promise.all([closeA, closeB])

    expect(outcomeA).toMatchObject({
      closed: true,
      receipt: { execution: 'exited', output: 'abandoned', reason: 'drain-timeout' }
    })
    expect(outcomeB).toMatchObject({
      closed: true,
      receipt: { execution: 'exited', output: 'abandoned', reason: 'drain-timeout' }
    })
    expect(sent.filter((frame) => frame.includes('"relayExit"'))).toHaveLength(1)
    expect(log.filter(({ event }) => event === 'relay-close-abandoned')).toHaveLength(1)
    expect(host.list([relayId]).relays).toHaveLength(0)
    await host.dispose()
  })

  it('does not abandon when a replacement attachment took over during the drain', async () => {
    const log: LogEvent[] = []
    const { host, relayId, feed } = await stalledRelay(log)
    const first = unackingClientStream()
    await host.attach('client-1', first.stream, relayId, 0)
    feed(3500)

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const closing = host.close(relayId, undefined, false, 'receipt')
    await vi.advanceTimersByTimeAsync(200)
    const replacement = unackingClientStream()
    await host.attach('client-2', replacement.stream, relayId, 0)
    await settleClose(closing)
    vi.useRealTimers()

    expect(await closing).toMatchObject({ closed: false })
    expect(host.list([relayId]).relays).toHaveLength(1)
    expect(log.some(({ event }) => event === 'relay-close-abandoned')).toBe(false)
    await host.dispose()
  })

  it('keeps the conservative refusal when the tree is not proven, even with a receipt', async () => {
    const log: LogEvent[] = []
    const closeResults: ProviderProcessCloseResult[] = [
      { root: 'exited', tree: 'live' },
      { root: 'exited', tree: 'exited' }
    ]
    const { host, relayId, feed } = await stalledRelay(
      log,
      () => closeResults.shift() ?? { root: 'exited', tree: 'exited' }
    )
    const { stream } = unackingClientStream()
    await host.attach('client-1', stream, relayId, 0)
    feed(3500)

    const outcome = await host.close(relayId, undefined, false, 'receipt')
    expect(outcome).toMatchObject({ closed: false })
    expect(host.list([relayId]).relays).toHaveLength(1)
    expect(log.some(({ event }) => event === 'relay-close-abandoned')).toBe(false)
    expect(log.find(({ event }) => event === 'relay-close-result')?.details).toMatchObject({
      closed: false,
      execution: 'unverifiable'
    })
    await host.dispose()
  })

  it('delivers the exit to a replacement attach and closes drained (dropped-exit fix preserved)', async () => {
    const log: LogEvent[] = []
    const { host, agent, relayId, feed } = await stalledRelay(log)
    const first = unackingClientStream()
    await host.attach('client-1', first.stream, relayId, 0)
    feed(1500)
    host.ack('client-1', relayId, 1500)
    await vi.waitFor(() => expect(agent.stdout.isPaused()).toBe(false))

    const replacement = unackingClientStream()
    await host.attach('client-2', replacement.stream, relayId, 0)

    const outcome = await host.close(relayId, undefined, false, 'receipt')
    expect(outcome).toMatchObject({
      closed: true,
      receipt: { execution: 'exited', output: 'drained' }
    })
    expect(replacement.sent.filter((frame) => frame.includes('"relayExit"'))).toHaveLength(1)
    // The superseded first attachment is not the exit's recipient once the replacement holds the relay.
    expect(first.sent.some((frame) => frame.includes('"relayExit"'))).toBe(false)
    expect(host.list([relayId]).relays).toHaveLength(0)
    expect(log.some(({ event }) => event === 'relay-close-abandoned')).toBe(false)
    await host.dispose()
  })

  it('refuses a finishedOnly close of a relay whose output no client acked', async () => {
    const log: LogEvent[] = []
    const { host, relayId, feed } = await stalledRelay(log)
    const { stream } = unackingClientStream()
    await host.attach('client-1', stream, relayId, 0)
    feed(3500)

    const outcome = await host.close(relayId, undefined, true)
    expect(outcome).toMatchObject({ closed: false })
    expect(host.list([relayId]).relays).toHaveLength(1)
    expect(log.some(({ event }) => event === 'relay-close-abandoned')).toBe(false)
    expect(log.some(({ event }) => event === 'relay-close-result')).toBe(false)
    await host.dispose()
  })
})
