import type { RelayStops } from './stops/company-stops.ts'

// One installation looks after one company.
export interface Context {
  db: D1Database
  /** The company's mail relay, where this installation has one. */
  relay?: RelayStops
  /** Its settings are complete, so stops travel through it by themselves. */
  relayCarries?: boolean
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

const cutOff = /(\s*(…|\.\.\.)\s*(more|read more|see more|continue reading)?|\s+(read|see) more)\s*$/i
/** Pages cut long texts off with an ellipsis or "read more". */
export const uncut = (value: string) => squash(value.replace(cutOff, ''))
export const wordCount = (value: string) => squash(value).split(' ').filter(Boolean).length

/** The same text, whatever its line breaks, also when a page shows only its beginning. */
export function sameWords(one: string, other: string) {
  const [a, b] = [uncut(one), uncut(other)]
  const opens = (short: string, shown: string, long: string) => cutOff.test(shown) && wordCount(short) >= 5 && long.startsWith(short)
  return a === b || opens(a, one, b) || opens(b, other, a)
}

export const erased = '[erased]'
/** A piece of a text that SQLite finds in a copy of any case. Empty finds every copy. */
export const probe = (value: string, words = Infinity) =>
  (squash(value).split(' ').slice(0, words).join(' ').match(/[a-z0-9]+/g) ?? []).sort((a, b) => b.length - a.length)[0] ?? ''
/** Take words out of a copy, however it breaks its lines. A long text counts from its first five words, because a page may cut it off. */
export function strike(copy: string, words: string[]) {
  const wanted = words.map(value => squash(value).split(' ')).filter(([first]) => first)
  if (!wanted.length) return copy
  const found = [...copy.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].map(({ 0: word, index }) => ({ word: squash(word), from: index, to: index + word.length }))
  const spans: Array<[number, number]> = []
  found.forEach((_, at) => {
    const longest = Math.max(...wanted.map(value => {
      let same = 0
      while (same < value.length && found[at + same]?.word === value[same]) same++
      return same >= Math.min(value.length, 5) ? same : 0
    }))
    if (!longest) return
    const span: [number, number] = [found[at]!.from, found[at + longest - 1]!.to], last = spans.at(-1)
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1])
    else spans.push(span)
  })
  return spans.reduceRight((text, [from, to]) => text.slice(0, from) + erased + text.slice(to), copy)
}

export async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** One-way mark of reviewer and opening words, so a review is recognised without keeping it. */
export const fingerprint = (listing: string, item: { reviewer: string | null; text: string | null }) =>
  sha256(`${listing}:${squash(item.reviewer ?? '')}:${uncut(item.text ?? '').slice(0, 40)}`)

export const id = (kind: string) => `${kind}-${crypto.randomUUID()}`
