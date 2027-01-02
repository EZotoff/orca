/** Routes without a dev mock handler in mobile/scripts/mock-server-* yet. */
export const MOBILE_WEB_SESSION_WAIVERS = new Map([
  ['/h/[hostId]/automations', 'No dev mock RPC handler for automations yet'],
  ['/h/[hostId]/mcp', 'No dev mock RPC handler for MCP servers yet'],
  ['/h/[hostId]/review/[worktreeId]', 'No dev mock RPC handler for PR/MR review yet'],
  ['/h/[hostId]/shared/[environmentId]', 'No dev mock RPC handler for shared agents yet'],
  [
    '/h/[hostId]/shared/[environmentId]/[sessionId]',
    'No dev mock RPC handler for shared agent chats yet'
  ]
])
