// Write down who said stop. Every way in ends here: the link, the owner, an agent, the job tool, another tool, the mail relay.
import { type Context, erased } from '../model.ts'
import { type Optout, type Person, connected, respell } from '../people.ts'
import { write } from '../write.ts'
import { stopAddress } from './company-stops.ts'
import { type Note, apart, asNote, erasedEarlier, jobToolSaid, lastNumber, linkUsed, noteOf } from './note.ts'

/** One mark to write. Without a note the text stands alone, and the company's other tools never hear of it. */
export interface Entry { mark: string; reason: Optout['reason']; said_at: string; text: string; note?: Note }

const field = (name: string) => `json_extract(j.value,'$.${name}')`
const numbered = `CASE WHEN json_type(j.value,'$.note')='object' THEN json_set(${field('note')},'$.n',${lastNumber}+j.key+1) ELSE ${field('text')} END`
const insert = (ctx: Context, entries: Entry[]) => ctx.db.prepare(`INSERT INTO doorplate_optouts (mark, reason, evidence, said_at, recorded_by, recorded_at)
  SELECT ${field('mark')}, ${field('reason')}, ${numbered}, ${field('said_at')}, ?, ? FROM json_each(?) j WHERE 1 ON CONFLICT (mark) DO NOTHING`).bind(ctx.actor, ctx.now, JSON.stringify(entries))
const raise = (ctx: Context, entries: Entry[]) => ctx.db.prepare(`UPDATE doorplate_optouts SET evidence=${numbered}, recorded_by=?, recorded_at=? FROM json_each(?) j
  WHERE mark=${field('mark')} AND evidence='${linkUsed}'`).bind(ctx.actor, ctx.now, JSON.stringify(entries))

/** Handed on once more, with the later day and place. The first day and words stay on record. */
const repeat = (ctx: Context, entries: Entry[]) => ctx.db.prepare(`UPDATE doorplate_optouts AS o
  SET evidence=json_set(json_remove(json_patch(${asNote},json_remove(${field('note')},'$.text')),'$.told'),'$.n',${lastNumber}+j.key+1) FROM json_each(?) j
  WHERE o.mark=${field('mark')} AND o.reason='opted_out' AND o.evidence NOT IN (${apart})`).bind(JSON.stringify(entries))

/** An approved write changes exactly one row first, so the first mark goes alone. `raised` wanted no messages about reviews and now want none at all. */
export function markStatements(ctx: Context, fresh: Entry[], raised: Entry[] = [], repeated: Entry[] = []) {
  const alone = (entries: Entry[], statement: typeof insert) => [entries.slice(0, 1), entries.slice(1)].filter(part => part.length).map(part => statement(ctx, part))
  return [...alone(fresh, insert), ...alone(raised, raise), ...alone(repeated, repeat)]
}

export interface Said { who: Person; email?: string | null; at: string; text: string; said_to: string | null; told?: 'relay' }

/** Record stops, one or a thousand, with everything that connects with each person. A stop on record keeps its first day and words. */
export async function optOut(ctx: Context, said: Said[]) {
  await respell(ctx)
  const reached = await connected(ctx, said.map(one => one.who))
  const { results } = await ctx.db.prepare('SELECT mark, reason, evidence, said_at FROM doorplate_optouts WHERE mark IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify([...new Set(reached.flatMap(one => one.all))])).all<Optout & { mark: string }>()
  const held = new Map(results.map(row => [row.mark, row]))
  const open = (one: Said, mark: string) => !held.has(mark) || one.said_to !== null && held.get(mark)!.evidence === linkUsed
  // Said again on a later day, so that a yes another tool got in between does not outlast it. The job tool only repeats a setting, and the relay knows its own.
  const again = (one: Said, mark: string) => {
    const before = held.has(mark) ? noteOf(held.get(mark)!) : null
    return before !== null && before.said_to !== null && one.said_to !== null && one.told !== 'relay' && one.text !== jobToolSaid && one.at.slice(0, 10) > before.at.slice(0, 10)
  }
  const taken = said.map((one, i) => reached[i]!.all.some(mark => (open(one, mark) || again(one, mark)) && (!one.who.email_mark || mark === one.who.email_mark)))
  const changed = said.map((one, i) => reached[i]!.all.some(mark => open(one, mark)))
  const fresh: Entry[] = [], raised: Entry[] = [], repeated: Entry[] = [], done = new Set<string>()
  // Somebody named in the list is on record in their own words, also when another person's stop reaches them.
  for (const own of [true, false]) said.forEach((one, i) => {
    const { jobs, all } = reached[i]!, own_marks = [one.who.email_mark, one.who.phone_mark]
    const addresses = new Map(jobs.flatMap(job => job.email_mark && job.email ? [[job.email_mark, stopAddress(job.email)] as const] : []))
    if (one.who.email_mark && one.email) addresses.set(one.who.email_mark, stopAddress(one.email))
    for (const mark of all) {
      if (own_marks.includes(mark) !== own || done.has(mark) || !open(one, mark) && !again(one, mark)) continue
      done.add(mark)
      const email = addresses.get(mark), { text, said_to, at } = one
      const beside = email ? { email, ...(own && one.told ? { told: one.told } : {}) } : [...addresses.values()].some(Boolean) ? { with_email: true as const } : {}
      const entry: Entry = { mark, reason: 'opted_out', said_at: at, text, ...(said_to === null ? {} : { note: { text, said_to, at, ...(again(one, mark) ? { heard: ctx.now } : {}), ...beside } }) }
      ;(again(one, mark) ? repeated : held.has(mark) ? raised : fresh).push(entry)
    }
  })
  // What went out after the person said stop is marked, also when nobody wrote the opt-out down until now.
  const late = `outcome IN ('sent','handed_over') AND after_optout=0 AND EXISTS (SELECT 1 FROM json_each(?) j WHERE ${field('job')}=job_id AND ${field('at')}<outcome_at)`
  const jobs = JSON.stringify(said.flatMap((one, i) => changed[i] ? reached[i]!.jobs.map(job => ({ job: job.id, at: one.at })) : []))
  const sent = (await ctx.db.prepare(`SELECT id FROM doorplate_requests WHERE ${late}`).bind(jobs).all<{ id: string }>()).results.map(row => row.id)
  const [first, ...rest] = markStatements(ctx, fresh, raised, repeated)
  if (first) await write(ctx, first, [...rest, ctx.db.prepare(`UPDATE doorplate_requests SET after_optout=1 WHERE ${late}`).bind(jobs)])
  // Somebody erased earlier left no address, and none is written down again. Such a stop holds here and cannot be handed on.
  const nameless = said.map(({ who }) => {
    const row = held.get(who.email_mark ?? who.phone_mark ?? `job:${who.job_id}`)
    return row !== undefined && (row.reason === 'erased' || [erased, erasedEarlier].includes(noteOf(row).text))
  })
  return { taken, changed, sent, nameless }
}
