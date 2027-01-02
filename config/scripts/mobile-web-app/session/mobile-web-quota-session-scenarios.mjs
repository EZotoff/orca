const DEFAULT_WORKTREE_ID = 'repo-1::/tmp/orca-mobile-repro/orca/worktrees/manta-1'
const encodedDefaultWorktree = encodeURIComponent(DEFAULT_WORKTREE_ID)

/** Fork-owned session scenarios: the quota strip's own session coverage. */
export const QUOTA_SESSION_SCENARIOS = [
  {
    id: 'session-quota-burn',
    routes: ['/h/[hostId]/session/[worktreeId]'],
    initialRoute: {
      pathname: `/h/mock-host/session/${encodedDefaultWorktree}`,
      params: { name: 'manta-1' }
    },
    initialStorage: {
      'orca:defaultSessionView': 'chat',
      'orca:quota:endpointBaseUrl': 'http://localhost:8931'
    },
    quotaStripFixture: 'burn',
    mockOptions: { nativeChat: { enabled: true, chatAgent: 'omp' } },
    async run(ctx) {
      const { page } = ctx
      await page.getByText('why is my deploy failing?').waitFor()
    }
  }
]
