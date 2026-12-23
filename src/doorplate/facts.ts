import { type Context, type Input, Invalid, instant, text, webAddress } from './model.ts'
import { write } from './write.ts'
import { checkZone, companyZone, noZone, saveZone } from './zone.ts'

export const fields = ['name', 'phone', 'website', 'address', 'service_area', 'hours', 'category', 'services', 'links'] as const
export type Field = typeof fields[number]
export const labels: Record<Field, string> = {
  name: 'Name', phone: 'Phone', website: 'Website', address: 'Address', service_area: 'Service area',
  hours: 'Hours', category: 'Category', services: 'Services', links: 'Links',
}
export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
/** Opening times by day. An empty list means closed. A day that is left out is unknown. */
export type Hours = Partial<Record<typeof weekdays[number], string[]>>
export type Value = string | string[] | Hours

export interface Fact {
  field: Field
  /** Null when the company does not publish this fact. */
  value: Value | null
  published: boolean
  source: string
  /** The signed-in person who confirmed it in the app. Nobody else can say that for them. */
  confirmed_by: string | null
  confirmed_at: string | null
  /** An agent wrote down that this person confirmed it. Doorplate has not heard it from them. */
  said_to_be_confirmed?: { by: string; at: string }
  recorded_by: string
  recorded_at: string
}

interface Row extends Omit<Fact, 'value' | 'published' | 'said_to_be_confirmed'> { value: string | null }
const fact = ({ value, confirmed_by: by, confirmed_at: at, ...row }: Row): Fact => ({ ...row, value: value === null ? null : JSON.parse(value), published: value !== null,
  // The app writes the signed-in person into both. What an agent records carries the name of the agent.
  ...(by === null || at === null || by === row.recorded_by ? { confirmed_by: by, confirmed_at: at } : { confirmed_by: null, confirmed_at: null, said_to_be_confirmed: { by, at } }) })
const columns = 'field, value, source, confirmed_by, confirmed_at, recorded_by, recorded_at'

export function checkHours(value: Hours, key = 'hours'): Hours {
  const kept: Hours = {}
  for (const weekday of weekdays) {
    const spans = value[weekday]
    if (!spans) continue
    kept[weekday] = [...spans].sort()
    for (const span of spans) {
      const [from, to] = span.split('-')
      if (from === to) throw new Invalid(`${key}.${weekday}: ${span} has no length. Use 00:00-24:00 for open all day and an empty list for closed.`)
    }
  }
  if (!Object.keys(kept).length) throw new Invalid(`${key} needs at least one day.`)
  return kept
}

export function checked(field: Field, value: unknown): Value {
  if (field === 'hours') return checkHours(value as Hours)
  if (field === 'website') return webAddress(value, field)
  if (field === 'services') return (value as string[]).map(item => item.trim())
  if (field === 'links') return (value as string[]).map(item => webAddress(item, field))
  const kept = String(value).trim()
  if (field === 'phone' && kept.replace(/\D/g, '').length < 6) throw new Invalid('phone needs at least 6 digits.')
  return kept
}

export async function currentFacts(ctx: Pick<Context, 'db'>): Promise<Partial<Record<Field, Fact>>> {
  const { results } = await ctx.db.prepare(`SELECT ${columns} FROM doorplate_facts
    WHERE id IN (SELECT max(id) FROM doorplate_facts GROUP BY field)`).all<Row>()
  return Object.fromEntries(results.map(row => [row.field, fact(row)]))
}

export async function saveFacts(ctx: Context, input: Input) {
  const hidden = (input.not_published ?? []) as Field[]
  const given = fields.filter(field => input[field] !== undefined)
  const both = given.find(field => hidden.includes(field))
  if (both) throw new Invalid(`${both} has a value and is also listed in not_published. Give one of them.`)
  const zone = typeof input.time_zone === 'string' ? checkZone(input.time_zone) : null
  const saved = [...given, ...new Set(hidden)]
  if (!saved.length && !zone) throw new Invalid(`Give at least one fact: ${fields.join(', ')}, time_zone, or name a fact in not_published.`)
  const named = text(input, 'confirmed_by')
  if (!named !== (input.confirmed_at === undefined)) throw new Invalid('Give confirmed_by and confirmed_at together: who confirmed the fact and when. Leave both out if nobody has confirmed it yet.')
  const when = named ? instant(ctx, input, 'confirmed_at') : null
  // An agent that names itself has asked nobody.
  const [by, at] = ctx.agentWrite && named === ctx.actor ? [null, null] : [named, when]
  const rows = saved.map(field => ctx.db.prepare(`INSERT INTO doorplate_facts (${columns}) VALUES (?,?,?,?,?,?,?)`)
    .bind(field, hidden.includes(field) ? null : JSON.stringify(checked(field, input[field])),
      text(input, 'source'), by, at, ctx.actor, ctx.now))
  const [first, ...rest] = [...rows, ...(zone ? saveZone(ctx.db, zone, ctx.actor, ctx.now) : [])]
  await write(ctx, first!, rest)
  return { saved: [...saved, ...(zone ? ['time_zone'] : [])], ...await readFacts(ctx, {}) }
}

export async function readFacts(ctx: Context, input: Input) {
  const current = await currentFacts(ctx)
  const field = input.field as Field | undefined
  const history = field ? (await ctx.db.prepare(`SELECT ${columns} FROM doorplate_facts WHERE field=? ORDER BY id DESC LIMIT 50`)
    .bind(field).all<Row>()).results.map(fact) : undefined
  const time_zone = await companyZone(ctx.db)
  return {
    facts: fields.flatMap(name => current[name] && (!field || field === name) ? [current[name]] : []),
    unknown: fields.filter(name => !current[name] && (!field || field === name)),
    ...(field ? {} : { time_zone, ...(time_zone ? {} : { time_zone_note: noZone }) }),
    ...(history ? { history } : {}),
  }
}

export const companyName = (facts: Partial<Record<Field, Fact>>) => facts.name?.value as string | undefined
