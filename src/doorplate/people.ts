import { invalidateTransfersStatements, redactionStatements } from '@runeditrun/rer/modules/portability/journal'
import { type Context, type Input, Invalid, daysAfter, instant, sha256, text } from './model.ts'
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

async function salt(ctx: Context) {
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

/** Every address and number that jobs connect with the ones given. */
async function linked(ctx: Context, given: Marks) {
  const { results } = await ctx.db.prepare(`SELECT id, email_mark, phone_mark FROM doorplate_jobs
    WHERE email_mark=? OR phone_mark=? ORDER BY recorded_at`).bind(given.email_mark, given.phone_mark).all<Marks & { id: string }>()
  const all = [...new Set([given, ...results].flatMap(row => [row.email_mark, row.phone_mark]).filter(mark => mark !== null))]
  const { results: held } = await ctx.db.prepare(`SELECT mark FROM doorplate_optouts WHERE mark IN (${all.map(() => '?').join()})`).bind(...all).all<{ mark: string }>()
  return { jobs: results, fresh: all.filter(value => !held.some(row => row.mark === value)) }
}

const mark = (ctx: Context, value: string, reason: Optout['reason'], evidence: string, at: string) => ctx.db.prepare(
  `INSERT INTO doorplate_optouts (mark, reason, evidence, said_at, recorded_by, recorded_at) VALUES (?,?,?,?,?,?) ON CONFLICT (mark) DO NOTHING`)
  .bind(value, reason, evidence, at, ctx.actor, ctx.now)

async function person(ctx: Context, input: Input): Promise<Marks> {
  if (input.request_id === undefined && input.job_id === undefined) {
    if (!input.email && !input.phone) throw new Invalid('Say who: email, phone, or the id of a request or job.')
    return marks(ctx, input)
  }
  const found = await ctx.db.prepare(`SELECT email_mark, phone_mark FROM doorplate_jobs WHERE id=? OR id=(SELECT job_id FROM doorplate_requests WHERE id=?)`)
    .bind(input.job_id ?? null, input.request_id ?? null).first<Marks>()
  if (!found) throw new Invalid('No request or job has this id.', 'missing')
  if (!found.email_mark && !found.phone_mark) throw new Invalid('This job has no email or phone, so there is nobody to recognise. Give the email or phone the person used.')
  return found
}

export async function recordOptout(ctx: Context, input: Input) {
  const at = instant(ctx, input, 'said_at'), evidence = text(input, 'evidence')!
  const { fresh } = await linked(ctx, await person(ctx, input))
  if (fresh.length) {
    const rows = fresh.map(value => mark(ctx, value, 'opted_out', evidence, at))
    await write(ctx, rows[0]!, rows.slice(1))
  }
  return { opted_out: true, already: !fresh.length, final: 'This person is never asked again, for any job. Nothing in Doorplate can undo it. Tell whoever sends the company\'s mail too: Doorplate cannot stop messages it does not know about.' }
}

/** The person's own click on the link in a message. */
export async function stopByToken(ctx: Context, token: string) {
  const found = await ctx.db.prepare('SELECT id, job_id FROM doorplate_requests WHERE stop_token=?').bind(token).first<{ id: string; job_id: string }>()
  if (!found) return null
  return { found, stop: async () => {
    const held = await ctx.db.prepare('SELECT email_mark, phone_mark FROM doorplate_jobs WHERE id=?').bind(found.job_id).first<Marks>()
    if (!held?.email_mark && !held?.phone_mark) {
      // Handed over in person, so there is no address to mark. The job itself stays closed.
      await mark(ctx, `job:${found.job_id}`, 'opted_out', 'The customer used the link in the message', ctx.now).run()
      return
    }
    await recordOptout(ctx, { request_id: found.id, said_at: ctx.now, evidence: 'The customer used the link in the message' })
  } }
}

const erased = '[erased]'
export async function erasePerson(ctx: Context, input: Input) {
  const given = await person(ctx, input)
  const { jobs, fresh } = await linked(ctx, given)
  const rows = fresh.map(value => mark(ctx, value, 'erased', 'Erased on request', ctx.now))
  const statements = [...await redactionStatements(ctx.db), ...await invalidateTransfersStatements(ctx.db), ...rows]
  for (const job of jobs) {
    const { results } = await ctx.db.prepare(`SELECT id, reviewer, text FROM doorplate_reviews WHERE job_id=? AND erased_at IS NULL`).bind(job.id)
      .all<{ id: string; reviewer: string | null; text: string | null }>()
    for (const review of results) {
      const { results: old } = await ctx.db.prepare('SELECT text FROM doorplate_review_versions WHERE review_id=? AND text IS NOT NULL').bind(review.id).all<{ text: string }>()
      for (const words of [review.reviewer, review.text, ...old.map(row => row.text)]) {
        if (words) statements.push(ctx.db.prepare(`UPDATE doorplate_readings SET copy=replace(copy,?,'${erased}')
          WHERE listing_id=(SELECT listing_id FROM doorplate_reviews WHERE id=?) AND instr(copy,?)>0`).bind(words, review.id, words))
      }
      statements.push(
        ctx.db.prepare('UPDATE doorplate_review_versions SET text=NULL WHERE review_id=?').bind(review.id),
        ctx.db.prepare(`UPDATE doorplate_replies SET text='${erased}' WHERE review_id=?`).bind(review.id),
        ctx.db.prepare(`UPDATE doorplate_reviews SET reviewer=NULL, text=NULL, live_text=CASE WHEN live_text IS NULL THEN NULL ELSE '${erased}' END, erased_at=? WHERE id=?`).bind(ctx.now, review.id))
    }
    statements.push(
      ctx.db.prepare(`UPDATE doorplate_requests SET personal_line=NULL, evidence=CASE WHEN evidence IS NULL THEN NULL ELSE '${erased}' END WHERE job_id=?`).bind(job.id),
      ctx.db.prepare('UPDATE doorplate_jobs SET name=NULL, email=NULL, phone=NULL, what=NULL, erased_at=? WHERE id=?').bind(ctx.now, job.id))
  }
  // An approved write changes exactly one row first: the last job, or the last new mark when no job is on record.
  if (jobs.length || fresh.length) await write(ctx, statements.pop()!, statements)
  return { erased_jobs: jobs.length, kept: 'One-way marks that stop this person from ever being asked again. Dates, outcomes and counts stay without the person.' }
}

/** Runs every hour. Removes contact details that are past their time. */
export async function expireContacts(ctx: Context) {
  const before = daysAfter(ctx.now, -keepContacts).slice(0, 10)
  const old = 'finished_on < ? AND erased_at IS NULL AND (name IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL)'
  if (!await ctx.db.prepare(`SELECT 1 FROM doorplate_jobs WHERE ${old} LIMIT 1`).bind(before).first()) return
  await ctx.db.batch([...await redactionStatements(ctx.db), ...await invalidateTransfersStatements(ctx.db),
    ctx.db.prepare(`UPDATE doorplate_jobs SET name=NULL, email=NULL, phone=NULL, erased_at=? WHERE ${old}`).bind(ctx.now, before)])
}
