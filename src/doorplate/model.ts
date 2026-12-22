// One installation looks after one company.
export interface Context {
  db: D1Database
  agentWrite?: (effect: D1PreparedStatement, dependents?: D1PreparedStatement[]) => Promise<D1Result[]>
  origin: string
  actor: string
  now: string
}
export type Input = Record<string, unknown>
export type Command = (ctx: Context, input: Input) => Promise<unknown>

/** Why a command was refused. Each reason has its own words and next step at the agent door. */
export type Reason = 'invalid' | 'forbidden' | 'missing' | 'conflict' |
  'rule_refused' | 'opted_out' | 'already_done' | 'too_early' | 'evidence_missing'

const statuses: Record<Reason, number> = {
  invalid: 400, evidence_missing: 400, forbidden: 403, rule_refused: 403, opted_out: 403,
  missing: 404, conflict: 409, already_done: 409, too_early: 409,
}

export class Invalid extends Error {
  readonly reason: Reason
  readonly next?: string
  readonly status: number
  constructor(message: string, reason: Reason = 'invalid', next?: string) {
    super(message)
    this.reason = reason
    this.next = next
    this.status = statuses[reason]
  }
}

const day = 86_400_000
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / day
export const daysAfter = (from: string, days: number) => new Date(Date.parse(from) + days * day).toISOString()

/** The moment something happened, in UTC. It cannot lie in the future. */
export function instant(ctx: Context, input: Input, key: string): string {
  const time = Date.parse(String(input[key]))
  if (!Number.isFinite(time)) throw new Invalid(`${key} must be a date and time such as 2026-03-02T09:30:00Z.`)
  if (time > Date.parse(ctx.now) + 300_000) throw new Invalid(`${key} is in the future. Record only what has already happened.`)
  return new Date(time).toISOString()
}

/** A calendar day, or an instant. Sites often show only the day. */
export function dayOrInstant(ctx: Context, value: unknown, key: string): string {
  const text = String(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return instant(ctx, { [key]: value }, key)
  const time = Date.parse(text)
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== text) throw new Invalid(`${key} is not a real date.`)
  // The company may be up to 14 hours ahead of UTC.
  if (time > Date.parse(ctx.now) + 14 * 3_600_000) throw new Invalid(`${key} is in the future.`)
  return text
}

export const text = (input: Input, key: string) => {
  const value = input[key]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function webAddress(value: unknown, key: string): string {
  const address = String(value).trim()
  try {
    const url = new URL(address)
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password && !/\s/.test(address)) return address
  } catch { /* refused below */ }
  throw new Invalid(`${key} must be a full web address that starts with https:// or http://.`)
}

/** Letters and numbers only, so punctuation, case and line breaks do not count as differences. */
export const squash = (value: string) =>
  value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export const occursIn = (copy: string, value: string) => {
  const wanted = squash(value)
  return wanted !== '' && ` ${squash(copy)} `.includes(` ${wanted} `)
}

export async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export const id = (kind: string) => `${kind}-${crypto.randomUUID()}`
