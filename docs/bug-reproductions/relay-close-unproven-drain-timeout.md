# Provider relay close reports unproven while the process tree is proven exited

Observed on a production Linux host in December 2026. The app was Orca
1.4.323, updated to 1.4.324 during the incident. The affected chat's session
record is `2aaaef60990e…` (hashed) and its relay
`26f4be0509f2…` (hashed); identifiers are hashed because they carry
host-local instance data.

## Symptom

Every later send in the chat is refused with
`restartFailed` / `agent_session_ownership_unknown` /
`previousExitUnverifiable`, surfaced as "Couldn't stop Pi from before." The
refusal never clears, across app restarts of the chat, because the daemon
never removes the relay and the app never proves the previous agent exited.

## What the daemon logged

The daemon logged ten `relay-close-unproven` events for this relay, every one
with the process tree already proven dead:

```json
{ "event": "relay-close-unproven", "relayId": "26f4be0509f2…", "finishedOnly": false,
  "elapsedMs": 5720, "root": "exited", "tree": "exited", "treeCloseUnproven": false }
{ "event": "relay-close-unproven", "relayId": "26f4be0509f2…", "finishedOnly": false,
  "elapsedMs": 5000, "root": "exited", "tree": "exited", "treeCloseUnproven": false }
{ "event": "relay-close-unproven", "relayId": "26f4be0509f2…", "finishedOnly": false,
  "elapsedMs": 5001, "root": "exited", "tree": "exited", "treeCloseUnproven": false }
```

(elapsedMs continues 5000…5001 across all ten events; the full event stream
carries no other close verdicts for this relay.) `root: "exited"`,
`tree: "exited"`, and `treeCloseUnproven: false` together mean the daemon had
proven the agent's whole process tree gone — and still answered `closed:
false`.

## Mechanism

`closeRelayForRemoval()` (daemon, `src/main/daemon/provider-relay/provider-relay-close-state.ts`)
conflates execution safety with output integrity:

```ts
const closed = removable() && (await relay.drainExitForClose()) && removable()
```

`drainExitForClose()` is
`stdoutPipe.drainForClose(ready, RELAY_CLOSE_DRAIN_WAIT_MS /* 5000 */)` where
`ready` requires the exit to have been announced and sent to the current
attachment. Announcing requires the stdout pipe to reach its end, and reading
is paused while spool pressure holds: the spool pauses at its 1 MiB memory
watermark (`RELAY_SPOOL_MEMORY_CAP_BYTES`), and during a close drain it only
admits up to `RELAY_CLOSE_DRAIN_MAX_BYTES` (2 MiB) past that cap. With an
attached client that never acks, the pause never lifts, the pipe's EOF never
arrives, the exit is never announced, and the 5 s drain times out — so the
daemon answers `closed: false` and keeps the relay.

The app side (`src/main/provider-relay/relayed-managed-process.ts`) then waits
`RELAY_CLOSE_WAIT_MS` (15 s) for a `relayExit` that can never arrive (the relay
was never removed), reports the close unproven, and every later send is
refused by `joinClosingStructuredAgentSessionChildClose` →
`previousExitUnverifiableRefusal()`. The incident chat had a 4.5 MB transcript
from one image-heavy turn, which is how the unread tail crossed the cap plus
allowance while its client held it unacked.

The exact stalled sub-condition is not observable in shipped logs: the
`relay-close-unproven` event says only that the tree was fine, not why the
drain failed.

## Version status and relation to #78970 / #79084

- #78970 and merged PR #79084 (2026-12-23) fixed the `closed: true` case where
  the exit event had been dropped by a superseded attach. This issue is the
  other branch of the same close path: the `closed: false` drain-timeout case.
  It is not a duplicate.
- The `closed: false` variant is present in 1.4.324 and 1.4.325 and in current
  `upstream/main`. The close logic was extracted into
  `provider-relay-close-state.ts` on 2026-12-26 (#83953) with the conflated
  line unchanged; the same conflation lived in `provider-relay.ts` in the
  1.4.32x bundles.
- Reproduced on `upstream/main` at `8162bc1af8` by a test that attaches a
  client which never acks, pushes 3,500 lines (3.5 MB) of unread output, stops
  the child, proves root+tree exit, and shows the close returning `false`
  after a 5 s drain (see below).

## Isolated symptom reproduction

On a checkout with dependencies prepared:

```sh
ORCA_BACKGROUND_LAUNCH=1 pnpm test src/main/daemon/provider-relay/testing/provider-relay-close-abandonment.test.ts
```

The reproducer uses a real `ProviderRelayHost` and a scripted child (no LLM):
it first asserts the actual stall precondition (`agent.stdout.isPaused()` —
reading paused under pressure), then closes with a negotiated receipt and
expects a bounded `closed: true` with
`receipt: { execution: 'exited', output: 'abandoned', reason: 'drain-timeout' }`.
On the unmodified branch the same test fails with `false`.

## Proposed direction

Negotiate the close result instead of collapsing it to a boolean. A client
that opts in (`relayClose` with `closeProof: 'receipt'`, advertised by the
`providerRelayCloseReceipt` capability) accepts a receipt
`{ execution, output: 'drained' | 'abandoned', reason?, lastSeq?, ackedSeq? }`.
For an explicit destructive close whose tree is proven exited, the daemon may
seal the unread tail, record the loss (`relay-close-abandoned`), notify the
current attachment best-effort with an `outputAbandoned` exit event, and
remove the relay exactly once; the app ends the interrupted child once with an
output-loss marker (`outcomeLost`), releases the lease, and allows
reacquisition. Clients that cannot negotiate keep today's conservative
behavior. A `relay-close-result` log event carries the stall's sub-conditions
(stdout-ended, exit announced/sent/delivered, reading paused, spool pressure,
close-drain allowance, attachment generation, seq positions).

No fix for this has been posted upstream; the draft lives in this fork at
`docs/bug-reproductions/relay-close-unproven-drain-timeout.md` with the
implementation on `fix/relay-close-abandoned-output`.
