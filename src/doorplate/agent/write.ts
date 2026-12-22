import { prepareBearerWrite, ToolRefusal, type ToolContext } from '../../modules/agent-door/index.ts'

// The bearer proof lives only for this run. A failed assertion aborts the
// transaction before any of the command's own writes can commit.
export function agentWriter(ctx: ToolContext) {
  if (ctx.approvalBatch) return ctx.approvalBatch
  return async (effect: D1PreparedStatement, dependents: D1PreparedStatement[] = []) => {
    const check = prepareBearerWrite(ctx, "SELECT json_extract('[]',?) WHERE NOT", '$[bearer_withdrawn')
    try {
      return (await ctx.db.batch([check, effect, ...dependents])).slice(1)
    } catch (error) {
      if (error instanceof Error && error.message.includes('$[bearer_withdrawn')) {
        throw new ToolRefusal('unauthenticated', 'The original authorization is no longer valid.')
      }
      throw error
    }
  }
}
