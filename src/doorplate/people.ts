import { invalidateTransfersStatements, redactionStatements } from '@runeditrun/rer/modules/portability/journal'
import { closeHeldCalls, expireHeld } from './held.ts'
import { type Context, type Input, Invalid, daysAfter, erased, fingerprint, instant, occursIn, probe, sha256, squash, strike, text, wordCount } from './model.ts'
import { stopAddress } from './stops/company-stops.ts'
import { type Note, allLetters, apart, asNote, lastNumber, linkUsed, noteOf, part, ways } from './stops/note.ts'
import { toldBeforeErasure } from './stops/index.ts'
import { type Entry, markStatements, optOut } from './stops/record.ts'
import { write } from './write.ts'

/** Contact details of a job, and the address kept with an opt-out, are removed after this many days. The one-way marks stay. */
export const keepContacts = 365

const typed = (value: string) => value.trim().toLowerCase()
export const plainEmail = (value: string) => stopAddress(value) ?? typed(value)
export function plainPhone(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length < 7) throw new Invalid('phone needs at least 7 digits.')
  // The last nine digits are the same with and without a country code.
  return digits.slice(-9)
}

export async function salt(ctx: Pick<Context, 'db'>) {
  const read = () => ctx.db.prepare('SELECT salt FROM doorplate_salt WHERE id=1').first<string>('salt')
  const held = await read()
  if (held) return held
  await ctx.db.prepare('INSERT INTO doorplate_salt VALUES (1, lower(hex(randomblob(32)))) ON CONFLICT DO NOTHING').run()
  return (await read())!
}

export interface Marks { email_mark: string | null; phone_mark: string | null }
export const emailMark = (salt: string, address: string) => sha256(`${salt}:email:${address}`)
export async function marks(ctx: Context, input: { email?: unknown; phone?: unknown }): Promise<Marks> {
  const key = await salt(ctx), email = input.email ? String(input.email) : null
  if (email && plainEmail(email) !== typed(email)) await respell(ctx, email)
  return {
    email_mark: email && await emailMark(key, plainEmail(email)),
    phone_mark: input.phone ? await sha256(`${key}:phone:${plainPhone(String(input.phone))}`) : null,
  }
}

/** An address such as jan@köln.example has one mark, whichever way it is written. Earlier versions marked it as it was typed. */
export async function respell(ctx: Context, given?: string) {
  const { results } = await ctx.db.prepare("SELECT DISTINCT email FROM doorplate_jobs WHERE email GLOB '*[^a-zA-Z0-9.@_+-]*'").all<{ email: string }>()
  const other = [...results.map(row => row.email), ...(given ? [given] : [])].filter(email => plainEmail(email) !== typed(email))
  if (!other.length) return
  const key = await salt(ctx)
  await ctx.db.batch((await Promise.all(other.map(async email => {
    const [now, before] = await Promise.all([emailMark(key, plainEmail(email)), emailMark(key, typed(email))])
    return [ctx.db.prepare('INSERT INTO doorplate_optouts SELECT ?, reason, evidence, said_at, recorded_by, recorded_at FROM doorplate_optouts WHERE mark=? ON CONFLICT (mark) DO NOTHING').bind(now, before),
      ctx.db.prepare('UPDATE doorplate_jobs SET email_mark=? WHERE email_mark=?').bind(now, before)]
  }))).flat())
}

export interface Optout { reason: 'opted_out' | 'erased'; said_at: string; evidence: string }
export async function optedOut(ctx: Pick<Context, 'db'>, job: Marks & { id: string }) {
  return ctx.db.prepare('SELECT reason, said_at, evidence FROM doorplate_optouts WHERE mark IN (?,?,?) ORDER BY said_at LIMIT 1')
    .bind(job.email_mark, job.phone_mark, `job:${job.id}`).first<Optout>()
}

interface Linked extends Marks { id: string; ref: string; name: string | null; email: string | null; phone: string | null }
/** For each person every job, address and number that jobs, or the job tool's own id of the customer, connect with the ones given, however many steps apart. */
export async function connected(ctx: Context, people: Person[]) {
  const seeds = JSON.stringify(people.flatMap(one => one.job_id ?? [])), known = new Set(people.flatMap(one => [one.email_mark, one.phone_mark]).filter(value => value !== null))
  let jobs: Linked[] = []
  for (;;) {
    const ids = JSON.stringify(jobs.map(job => job.id))
    const { results } = await ctx.db.prepare(`SELECT id, ref, name, email, phone, email_mark, phone_mark FROM doorplate_jobs
      WHERE id IN (SELECT value FROM json_each(?1)) OR email_mark IN (SELECT value FROM json_each(?2)) OR phone_mark IN (SELECT value FROM json_each(?2))
        OR id IN (SELECT other.job_id FROM doorplate_job_events own JOIN doorplate_job_events other ON other.customer=own.customer WHERE own.job_id IN (SELECT value FROM json_each(?1)) OR own.job_id IN (SELECT value FROM json_each(?3)))
      ORDER BY recorded_at`).bind(seeds, JSON.stringify([...known]), ids).all<Linked>()
    const before = known.size
    for (const job of results) for (const value of [job.email_mark, job.phone_mark]) if (value) known.add(value)
    if (results.length === jobs.length && known.size === before) break
    jobs = results
  }
  const { results: customers } = jobs.length ? await ctx.db.prepare('SELECT DISTINCT job_id, customer FROM doorplate_job_events WHERE job_id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(jobs.map(job => job.id))).all<{ job_id: string; customer: string }>() : { results: [] }
  const ties = new Map(jobs.map(job => [job.id, [job.email_mark, job.phone_mark].filter(value => value !== null)]))
  for (const { job_id, customer } of customers) ties.get(job_id)!.push(`customer:${customer}`)
  const along = new Map<string, string[]>()
  for (const [id, own] of ties) for (const tie of own) along.set(tie, [...along.get(tie) ?? [], id])
  return people.map(one => {
    const marks = new Set([one.email_mark, one.phone_mark].filter(value => value !== null)), theirs = new Set<string>()
    const next = [...(one.job_id && ties.has(one.job_id) ? [one.job_id] : []), ...[...marks].flatMap(value => along.get(value) ?? [])]
    for (let id; (id = next.pop());) {
      if (theirs.has(id)) continue
      theirs.add(id)
      for (const tie of ties.get(id)!) {
        if (!tie.startsWith('customer:')) marks.add(tie)
        next.push(...along.get(tie)!)
      }
    }
    const own = jobs.filter(job => theirs.has(job.id))
    // Someone without an address or number is known by the job alone.
    return { jobs: own, all: [...marks, ...own.filter(job => !job.email_mark && !job.phone_mark).map(job => `job:${job.id}`)] }
  })
}
async function linked(ctx: Context, given: Person) {
  const { jobs, all } = (await connected(ctx, [given]))[0]!
  const { results: held } = await ctx.db.prepare('SELECT mark FROM doorplate_optouts WHERE mark IN (SELECT value FROM json_each(?))').bind(JSON.stringify(all)).all<{ mark: string }>()
  return { jobs, all, fresh: all.filter(value => !held.some(row => row.mark === value)) }
}

/**
 * An opt-out follows the person. A job that shares an address or number with one
 * hands it to its other address, and a corrected job keeps the one it had.
 */
export async function carryOptout(ctx: Context, job: Marks & { id: string; email: string | null }, before?: Marks) {
  // Who said it to every letter is carried as that, also where another address of theirs only said it to messages about reviews.
  const widest = async (row: Marks) => {
    const { results } = await ctx.db.prepare('SELECT reason, said_at, evidence FROM doorplate_optouts WHERE mark IN (?,?,?) ORDER BY said_at').bind(row.email_mark, row.phone_mark, `job:${job.id}`).all<Optout>()
    return results.find(row => noteOf(row).said_to !== null) ?? results[0] ?? null
  }
  const now = await widest(job), old = now ? null : before ? await widest(before) : null, stop = now ?? old
  if (!stop) return { may_ask: true, statements: [] }
  const all = now ? [job.email_mark, job.phone_mark].filter(value => value !== null) : [`job:${job.id}`]
  const { text, said_to, at } = noteOf(stop), email = job.email && stopAddress(job.email)
  // A stop whose address nobody knew any more has one again, so it is handed on as a new one.
  const known = email ? [ctx.db.prepare(`UPDATE doorplate_optouts AS o SET evidence=json_set(${asNote},'$.email',?1,'$.heard',?4,'$.n',${lastNumber}+1) WHERE o.mark=?2 AND o.reason='opted_out' AND o.evidence NOT IN (${apart})
    AND ${part('email')} IS NULL AND NOT EXISTS (SELECT 1 FROM doorplate_jobs j WHERE j.email_mark=?2 AND j.email IS NOT NULL AND j.id<>?3)`).bind(email, job.email_mark, job.id, ctx.now)] : []
  const carried = all.map((mark): Entry => ({ mark, reason: stop.reason, said_at: stop.said_at, text,
    ...(said_to === null ? {} : { note: { text, said_to, at, ...(email ? mark === job.email_mark ? { email } : { with_email: true } : {}) } }) }))
  return { may_ask: false, statements: [...known, ...markStatements(ctx, carried, said_to === null ? [] : carried)] }
}

export interface Person extends Marks { job_id: string | null }
async function person(ctx: Context, input: Input): Promise<Person> {
  if (input.request_id === undefined && input.job_id === undefined) {
    if (!input.email && !input.phone) throw new Invalid('Say who: email, phone, or the id of a request or job.')
    return { job_id: null, ...await marks(ctx, input) }
  }
  const found = await ctx.db.prepare(`SELECT id AS job_id, email_mark, phone_mark FROM doorplate_jobs WHERE id=? OR id=(SELECT job_id FROM doorplate_requests WHERE id=?)`)
    .bind(input.job_id ?? null, input.request_id ?? null).first<Person>()
  if (!found) throw new Invalid('No request or job has this id.', 'missing')
  return found
}

/** The jobs a call about a person reaches, for whoever has to approve it. Contact details stay out. */
export async function reach(ctx: Context, input: Input) {
  if (input.review_id !== undefined && !['email', 'phone', 'request_id', 'job_id'].some(key => input[key] !== undefined)) return 'The reviewer of this review, and the job it is on if there is one.'
  const refs = (await linked(ctx, await person(ctx, input))).jobs.map(job => job.ref)
  return refs.length ? `${refs.length === 1 ? 'Job' : `${refs.length} jobs`} of this person: ${refs.slice(0, 10).join(', ')}${refs.length > 10 ? ' and more' : ''}.` : 'No job of this person is on record.'
}

/** `note` says whether the person wants no letters from the company at all, or only none of these. */
export async function sayStop(ctx: Context, input: Input, note: Pick<Note, 'text' | 'said_to' | 'at'>) {
  const who = await person(ctx, input)
  const { changed: [changed], sent, nameless: [nameless] } = await optOut(ctx, [{ who, email: text(input, 'email'), text: note.text, said_to: note.said_to, at: note.at }])
  const alone = !who.email_mark && !who.phone_mark
  return { opted_out: true, already: !changed,
    ...(sent.length ? { sent_after_optout: sent, warning: 'These requests went out after the person said stop. Tell the owner and find out why.' } : {}),
    ...(alone ? { only_this_job: 'This job has no email or phone, so the person cannot be recognised on another job. Record the email or phone they use as an opt-out too, if you learn it.' } : {}),
    ...(nameless ? { not_handed_on: 'This person was erased here earlier and their address is not kept, so Doorplate cannot hand this stop on.' } : {}),
    final: `This person is never asked again${alone ? ' for this job' : ', for any job'}. Nothing in Doorplate can undo it. ${ctx.relayCarries && !alone && !nameless ? 'If their email is on record, the company\'s mail relay is told and its other tools stop too.' : 'Take it to the company\'s other tools with their stops.take too, and tell whoever else sends its mail.'}` }
}
export const recordOptout = (ctx: Context, input: Input) =>
  sayStop(ctx, input, { text: text(input, 'evidence')!, said_to: ways.company, at: instant(ctx, input, 'said_at') })

/** The person's own click on the link in a message. They choose between messages like it and every letter of the company. */
export async function stopByToken(ctx: Context, token: string) {
  const found = await ctx.db.prepare('SELECT id, job_id FROM doorplate_requests WHERE stop_token=?').bind(token).first<{ id: string; job_id: string }>()
  if (!found) return null
  return { found, stop: (everything: boolean) => sayStop(ctx, { request_id: found.id }, { at: ctx.now,
    text: everything ? allLetters : linkUsed, said_to: everything ? ways.link : null }) }
}

interface Written { id: string; listing_id: string; job_id: string | null; reviewer: string | null; text: string | null; live_text: string | null; erased_at: string | null }
const several = (value: string) => wordCount(value) > 1
const long = (value: string | null) => value !== null && wordCount(value) >= 5

/** Reviews on no job that carry the person's name. Only a person can say whether they are theirs. */
async function perhapsTheirs(ctx: Context, names: string[], known: string[]) {
  const people = names.map(name => squash(name).split(' ')).filter(parts => parts[0])
  if (!people.length) return []
  const { results } = await ctx.db.prepare('SELECT id, reviewer FROM doorplate_reviews WHERE reviewer IS NOT NULL AND job_id IS NULL').all<{ id: string; reviewer: string }>()
  return results.filter(row => !known.includes(row.id) && people.some(parts => {
    const [first, last] = squash(row.reviewer).split(' ')
    return first === parts[0] && (!last || !parts[1] || last.startsWith(parts[1]) || parts[1].startsWith(last))
  })).map(row => row.id).slice(0, 20)
}

export async function erasePerson(ctx: Context, input: Input) {
  const columns = 'id, listing_id, job_id, reviewer, text, live_text, erased_at'
  const named = input.review_id === undefined ? null : await ctx.db.prepare(`SELECT ${columns} FROM doorplate_reviews WHERE id=?`).bind(input.review_id).first<Written>()
  if (input.review_id !== undefined && !named) throw new Invalid('No review has this review_id.', 'missing')
  const byContact = ['email', 'phone', 'request_id', 'job_id'].some(key => input[key] !== undefined)
  const given = byContact ? await person(ctx, input) : named ? named.job_id ? await person(ctx, { job_id: named.job_id }) : null : await person(ctx, input)
  const { jobs, all, fresh } = given ? await linked(ctx, given) : { jobs: [], all: [], fresh: [] }
  const told = await toldBeforeErasure(ctx, all)
  if (told === 'soon') throw new Invalid('This person told the company to stop writing, and its mail relay has not heard it yet: it does not answer just now. Without the address nobody could tell it any more, so nothing was erased.', 'conflict', 'Call doorplate.person.erase again in a few minutes.')
  const ids = JSON.stringify(jobs.map(job => job.id))
  const matched = (await ctx.db.prepare(`SELECT ${columns} FROM doorplate_reviews WHERE job_id IN (SELECT value FROM json_each(?))`).bind(ids).all<Written>()).results
  const reviews = [...matched, ...(named && !matched.some(row => row.id === named.id) ? [named] : [])].filter(row => !row.erased_at)
  const theirs = JSON.stringify(reviews.map(row => row.id))
  const texts = async (sql: string) => (await ctx.db.prepare(sql).bind(theirs).all<{ text: string }>()).results.map(row => row.text)
  const written = [...reviews.map(row => row.text), ...await texts('SELECT text FROM doorplate_review_versions WHERE text IS NOT NULL AND review_id IN (SELECT value FROM json_each(?))')]
  const answers = [...reviews.map(row => row.live_text), ...await texts('SELECT text FROM doorplate_replies WHERE review_id IN (SELECT value FROM json_each(?))')]
  const names = [...jobs.map(job => job.name), ...reviews.map(row => row.reviewer)].filter(name => name !== null)
  // Short words such as "Great service" name nobody and others write them too.
  // A single name such as Rose or May also stands for other things, so it goes only from the copies of the listing that shows the review.
  const everywhere = [...names.filter(several), ...jobs.flatMap(job => [job.email, job.phone]), text(input, 'email'), text(input, 'phone'), ...written.filter(long)].filter(value => value !== null)
  const here = [...everywhere, ...names, ...answers.filter(value => long(value) || value !== null && names.some(name => occursIn(value, squash(name).split(' ')[0]!)))].filter(value => value !== null)

  const statements = [...await redactionStatements(ctx.db), ...await invalidateTransfersStatements(ctx.db)]
  const pages = reviews.map(row => row.listing_id)
  const probes = everywhere.map(value => probe(value, 5))
  const { results: copies } = await ctx.db.prepare(`SELECT id, listing_id FROM doorplate_readings WHERE listing_id IN (SELECT value FROM json_each(?))
    OR EXISTS (SELECT 1 FROM json_each(?) WHERE instr(lower(copy), value)>0)`).bind(JSON.stringify(pages), JSON.stringify(probes)).all<{ id: string; listing_id: string }>()
  let cleaned = 0
  for (const row of copies) {
    const copy = (await ctx.db.prepare('SELECT copy FROM doorplate_readings WHERE id=?').bind(row.id).first<string>('copy'))!
    const left = strike(copy, pages.includes(row.listing_id) ? here : everywhere)
    if (left === copy) continue
    cleaned++
    statements.push(ctx.db.prepare('UPDATE doorplate_readings SET copy=? WHERE id=?').bind(left, row.id))
  }
  const { results: requests } = await ctx.db.prepare('SELECT id FROM doorplate_requests WHERE job_id IN (SELECT value FROM json_each(?))').bind(ids).all<{ id: string }>()
  const { results: noted } = await ctx.db.prepare(`SELECT email FROM (SELECT o.mark, ${part('email')} AS email FROM doorplate_optouts o) WHERE email IS NOT NULL AND mark IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(all)).all<{ email: string }>()
  const kept = noted.map(row => row.email)
  const held = await closeHeldCalls(ctx, { marks: all, words: [...everywhere, ...kept, ...answers.filter(long)].filter(value => value !== null),
    ids: [...jobs.flatMap(job => [job.id, job.ref]), ...requests.map(row => row.id), ...reviews.map(row => row.id)] })
  // An answer of stops.take names addresses, and the door keeps it for a while in case somebody asks for it again.
  const addresses = new Set([...kept, ...[...jobs.map(job => job.email), text(input, 'email')].flatMap(value => value ? [value, plainEmail(value)] : [])])
  const answersKept = [...addresses].flatMap(address => [['agent_door_calls', 'outcome'], ['agent_door_approvals', 'result']].map(([table, column]) =>
    ctx.db.prepare(`UPDATE ${table} SET ${column}=replace(${column},?1,?2) WHERE instr(${column},?1)>0`).bind(JSON.stringify(address), JSON.stringify(erased))))
  statements.push(...held.statements, ...answersKept, ...markStatements(ctx, fresh.map(mark => ({ mark, reason: 'erased', said_at: ctx.now, text: 'Erased on request' }))),
    ctx.db.prepare('UPDATE doorplate_optouts SET evidence=? WHERE mark IN (SELECT value FROM json_each(?))').bind(erased, JSON.stringify(all)))
  for (const row of reviews) {
    statements.push(
      // The page may still show the review as it stands now. Its one-way mark keeps it from coming back.
      ctx.db.prepare('UPDATE OR IGNORE doorplate_reviews SET fingerprint=? WHERE id=?').bind(await fingerprint(row.listing_id, row), row.id),
      ctx.db.prepare('UPDATE doorplate_review_versions SET text=NULL WHERE review_id=?').bind(row.id),
      ctx.db.prepare(`UPDATE doorplate_replies SET text=? WHERE review_id=?`).bind(erased, row.id),
      ctx.db.prepare(`UPDATE doorplate_reviews SET reviewer=NULL, text=NULL, url=NULL, live_url=NULL, live_text=CASE WHEN live_text IS NULL THEN NULL ELSE ?1 END,
        closed_reason=CASE WHEN closed_reason IS NULL THEN NULL ELSE ?1 END, erased_at=?2 WHERE id=?3`).bind(erased, ctx.now, row.id))
  }
  for (const job of jobs) {
    const words = [job.name, job.email, job.phone].filter(value => value !== null)
    statements.push(
      ctx.db.prepare(`UPDATE doorplate_requests SET personal_line=NULL, evidence=CASE WHEN evidence IS NULL THEN NULL ELSE ? END WHERE job_id=?`).bind(erased, job.id),
      ctx.db.prepare('UPDATE doorplate_jobs SET ref=?, name=NULL, email=NULL, phone=NULL, what=NULL, erased_at=? WHERE id=?')
        .bind(strike(job.ref, words) === job.ref ? job.ref : `erased-${job.id.slice(4)}`, ctx.now, job.id))
  }
  // An approved write changes exactly one row first: the last job or review, or the marks when neither is on record.
  const nothing = !jobs.length && !reviews.length, marked = fresh.length || kept.length
  if (nothing && marked) statements.push(ctx.db.prepare('UPDATE doorplate_salt SET salt=salt WHERE id=1'))
  if (!nothing || marked) try { await write(ctx, statements.pop()!, statements) } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('agent_erasure_scope_changed')) throw error
    throw new Invalid('Another call about this person moved at the same moment, so nothing was erased.', 'conflict', 'Call doorplate.person.erase again.')
  }
  const perhaps = await perhapsTheirs(ctx, jobs.map(job => job.name).filter(name => name !== null), reviews.map(row => row.id))
  return { erased_jobs: jobs.length, erased_reviews: reviews.length, copies_cleaned: cleaned, held_calls_closed: held.closed,
    kept: all.length ? 'One-way marks that stop this person from ever being asked again. Dates, outcomes and counts stay without the person.' : 'Dates, ratings and counts stay without the person. No email or phone is known, so nothing stops a request for a job recorded later.',
    ...(told === 'unsure' ? { their_stop: 'This person had told the company to write no letters at all. Doorplate cannot tell whether the company\'s other tools heard it, and the address is gone here now. Unless you took it to them already, give it to each with its stops.take.' } : {}),
    ...(perhaps.length ? { perhaps_theirs: perhaps, next: 'These reviews are on no job and carry a like name, so they were left. Ask the owner whose they are. Erase each one that is theirs with doorplate.person.erase and review_id.' } : {}),
    outside: 'The public page still shows what the person wrote there. Leave their part out of the next copy.' }
}

/** Runs every hour. Removes contact details that are past their time. */
export async function expireContacts(ctx: Context) {
  const before = daysAfter(ctx.now, -keepContacts).slice(0, 10)
  await expireHeld(ctx, before).run()
  const old = 'finished_on < ? AND erased_at IS NULL AND (name IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL)'
  const kept = `max(recorded_at, COALESCE(${part('heard')},''))<? AND ${part('email')} IS NOT NULL`
  if (!await ctx.db.prepare(`SELECT 1 WHERE EXISTS (SELECT 1 FROM doorplate_jobs WHERE ${old}) OR EXISTS (SELECT 1 FROM doorplate_optouts o WHERE ${kept})`).bind(before, before).first()) return
  await ctx.db.batch([...await redactionStatements(ctx.db), ...await invalidateTransfersStatements(ctx.db),
    ctx.db.prepare(`UPDATE doorplate_jobs SET name=NULL, email=NULL, phone=NULL, erased_at=? WHERE ${old}`).bind(ctx.now, before),
    ctx.db.prepare(`UPDATE doorplate_optouts AS o SET evidence=json_remove(evidence,'$.email') WHERE ${kept}`).bind(before)])
}
