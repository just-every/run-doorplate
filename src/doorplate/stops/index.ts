// Stops go both ways between the tools of one company: through its mail relay where it has one, or carried by an agent.
import { type Context, type Input, erased, sha256 } from '../model.ts'
import { emailMark, salt } from '../people.ts'
import { type RelayProblem, type Stop, readStops, relayStops, stopAddress, stopTime, STOPS_AT_ONCE } from './company-stops.ts'
import { apart, asNote, erasedEarlier, linkUsed, noteOf, part, ways } from './note.ts'
import { type Said, optOut } from './record.ts'

type Row = { mark: string; reason: 'opted_out'; evidence: string; said_at: string; recorded_at: string; n: number; email: string }
/** The address as it was given with the stop, or as a job still has it. */
const address = `COALESCE(${part('email')},(SELECT j.email FROM doorplate_jobs j WHERE j.email_mark=o.mark AND j.email IS NOT NULL LIMIT 1))`
/** Everybody who told the company to write no more, with or without an address. */
const said = `SELECT o.mark, o.reason, o.evidence, o.said_at, o.recorded_at, COALESCE(${part('n')},0) AS n, ${address} AS email, ${part('told')} AS told
  FROM doorplate_optouts o WHERE o.reason='opted_out' AND o.evidence NOT IN (${apart})`
const order = 'ORDER BY n, recorded_at, mark'
const newest = 'ORDER BY n DESC, recorded_at DESC, mark DESC LIMIT 1'
/** A mark alone names nobody. The number of a person whose address is on record beside it does not count again, and who was erased without a stop never said one. */
const unknown = `SELECT COUNT(*) AS n FROM doorplate_optouts o WHERE o.reason='opted_out' AND o.evidence NOT IN ('${linkUsed}','${erasedEarlier}') AND ${part('with_email')} IS NULL
  AND (o.evidence='${erased}' OR ${address} IS NULL)
  AND NOT EXISTS (SELECT 1 FROM doorplate_jobs j JOIN doorplate_optouts p ON p.mark=j.email_mark WHERE (j.phone_mark=o.mark OR j.id=substr(o.mark,5)) AND p.mark<>o.mark)`
const markOf = (row?: Pick<Row, 'n' | 'recorded_at' | 'mark'>) => row ? `${row.n}_${row.recorded_at}_${row.mark}` : ''
const view = (row: Row): Stop => {
  const { said_to, at } = noteOf(row)
  return { email: stopAddress(row.email) ?? row.email, at, said_to: said_to ?? ways.company }
}

/** In the order this installation learned of them, since a mark. */
async function heard(ctx: Context, since: string, without: string[] = []) {
  const [, n, recorded, mark] = /^(\d{1,15})_([^_]{1,40})_(.{1,80})$/.exec(since) ?? [null, '-1', '', '']
  const [rows, last, lost] = await ctx.db.batch([
    // A mark that is no longer on record (an erasure, an older backup) starts again: a repeat is safe, a gap is not.
    ctx.db.prepare(`SELECT * FROM (${said}) o WHERE email IS NOT NULL AND mark NOT IN (SELECT value FROM json_each(?))
      AND ((n, recorded_at, mark)>(?,?,?) OR NOT EXISTS (SELECT 1 FROM doorplate_optouts o WHERE o.mark=? AND COALESCE(${part('n')},0)=?)) ${order} LIMIT ?`)
      .bind(JSON.stringify(without), Number(n), recorded!, mark!, mark!, Number(n), STOPS_AT_ONCE + 1),
    ctx.db.prepare(`SELECT * FROM (${said}) ${newest}`),
    ctx.db.prepare(unknown),
  ]) as [D1Result<Row>, D1Result<Row>, D1Result<{ n: number }>]
  const shown = rows.results.slice(0, STOPS_AT_ONCE), more = rows.results.length > shown.length
  return { stops: shown.map(view), mark: markOf(more ? shown.at(-1) : last.results[0]), more, address_unknown: lost.results[0]!.n }
}

export const readHeard = (ctx: Context, input: Input) => heard(ctx, String(input.since ?? ''))

/** Nobody gives Doorplate a yes to letters, so a stop from elsewhere always holds and newer_yes stays empty. */
export async function takeStops(ctx: Context, input: Input) {
  const { stops, unreadable } = readStops(input.stops as unknown[], Date.parse(ctx.now))
  const given = await people(ctx, stops.map(({ email, at, said_to }) => ({ email, at, text: said_to, said_to })))
  const taken = given.length ? (await optOut(ctx, given)).taken.filter(Boolean).length : 0
  return { taken, already: stops.length - taken, newer_yes: [], unreadable,
    ...(input.since === undefined ? {} : await heard(ctx, String(input.since), given.map(one => one.who.email_mark!))) }
}

async function people(ctx: Context, stops: Array<Omit<Said, 'who'> & { email: string }>): Promise<Said[]> {
  const key = await salt(ctx)
  return Promise.all(stops.map(async stop => ({ ...stop, who: { job_id: null, email_mark: await emailMark(key, stop.email), phone_mark: null } })))
}

/** The relay of this installation, if it has one. With settings that reach none nothing can be asked, so requests wait and agents carry the stops. */
export function relayOf(env: Parameters<typeof relayStops>[0]): Pick<Context, 'relay' | 'relayCarries'> {
  const relay = relayStops(env)
  return relay ? { relay, relayCarries: !!env.MAIL_API_KEY && /^https:\/\/[^/]+\/api\/managed-mail\/send$/.test(env.MAIL_RELAY_URL ?? '') } : {}
}

/** Why the relay did not say whether a person stopped. While it cannot, no letter to them may leave. */
const unsaid: Record<RelayProblem['problem'] | 'address', string> = {
  unreachable: 'The company\'s mail relay does not answer just now, so nobody can tell whether this person said stop to another tool. Read the request again in a few minutes.',
  wait: 'The company\'s mail relay is too busy just now, so nobody can tell whether this person said stop to another tool. Read the request again in a few minutes.',
  key: 'The company\'s mail relay does not accept the key of this installation, so nobody can tell whether this person said stop to another tool. Ask the owner to reconnect the mail, then read the request again.',
  absent: 'The company\'s mail relay gives no answer that Doorplate can read, so nobody can tell whether this person said stop to another tool. Ask the owner to check the mail settings, then read the request again.',
  address: 'The email on this job is not one address, so nobody can tell whether this person said stop to another tool. Correct it with doorplate.job.record, then read the request again.',
}

/** Ask the relay right before a letter to this address goes out, and keep what it says. Returns why it could not be asked. Without a relay nothing is asked. */
export async function askRelay(ctx: Context, email: string): Promise<string | null> {
  if (!ctx.relay) return null
  const spelled = stopAddress(email)
  if (!spelled) return unsaid.address
  const answer = await ctx.relay.ask([spelled])
  if ('problem' in answer) return unsaid[answer.problem]
  const stops = [...answer.stopped].filter(([stopped]) => stopped === spelled)
    .map(([email, at]) => ({ email, at: stopTime(at, Date.parse(ctx.now)) ?? ctx.now, text: ways.relay, said_to: ways.relay, told: 'relay' as const }))
  if (stops.length) await optOut({ ...ctx, agentWrite: undefined, actor: 'Mail relay' }, await people(ctx, stops))
  return null
}

/**
 * The address goes with an erasure, so the relay hears the stops behind these marks first. "soon" when it does not answer just now.
 * "unsure" when no relay hears them at all: an agent may have carried them to the other tools or not.
 */
export async function toldBeforeErasure(ctx: Context, marks: string[]): Promise<'told' | 'soon' | 'unsure'> {
  const { results } = await ctx.db.prepare(`SELECT * FROM (${said}) WHERE email IS NOT NULL AND told IS NULL AND mark IN (SELECT value FROM json_each(?)) LIMIT ?`).bind(JSON.stringify(marks), STOPS_AT_ONCE).all<Row>()
  if (!results.length) return 'told'
  const answer = ctx.relay ? await ctx.relay.tell(results.map(view)) : { problem: 'absent' }
  return !('problem' in answer) ? 'told' : ['unreachable', 'wait'].includes(answer.problem as string) ? 'soon' : 'unsure'
}

/** Tell the relay every stop it has not heard from here. A stop counts as told only once the relay has answered. */
export async function tellRelay(ctx: Context, address: string) {
  if (!ctx.relay) return
  // Another relay or key starts from the first stop again. The relay takes a repeat without a change.
  const to = await sha256(`${await salt(ctx)}:relay:${address}`)
  for (;;) {
    const { results } = await ctx.db.prepare(`SELECT * FROM (${said}) WHERE email IS NOT NULL AND COALESCE(told,'') NOT IN ('relay',?) ${order} LIMIT ?`).bind(to, STOPS_AT_ONCE).all<Row>()
    if (!results.length || 'problem' in await ctx.relay.tell(results.map(view))) return
    // A stop that was said again in the meantime has a new number, and its later day is still to be told.
    await ctx.db.prepare(`UPDATE doorplate_optouts AS o SET evidence=json_set(${asNote},'$.told',?)
      WHERE (o.mark, COALESCE(${part('n')},0)) IN (SELECT json_extract(value,'$[0]'), json_extract(value,'$[1]') FROM json_each(?)) AND o.evidence NOT IN (${apart})`).bind(to, JSON.stringify(results.map(row => [row.mark, row.n]))).run()
  }
}
