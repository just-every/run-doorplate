import { type AgentArtifactMap, agentErasureStatements } from '../modules/agent-door/index.ts'
import { type Context, probe, squash } from './model.ts'
import { type Marks, marks } from './people.ts'

// The agent door keeps the arguments of every call that waited for approval, and
// a summary of every call that a person looks at afterwards.
const other = 'Holds no arguments of a call.'
const door: AgentArtifactMap = { artifacts: [
  { table: 'agent_door_approvals', columns: ['id', 'state', 'saved', 'approvals', 'result', 'version'], match: { sql: 'id IN (SELECT value FROM json_each(?))', params: ['approvals'] } },
  { table: 'agent_door_reviews', columns: ['id', 'state', 'saved', 'marked_by', 'marked_at', 'version'], match: { sql: 'id IN (SELECT value FROM json_each(?))', params: ['reviews'] } },
  { table: 'agent_door_access_revocations', columns: ['issuer', 'origin', 'business', 'installation_id', 'token_id', 'token_exp'], unrelated: other },
  { table: 'agent_door_agents', columns: ['id', 'name', 'specialist', 'sponsor', 'sponsor_name', 'revoked', 'window', 'requests', 'tombstone'], unrelated: other },
  { table: 'agent_door_audit', columns: ['sequence', 'id', 'at', 'agent', 'classes', 'row', 'evidence'], unrelated: other },
  { table: 'agent_door_calls', columns: ['agent', 'key', 'digest', 'decision_id', 'created_at', 'state', 'outcome', 'expires_at'], unrelated: 'Only the answer of stops.take names customers, and person.erase takes each address out of it.' },
  { table: 'agent_door_events', columns: ['sequence', 'id', 'uri', 'event'], unrelated: other },
  { table: 'agent_door_installer_grants', columns: ['id', 'token_hash', 'request_jti', 'kid', 'agent', 'agent_name', 'job', 'scopes', 'sponsor', 'issued_at', 'expires_at', 'revoked_at', 'revoked_by', 'revoked_person'], unrelated: other },
  { table: 'agent_door_relay', columns: ['sequence', 'decision_id', 'business'], unrelated: other },
  { table: 'agent_door_retired_refs', columns: ['digest', 'marker'], unrelated: other },
  { table: 'agent_door_standing_approvals', columns: ['id', 'business', 'installation', 'owner', 'native_owner', 'surface', 'rule', 'classes', 'granted_at', 'granted_by_approval', 'revoked_at', 'revoked_by'], unrelated: other },
  { table: 'agent_door_state', columns: ['id', 'envelope', 'local_document', 'local_revision', 'local_paused', 'decision_lock', 'decision_until'], unrelated: other },
  { table: 'agent_door_usage', columns: ['decision_id', 'at', 'seed', 'specialist', 'agent', 'classes'], unrelated: other },
] }

export interface Subject {
  /** Ids and numbers of the person's jobs, requests and reviews. */
  ids: string[]
  /** One-way marks of every address and number. */
  marks: string[]
  /** Names and texts that belong to nobody else. */
  words: string[]
}

const target = "coalesce(json_extract(saved,'$.args.job_id'), json_extract(saved,'$.args.request_id'), json_extract(saved,'$.args.review_id'), json_extract(saved,'$.args.ref'), json_extract(saved,'$.summary.target.id'))"
/** The call that erases is running. Closing it would undo the erasure, so it only loses its arguments. */
const own = "state<>'pending' AND json_extract(saved,'$.tool')='doorplate.person.erase'"

/** Close every held call about this person and remove what the door kept of it. */
export async function closeHeldCalls(ctx: Context, subject: Subject) {
  const long = subject.words.map(value => probe(value))
  const pick = (table: string) => ctx.db.prepare(`SELECT id, json_extract(saved,'$.args.email') AS email, json_extract(saved,'$.args.phone') AS phone,
      ${target} IN (SELECT value FROM json_each(?)) AS theirs, EXISTS (SELECT 1 FROM json_each(?) WHERE instr(lower(saved), value)>0) AS named
    FROM ${table} WHERE json_extract(saved,'$.tombstone') IS NULL AND json_extract(saved,'$.tool') GLOB 'doorplate.*' AND NOT (${table.endsWith('approvals') ? own : '0'})
      AND (email IS NOT NULL OR phone IS NOT NULL OR theirs OR named)`).bind(JSON.stringify(subject.ids), JSON.stringify(long))
    .all<{ id: string; email: string | null; phone: string | null; theirs: number; named: number }>()
  const wanted = subject.words.map(squash)
  const names = async (table: string, id: string) => {
    const saved = await ctx.db.prepare(`SELECT saved FROM ${table} WHERE id=?`).bind(id).first<string>('saved')
    const { args, summary } = JSON.parse(saved!) as { args?: object; summary?: object }
    const texts: string[] = []
    JSON.stringify([args, summary], (_key, value) => { if (typeof value === 'string') texts.push(` ${squash(value)} `); return value })
    return texts.some(value => wanted.some(words => value.includes(` ${words} `)))
  }
  const found = async (table: string) => {
    const ids: string[] = []
    for (const row of (await pick(table)).results) {
      const known: Marks = await marks(ctx, row).catch(() => ({ email_mark: null, phone_mark: null }))
      if (row.theirs || [known.email_mark, known.phone_mark].some(mark => mark && subject.marks.includes(mark)) || row.named && await names(table, row.id)) ids.push(row.id)
    }
    return ids
  }
  const approvals = await found('agent_door_approvals'), reviews = await found('agent_door_reviews')
  const statements = await agentErasureStatements({ db: ctx.db, map: door, subject: { approvals: JSON.stringify(approvals), reviews: JSON.stringify(reviews) },
    // Only call keys are signed with it, and no call is matched here.
    secret: crypto.randomUUID(), tombstone: { erasure_id: crypto.randomUUID(), at: ctx.now }, checkpoint: async () => [] })
  statements.push(ctx.db.prepare(`UPDATE agent_door_approvals SET saved=json_set(saved,'$.args',json('{}')) WHERE json_extract(saved,'$.tombstone') IS NULL AND ${own}`))
  return { statements, closed: approvals.length }
}

/** How many calls of agents wait for a yes or no. */
export const waitingCalls = async (ctx: Context) => (await ctx.db.prepare(`SELECT count(*) AS n FROM agent_door_approvals
  WHERE state='pending' AND json_extract(saved,'$.tombstone') IS NULL AND json_extract(saved,'$.expires_at')>?`).bind(ctx.now).first<number>('n'))!

/** Decided calls keep no contact details longer than the jobs do. */
export const expireHeld = (ctx: Pick<Context, 'db'>, before: string) => ctx.db.prepare(`UPDATE agent_door_approvals SET saved=json_remove(saved,'$.args.name','$.args.email','$.args.phone','$.args.stops'),
    result=json_remove(result,'$.result.stops','$.result.newer_yes')
  WHERE state<>'executing' AND json_extract(saved,'$.expires_at')<? AND json_extract(saved,'$.tool') GLOB 'doorplate.*'
    AND coalesce(json_extract(saved,'$.args.name'), json_extract(saved,'$.args.email'), json_extract(saved,'$.args.phone'), json_extract(saved,'$.args.stops')) IS NOT NULL`).bind(before)
