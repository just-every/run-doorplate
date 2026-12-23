import { invalidateTransfersStatements, redactionStatements } from '@runeditrun/rer/modules/portability/journal'
import { closeHeldCalls, expireHeld } from './held.ts'
import { type Context, type Input, Invalid, daysAfter, erased, fingerprint, instant, occursIn, probe, sha256, squash, strike, text, wordCount } from './model.ts'
import { write } from './write.ts'

/** Contact details of a job are removed after this many days. The one-way marks stay. */
export const keepContacts = 365

export const plainEmail = (value: string) => value.trim().toLowerCase()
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
export async function marks(ctx: Context, input: { email?: unknown; phone?: unknown }): Promise<Marks> {
  const key = await salt(ctx)
  return {
    email_mark: input.email ? await sha256(`${key}:email:${plainEmail(String(input.email))}`) : null,
    phone_mark: input.phone ? await sha256(`${key}:phone:${plainPhone(String(input.phone))}`) : null,
  }
}

export interface Optout { reason: 'opted_out' | 'erased'; said_at: string }
export async function optedOut(ctx: Pick<Context, 'db'>, job: Marks & { id: string }) {
  return ctx.db.prepare('SELECT reason, said_at FROM doorplate_optouts WHERE mark IN (?,?,?) ORDER BY said_at LIMIT 1')
    .bind(job.email_mark, job.phone_mark, `job:${job.id}`).first<Optout>()
}

interface Linked extends Marks { id: string; ref: string; name: string | null; email: string | null; phone: string | null }
/** Every job, address and number that jobs, or the job tool's own id of the customer, connect with the ones given, however many steps apart. */
async function linked(ctx: Context, given: Person) {
  const known = new Set([given.email_mark, given.phone_mark].filter(value => value !== null))
  let jobs: Linked[] = []
  for (;;) {
    const { results } = await ctx.db.prepare(`SELECT id, ref, name, email, phone, email_mark, phone_mark FROM doorplate_jobs
      WHERE id=?1 OR email_mark IN (SELECT value FROM json_each(?2)) OR phone_mark IN (SELECT value FROM json_each(?2))
        OR id IN (SELECT other.job_id FROM doorplate_job_events own JOIN doorplate_job_events other ON other.customer=own.customer WHERE own.job_id=?1 OR own.job_id IN (SELECT value FROM json_each(?3)))
      ORDER BY recorded_at`).bind(given.job_id, JSON.stringify([...known]), JSON.stringify(jobs.map(job => job.id))).all<Linked>()
    const before = known.size
    for (const job of results) for (const value of [job.email_mark, job.phone_mark]) if (value) known.add(value)
    if (results.length === jobs.length && known.size === before) break
    jobs = results
  }
  // Someone without an address or number is known by the job alone.
  const all = [...known, ...jobs.filter(job => !job.email_mark && !job.phone_mark).map(job => `job:${job.id}`)]
  const { results: held } = await ctx.db.prepare('SELECT mark FROM doorplate_optouts WHERE mark IN (SELECT value FROM json_each(?))').bind(JSON.stringify(all)).all<{ mark: string }>()
  return { jobs, all, fresh: all.filter(value => !held.some(row => row.mark === value)) }
}

const mark = (ctx: Context, value: string, reason: Optout['reason'], evidence: string, at: string) => ctx.db.prepare(
  `INSERT INTO doorplate_optouts (mark, reason, evidence, said_at, recorded_by, recorded_at) VALUES (?,?,?,?,?,?) ON CONFLICT (mark) DO NOTHING`)
  .bind(value, reason, evidence, at, ctx.actor, ctx.now)

/**
 * An opt-out follows the person. A job that shares an address or number with one
 * hands it to its other address, and a corrected job keeps the one it had.
 */
export async function carryOptout(ctx: Context, job: Marks & { id: string }, before?: Marks) {
  const held = (row: Marks) => ctx.db.prepare('SELECT reason, evidence, said_at FROM doorplate_optouts WHERE mark IN (?,?,?) ORDER BY said_at LIMIT 1')
    .bind(row.email_mark, row.phone_mark, `job:${job.id}`).first<Optout & { evidence: string }>()
  const now = await held(job), old = now ? null : before ? await held(before) : null, stop = now ?? old
  if (!stop) return { may_ask: true, statements: [] }
  const all = now ? [job.email_mark, job.phone_mark].filter(value => value !== null) : [`job:${job.id}`]
  return { may_ask: false, statements: all.map(value => mark(ctx, value, stop.reason, stop.evidence, stop.said_at)) }
}

interface Person extends Marks { job_id: string | null }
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

export async function recordOptout(ctx: Context, input: Input) {
  const at = instant(ctx, input, 'said_at'), evidence = text(input, 'evidence')!
  const who = await person(ctx, input), { jobs, fresh } = await linked(ctx, who)
  // What went out after the person said stop is marked, also when nobody wrote the opt-out down until now.
  const late = `outcome IN ('sent','handed_over') AND after_optout=0 AND outcome_at>? AND job_id IN (SELECT value FROM json_each(?))`, ids = JSON.stringify(jobs.map(job => job.id))
  const sent = (await ctx.db.prepare(`SELECT id FROM doorplate_requests WHERE ${late}`).bind(at, ids).all<{ id: string }>()).results.map(row => row.id)
  if (fresh.length) {
    const rows = fresh.map(value => mark(ctx, value, 'opted_out', evidence, at))
    await write(ctx, rows[0]!, [...rows.slice(1), ctx.db.prepare(`UPDATE doorplate_requests SET after_optout=1 WHERE ${late}`).bind(at, ids)])
  }
  const alone = !who.email_mark && !who.phone_mark
  return { opted_out: true, already: !fresh.length,
    ...(sent.length && fresh.length ? { sent_after_optout: sent, warning: 'These requests went out after the person said stop. Tell the owner and find out why.' } : {}),
    ...(alone ? { only_this_job: 'This job has no email or phone, so the person cannot be recognised on another job. Record the email or phone they use as an opt-out too, if you learn it.' } : {}),
    final: `This person is never asked again${alone ? ' for this job' : ', for any job'}. Nothing in Doorplate can undo it. Tell whoever sends the company's mail too: Doorplate cannot stop messages it does not know about.` }
}

/** How an opt-out by the person's own click is told from one that somebody wrote down for them. */
export const usedLink = 'The customer used the link in the message'
/** The person's own click on the link in a message. */
export async function stopByToken(ctx: Context, token: string) {
  const found = await ctx.db.prepare('SELECT id, job_id FROM doorplate_requests WHERE stop_token=?').bind(token).first<{ id: string; job_id: string }>()
  if (!found) return null
  return { found, stop: () => recordOptout(ctx, { request_id: found.id, said_at: ctx.now, evidence: usedLink }) }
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
  const held = await closeHeldCalls(ctx, { marks: all, words: [...everywhere, ...answers.filter(long)].filter(value => value !== null),
    ids: [...jobs.flatMap(job => [job.id, job.ref]), ...requests.map(row => row.id), ...reviews.map(row => row.id)] })
  statements.push(...held.statements, ...fresh.map(value => mark(ctx, value, 'erased', 'Erased on request', ctx.now)),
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
  const nothing = !jobs.length && !reviews.length
  if (nothing && fresh.length) statements.push(ctx.db.prepare('UPDATE doorplate_salt SET salt=salt WHERE id=1'))
  if (!nothing || fresh.length) try { await write(ctx, statements.pop()!, statements) } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('agent_erasure_scope_changed')) throw error
    throw new Invalid('Another call about this person moved at the same moment, so nothing was erased.', 'conflict', 'Call doorplate.person.erase again.')
  }
  const perhaps = await perhapsTheirs(ctx, jobs.map(job => job.name).filter(name => name !== null), reviews.map(row => row.id))
  return { erased_jobs: jobs.length, erased_reviews: reviews.length, copies_cleaned: cleaned, held_calls_closed: held.closed,
    kept: all.length ? 'One-way marks that stop this person from ever being asked again. Dates, outcomes and counts stay without the person.' : 'Dates, ratings and counts stay without the person. No email or phone is known, so nothing stops a request for a job recorded later.',
    ...(perhaps.length ? { perhaps_theirs: perhaps, next: 'These reviews are on no job and carry a like name, so they were left. Ask the owner whose they are. Erase each one that is theirs with doorplate.person.erase and review_id.' } : {}),
    outside: 'The public page still shows what the person wrote there. Leave their part out of the next copy.' }
}

/** Runs every hour. Removes contact details that are past their time. */
export async function expireContacts(ctx: Context) {
  const before = daysAfter(ctx.now, -keepContacts).slice(0, 10)
  await expireHeld(ctx, before).run()
  const old = 'finished_on < ? AND erased_at IS NULL AND (name IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL)'
  if (!await ctx.db.prepare(`SELECT 1 FROM doorplate_jobs WHERE ${old} LIMIT 1`).bind(before).first()) return
  await ctx.db.batch([...await redactionStatements(ctx.db), ...await invalidateTransfersStatements(ctx.db),
    ctx.db.prepare(`UPDATE doorplate_jobs SET name=NULL, email=NULL, phone=NULL, erased_at=? WHERE ${old}`).bind(ctx.now, before)])
}
