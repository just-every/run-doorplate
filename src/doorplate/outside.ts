import type { OutsideEvent } from '../modules/agent-door/index.ts'
import { type Context } from './model.ts'
import { linkUsed } from './stops/note.ts'

/**
 * What customers did in Doorplate themselves: they used the stop link in a message. It is honoured at once, so
 * nobody has to act. Reviews are not here, because a person or an agent of the company records those.
 * One click marks every address and number of the person at the same instant, so an instant is one event.
 * An opt-out that a later job takes over keeps its first said_at, and an erased person has no evidence left.
 */
export async function outsideStops(ctx: Pick<Context, 'db'>, { since, limit }: { since: string; limit: number }): Promise<OutsideEvent[]> {
  const { results } = await ctx.db.prepare(`SELECT o.recorded_at AS at, min((SELECT q.id FROM doorplate_jobs j JOIN doorplate_requests q ON q.job_id=j.id
      WHERE j.email_mark=o.mark OR j.phone_mark=o.mark OR j.id=substr(o.mark,5) ORDER BY q.id LIMIT 1)) AS request_id
    FROM doorplate_optouts o WHERE o.recorded_at>=? AND o.said_at=o.recorded_at AND o.reason='opted_out' AND o.evidence=?
    GROUP BY o.recorded_at HAVING request_id IS NOT NULL ORDER BY o.recorded_at LIMIT ?`).bind(since, linkUsed, limit).all<{ at: string; request_id: string }>()
  return results.map(({ at, request_id }) => ({ id: `stop:${request_id}`, kind: 'asked_to_stop', at, waits: false,
    open: { tool: 'doorplate.request.read', args: { request_id } } }))
}
