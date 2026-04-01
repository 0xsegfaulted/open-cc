import { z } from 'zod/v4'
import { buildTool } from '../../Tool.js'
import { lazySchema } from '../../utils/lazySchema.js'

const inputSchema = lazySchema(() =>
  z.strictObject({
    command: z.string().describe('The tmux command to execute'),
  }),
)

const outputSchema = lazySchema(() =>
  z.object({
    output: z.string().describe('Command output'),
  }),
)

export const TungstenTool = buildTool({
  name: 'TungstenTool',
  description: 'Internal Anthropic tmux tool (stub)',
  inputSchema,
  outputSchema,
  isEnabled: () => false,
  async call() {
    return { output: 'TungstenTool is not available in this build' }
  },
})

export function clearSessionsWithTungstenUsage() {}
export function resetInitializationState() {}
