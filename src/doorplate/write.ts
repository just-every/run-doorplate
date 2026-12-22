import type { Context } from './model.ts'

/**
 * Every write goes through here. An agent's write runs in one transaction with
 * the check of its bearer, so `effect` comes first and changes exactly one row.
 */
export async function write(ctx: Context, effect: D1PreparedStatement, dependents: D1PreparedStatement[] = []) {
  const [first] = ctx.agentWrite ? await ctx.agentWrite(effect, dependents) : await ctx.db.batch([effect, ...dependents])
  return first!.meta.changes
}
