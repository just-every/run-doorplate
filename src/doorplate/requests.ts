import { onlyThisComputer } from '../modules/agent-door/own-key-connection.ts'
import { type Context, type Input, Invalid, dayOrInstant, daysAfter, daysBetween, erased, id, instant, text } from './model.ts'
import { companyName, currentFacts } from './facts.ts'
import { type Listing, linkAdvice, listings, requireListing } from './listings.ts'
import { type Marks, type Optout, carryOptout, marks, optedOut } from './people.ts'
import { checkPersonalLine, siteNote } from './rules.ts'
import { nameForCustomers, siteOf } from './sites.ts'
import { askRelay } from './stops/index.ts'
import { erasedEarlier, noteOf, whereSaid } from './stops/note.ts'
import { write } from './write.ts'
import { companyZone, dayOf, dayText, noZone, spokenDay } from './zone.ts'

/** Days between proof of the first request and the one follow-up. */
export const followUpAfter = 5
/** After this many days a follow-up is no longer suggested. */
export const followUpUntil = 45

export interface Job extends Marks {
  id: string
  ref: string
  kind: 'finished_job' | 'good_moment'
  finished_on: string
  what: string | null
  name: string | null
  email: string | null
  phone: string | null
  skip_reason: string | null
  skipped_at: string | null
  erased_at: string | null
}
export interface Request {
  id: string
  job_id: string
  step: 1 | 2
  listing_id: string
  review_url: string
  personal_line: string | null
  stop_token: string
  prepared_by: string
  prepared_at: string
  outcome: 'prepared' | 'handed_over' | 'sent' | 'not_sent'
  outcome_at: string | null
  outcome_by: string | null
  evidence: string | null
  after_optout: number
}

async function requireJob(ctx: Context, input: Input) {
  const job = await ctx.db.prepare('SELECT * FROM doorplate_jobs WHERE id=? OR ref=?').bind(input.job_id ?? null, input.ref ?? null).first<Job>()
  if (!job) throw new Invalid('No job has this id or ref.', 'missing', 'Record the job first with doorplate.job.record, or call doorplate.request.list for the jobs on record.')
  return job
}
const requestsOf = async (ctx: Context, jobId: string) =>
  (await ctx.db.prepare('SELECT * FROM doorplate_requests WHERE job_id=? ORDER BY step').bind(jobId).all<Request>()).results
const provenAt = (request?: Request) => request && ['sent', 'handed_over'].includes(request.outcome) ? request.outcome_at : null

/** Other jobs of the same address or number on the same day of the company. */
export async function sameCustomerAndDay(ctx: Pick<Context, 'db'>, job: Marks & { ref: string; finished_on: string }) {
  const [zone, { results }] = await Promise.all([companyZone(ctx.db), ctx.db.prepare(`SELECT ref, finished_on, skip_reason, j.rowid AS place, EXISTS (SELECT 1 FROM doorplate_requests r WHERE r.job_id=j.id) AS has_request
    FROM doorplate_jobs j WHERE ref<>? AND (email_mark=? OR phone_mark=?)`)
    .bind(job.ref, job.email_mark, job.phone_mark).all<{ ref: string; finished_on: string; skip_reason: string | null; place: number; has_request: number }>()])
  return results.filter(row => dayOf(zone, row.finished_on) === dayOf(zone, job.finished_on))
}

export async function recordJob(ctx: Context, input: Input) {
  const ref = text(input, 'ref')!
  const finished = dayOrInstant(ctx, input.finished_on, 'finished_on')
  const given = await marks(ctx, input)
  const old = await ctx.db.prepare('SELECT * FROM doorplate_jobs WHERE ref=?').bind(ref).first<Job>()
  // A correction names what changes. What it leaves out stays.
  const job = { kind: input.kind ?? old?.kind ?? 'finished_job', what: text(input, 'what') ?? old?.what ?? null,
    name: text(input, 'name') ?? old?.name ?? null, email: text(input, 'email') ?? old?.email ?? null, phone: text(input, 'phone') ?? old?.phone ?? null }
  const known: Marks = { email_mark: given.email_mark ?? old?.email_mark ?? null, phone_mark: given.phone_mark ?? old?.phone_mark ?? null }
  const same = old && old.finished_on === finished && old.name === job.name && old.email_mark === known.email_mark && old.phone_mark === known.phone_mark
  if (old) {
    if (same && old.what === job.what && old.kind === job.kind) return { job_id: old.id, ref, already: true }
    if (old.erased_at) throw new Invalid(`The contact details behind ${ref} were erased, so they cannot be filled in again.`, 'conflict')
    if (!same && (await requestsOf(ctx, old.id)).some(provenAt)) {
      throw new Invalid(`A request for ${ref} already went out, so its customer and date stay as they are.`, 'conflict', 'Use another ref for another job.')
    }
  }
  // The same day is the company's day, also where one job was recorded with a time and the other without.
  const zone = await companyZone(ctx.db), day = dayOf(zone, finished)
  const onThatDay = (rows: Array<{ ref: string; finished_on: string }>) => rows.find(row => dayOf(zone, row.finished_on) === day)?.ref ?? null
  const twin = same ? null : (await sameCustomerAndDay(ctx, { ref, finished_on: finished, ...known }))[0]?.ref ?? null
  if (twin && input.another_job !== true) {
    throw new Invalid(`${twin} is already on record for the same customer on the same day.`, 'already_done',
      'If this is the same job, use that ref. If it really is another job for this customer, repeat the call with another_job:true and a new idempotency_key.')
  }
  const jobId = old?.id ?? id('job'), carried = await carryOptout(ctx, { id: jobId, email: job.email, ...known }, old ?? undefined)
  const values = [job.kind, finished, job.what, job.name, job.email, job.phone, known.email_mark, known.phone_mark]
  const made = await write(ctx, old
    ? ctx.db.prepare('UPDATE doorplate_jobs SET kind=?, finished_on=?, what=?, name=?, email=?, phone=?, email_mark=?, phone_mark=? WHERE id=? AND erased_at IS NULL').bind(...values, jobId)
    : ctx.db.prepare(`INSERT INTO doorplate_jobs (kind, finished_on, what, name, email, phone, email_mark, phone_mark, id, ref, recorded_by, recorded_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (ref) DO NOTHING`).bind(...values, jobId, ref, ctx.actor, ctx.now), carried.statements)
  if (!made) throw new Invalid(`${ref} was recorded or erased at the same moment by someone else.`, 'conflict')
  // Without an address or number only the name and day can hint that a job is on record twice.
  const alike = known.email_mark || known.phone_mark || !job.name ? null : onThatDay((await ctx.db.prepare('SELECT ref, finished_on FROM doorplate_jobs WHERE id<>? AND lower(name)=lower(?)')
    .bind(jobId, job.name).all<{ ref: string; finished_on: string }>()).results)
  return { job_id: jobId, ref, ...(old ? { corrected: true } : {}), may_ask: carried.may_ask,
    ...(carried.may_ask ? {} : { reason: 'The person of this job opted out or was erased earlier. Do not ask them.' }),
    ...(alike ? { same_name_same_day: alike, advice: `${alike} has the same name and day. If it is the same job, do not ask twice: call doorplate.job.skip for one of them with reason asked_for_another_job.` } : {}) }
}

/** Reasons a job is not asked. How happy the customer seemed is not one of them. */
export async function skipJob(ctx: Context, input: Input) {
  const job = await requireJob(ctx, input)
  if ((await requestsOf(ctx, job.id)).some(provenAt)) throw new Invalid(`A request for ${job.ref} already went out.`, 'already_done')
  await write(ctx, ctx.db.prepare('UPDATE doorplate_jobs SET skip_reason=?, skipped_at=? WHERE id=?').bind(input.reason, ctx.now, job.id))
  return { job_id: job.id, ref: job.ref, state: 'skipped', reason: input.reason }
}

/** The page to ask for. Sites that forbid asking, or that nobody has read, are never chosen. */
async function chooseListing(ctx: Context, input: Input): Promise<Listing> {
  const found = (await listings(ctx)).filter(row => row.state === 'found')
  if (input.site !== undefined || input.listing_id !== undefined) {
    const wanted = input.listing_id === undefined ? siteOf(input.site) : null
    const here = wanted ? found.filter(row => row.site === wanted.site) : [await requireListing(ctx, input.listing_id)]
    const note = await siteNote(ctx, wanted?.site ?? here[0]!.site, here[0]?.site_name ?? wanted?.name)
    refuseSite(note, await companyZone(ctx.db))
    const listing = here.find(row => row.review_url)
    if (!listing) throw new Invalid(here.length ? `The ${here[0]!.site_name} listing has no review_url on record, so a customer would not know where to write.` : `No ${wanted!.name} listing is on record.`, 'evidence_missing',
      'Save the listing with doorplate.listing.save, with review_url set to the page where a customer writes a review.')
    return listing
  }
  const open: Listing[] = []
  for (const listing of found.filter(row => row.review_url)) {
    const { asking } = await siteNote(ctx, listing.site)
    if (['allowed', 'no_rule_found'].includes(asking)) open.push(listing)
  }
  if (open.length === 1) return open[0]!
  if (open.length) throw new Invalid(`Several sites allow asking: ${open.map(row => row.site).join(', ')}. Choose one with site, without regard to what this customer may write.`)
  throw new Invalid('No listing on record both allows asking and has a review_url.', 'evidence_missing',
    'Read doorplate.rules.read. Then save a listing with a review_url on a site that allows asking.')
}
function refuseSite(note: Awaited<ReturnType<typeof siteNote>>, zone: string | null) {
  if (note.asking === 'forbidden') {
    throw new Invalid(`${note.name} does not allow asking for reviews. ${note.basis === 'saved' ? `Note read on ${dayText(zone, note.read_at!)}` : `Starter note of ${note.gathered_on}, gathered from search summaries and not read at the source`}, ${note.source_url}: ${note.note}`, 'rule_refused',
      'Choose another site. If the site\'s own page says something else, save what it says with doorplate.rules.save.')
  }
  if (note.asking === 'unknown' || note.asking === 'unclear') {
    throw new Invalid(`${note.asking === 'unknown' ? `Nobody has recorded what ${note.name} says about asking for reviews.` : `The note on ${note.name} leaves open whether asking is allowed.`} Asking is not prepared on a guess.`, 'rule_refused',
      'Read the site\'s own rules and save what they say with doorplate.rules.save. If the site publishes no rule about it, save asking:"no_rule_found" with the page you searched.')
  }
}

export async function prepareRequest(ctx: Context, input: Input) {
  const job = await requireJob(ctx, input), step = input.follow_up === true ? 2 : 1
  const before = await requestsOf(ctx, job.id), [first] = before, old = before[step - 1]
  const line = text(input, 'personal_line')
  if (line) checkPersonalLine(line)
  if (old) {
    // As with a first preparation: whoever prepares a job that was left out wants it asked after all.
    const taken_up = job.skip_reason !== null && !provenAt(old)
    if (taken_up) await write(ctx, ctx.db.prepare('UPDATE doorplate_jobs SET skip_reason=NULL, skipped_at=NULL WHERE id=?').bind(job.id))
    return { ...brief(old, job), already: true, note: step === 2 ? 'This job already has its one follow-up. There is no third request.' :
      `This job already has its one request. It was not prepared again.${taken_up ? ` The job was marked as not to be asked (${job.skip_reason}). That mark is gone.` : ''}` }
  }
  await refusePerson(ctx, job)
  if (step === 2) {
    const sent = provenAt(first)
    if (!sent) throw new Invalid('The first request has no proof that it went out, so there is nothing to follow up.', 'evidence_missing', 'Record what happened to the first request with doorplate.request.record.')
    if (daysBetween(sent, ctx.now) < followUpAfter) throw new Invalid(`The first request went out at ${sent}. A follow-up may be prepared from ${daysAfter(sent, followUpAfter)}.`, 'too_early', 'Wait. A review may arrive in the meantime.')
  }
  const listing = step === 2 && input.site === undefined && input.listing_id === undefined ? await requireListing(ctx, first!.listing_id) : await chooseListing(ctx, input)
  const note = await siteNote(ctx, listing.site, listing.site_name)
  refuseSite(note, await companyZone(ctx.db))
  const requestId = id('request')
  const made = await write(ctx, ctx.db.prepare(`INSERT INTO doorplate_requests (id, job_id, step, listing_id, review_url, personal_line, stop_token, prepared_by, prepared_at)
    SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM doorplate_optouts WHERE mark IN (?,?,?)) ON CONFLICT DO NOTHING`)
    .bind(requestId, job.id, step, listing.id, listing.review_url ?? first!.review_url, line, crypto.randomUUID().replaceAll('-', ''), ctx.actor, ctx.now, job.email_mark, job.phone_mark, `job:${job.id}`),
    [ctx.db.prepare('UPDATE doorplate_jobs SET skip_reason=NULL, skipped_at=NULL WHERE id=? AND EXISTS (SELECT 1 FROM doorplate_requests WHERE id=?)').bind(job.id, requestId)])
  if (!made) throw new Invalid('This job was asked, or this person opted out, at the same moment.', 'conflict')
  const review_url_advice = linkAdvice(listing)
  return { ...brief((await requestsOf(ctx, job.id))[step - 1]!, job), site: listing.site, ...(review_url_advice ? { review_url_advice } : {}),
    ...(step === 2 && !await companyZone(ctx.db) ? { date_advice: unnamedDay } : {}),
    ...(note.basis === 'starter' ? { site_rule_advice: note.advice } : {}),
    ...await askedBefore(ctx, job),
    next: 'Nothing has been sent. Read the text and the address with doorplate.request.read, send it unchanged with whatever sends the company\'s mail or hand it to the owner, then record what happened with doorplate.request.record.' }
}

/** Jobs the job tool sent that had finished before it was connected. It may have asked these customers itself. */
export const beforeConnection = async (ctx: Pick<Context, 'db'>) => new Set((await ctx.db.prepare(`SELECT DISTINCT job_id FROM doorplate_job_events
  WHERE type='job.finished' AND job_id IS NOT NULL AND early=1`).all<{ job_id: string }>()).results.map(row => row.job_id))

/** What suggests that this customer was asked already. Whoever sends has to see it, also when the request was prepared by itself. */
async function askedBefore(ctx: Context, job: Job) {
  const { results } = await ctx.db.prepare(`SELECT j.ref, r.outcome_at AS asked_at FROM doorplate_requests r JOIN doorplate_jobs j ON j.id=r.job_id
    WHERE j.id<>? AND (j.email_mark=? OR j.phone_mark=?) AND r.outcome IN ('sent','handed_over') ORDER BY r.outcome_at DESC LIMIT 5`).bind(job.id, job.email_mark, job.phone_mark).all()
  const early = (await beforeConnection(ctx)).has(job.id), advice = [
    results.length ? 'This customer was asked about other jobs. If another request would not be welcome, call doorplate.job.skip with reason asked_for_another_job.' : '',
    early ? 'This job finished before the job tool was connected. Ask the owner whether the job tool sent review messages then. If it did, this customer was asked already: do not send this, and call doorplate.job.skip with reason asked_for_another_job.' : '',
  ].filter(Boolean).join(' ')
  return { ...(results.length ? { asked_for_other_jobs: results } : {}), ...(early ? { finished_before_connection: true } : {}), ...(advice ? { advice } : {}) }
}

const unnamedDay = `The follow-up names no date for the first request. ${noZone} Then read the request again.`

/** Without contact details, because the door keeps the results of writes for a while. */
const brief = (request: Request, job: Job) => ({ request_id: request.id, job_id: job.id, ref: job.ref, step: request.step, outcome: request.outcome, outcome_at: request.outcome_at })

async function refusal(ctx: Context, job: Job): Promise<Invalid | null> {
  const stopped = await optedOut(ctx, job)
  if (stopped) return new Invalid(stopped.reason === 'erased' ? 'This person was erased and must never be asked.' : `This person opted out on ${dayText(await companyZone(ctx.db), noteOf(stopped).at)}.${whereSaid(stopped) ? ` Where they said it: ${whereSaid(stopped)}.` : ''} That is final.`, 'opted_out')
  if (job.erased_at) return new Invalid('The contact details of this job are gone, because they were erased or reached the end of their time.', 'missing')
  const review = await ctx.db.prepare('SELECT id FROM doorplate_reviews WHERE job_id=? LIMIT 1').bind(job.id).first<string>('id')
  if (review) return new Invalid(`This customer already wrote a review for this job (${review}).`, 'already_done')
  return null
}
async function refusePerson(ctx: Context, job: Job) {
  const refused = await refusal(ctx, job)
  if (refused) throw refused
}

/** The same words for everyone. Only the names, the link and one optional line about the work differ. */
export function wording(input: { company: string; site: string; name: string | null; line: string | null; url: string; stop: string; step: 1 | 2; asked_on: string | null }) {
  const { company, site, name, line, url, stop, step, asked_on } = input
  const ask = `Would you write a review of us on ${site}? Please say what you honestly think, good or bad. It helps other people choose.`
  const body = step === 1
    ? [`Thank you for choosing ${company}.${line ? ' ' + line : ''}`, ask, url, 'We offer nothing in return for a review, and we will remind you once at most.']
    : [`${asked_on ? `On ${asked_on}` : 'Earlier'} we asked whether you would review us.${line ? ' ' + line : ''} If you already did, thank you, and please ignore this note.`, ask, url, 'We offer nothing in return for a review. This is the last time we will ask about this job.']
  return {
    subject: step === 1 ? `Your review of ${company}` : `A last reminder: your review of ${company}`,
    text: [`Hello${name ? ' ' + name : ''},`, ...body, company, `No more messages like this: ${stop}`].join('\n\n'),
    short_text: `${company}: ${step === 1 ? 'thank you for choosing us' : 'a last reminder'}. Would you write an honest review, good or bad, on ${site}? ${url} No more messages: ${stop}`,
  }
}

const linkOf = (request: Request, listing: Listing) => provenAt(request) ? request.review_url : listing.review_url ?? request.review_url

export async function readRequest(ctx: Context, input: Input) {
  const request = await ctx.db.prepare('SELECT * FROM doorplate_requests WHERE id=?').bind(input.request_id).first<Request>()
  if (!request) throw new Invalid('No request has this request_id.', 'missing', 'Call doorplate.request.list for the requests on record.')
  const job = await requireJob(ctx, { job_id: request.job_id }), listing = await requireListing(ctx, request.listing_id, false)
  const first = request.step === 2 ? (await requestsOf(ctx, job.id))[0] : undefined
  const company = companyName(await currentFacts(ctx)), zone = await companyZone(ctx.db), sentFirst = provenAt(first)
  let stopped = await refusal(ctx, job)
  let reason = stopped?.message ?? (provenAt(request) ? `It was already ${request.outcome === 'sent' ? 'sent' : 'handed over'} at ${request.outcome_at}. Do not send it again.` : null)
  if (!reason && job.skip_reason) reason = `${job.ref} is on record as a job not to ask about (${job.skip_reason}). If that was wrong, prepare the request again with doorplate.request.prepare.`
  if (!reason && !company) reason = 'The company name is not on record, so the text has no sender. Save the name with doorplate.fact.save.'
  if (!reason) try { refuseSite(await siteNote(ctx, listing.site, listing.site_name), zone) } catch (error) { reason = (error as Error).message }
  if (!reason && job.email) {
    // Somebody may have told another tool of the company in the meantime. A relay that cannot say so, for whatever reason, holds the letter.
    const problem = await askRelay(ctx, job.email)
    // Read the job again: what the relay said can give it the mark of its address in the one spelling.
    stopped = problem ? new Invalid(problem, 'conflict') : await refusal(ctx, await requireJob(ctx, { job_id: job.id }))
    reason = stopped?.message ?? null
  }
  const stop = `${ctx.origin}/stop/${request.stop_token}`
  // Until it went out, the request carries the address now on record.
  const url = linkOf(request, listing), review_url_advice = linkAdvice(listing, url)
  return { ...brief(request, job), site: listing.site, site_name: listing.site_name, may_send: !reason, ...(reason ? { reason } : {}), ...(review_url_advice ? { review_url_advice } : {}),
    ...(!reason && onlyThisComputer(ctx.origin) ? { stop_link_advice: 'This private copy opens only on its own computer, so the customer cannot use the link that stops the messages. Send to real customers only from an installation they can reach.' } : {}),
    to: stopped ? null : { name: job.name, email: job.email, phone: job.phone },
    ...(company && !stopped ? wording({ company, site: nameForCustomers(listing.site, listing.site_name), name: job.name, line: request.personal_line, url, stop, step: request.step,
      asked_on: zone && sentFirst ? spokenDay(zone, sentFirst) : null }) : {}),
    ...(request.step === 2 && !zone && !stopped ? { date_advice: unnamedDay } : {}), ...(reason || request.step === 2 ? {} : await askedBefore(ctx, job)),
    prepared_at: request.prepared_at, prepared_by: request.prepared_by, outcome_by: request.outcome_by, evidence: request.evidence, sent_after_optout: request.after_optout === 1,
    send_as: reason ? 'Do not send it. The reason is in reason.' : job.email || job.phone ? 'Send subject and text by email, or short_text as a text message. Send them unchanged, once.' : 'There is no email or phone on record. Hand the text to the owner to give to the customer.' }
}

export async function recordRequest(ctx: Context, input: Input) {
  const request = await ctx.db.prepare('SELECT * FROM doorplate_requests WHERE id=?').bind(input.request_id).first<Request>()
  if (!request) throw new Invalid('No request has this request_id.', 'missing')
  const job = await requireJob(ctx, { job_id: request.job_id })
  const at = instant(ctx, input, 'at'), outcome = input.outcome as Request['outcome']
  if (request.outcome === outcome && (outcome !== 'not_sent')) return { ...brief(request, job), already: true }
  if (request.outcome === 'sent') throw new Invalid(`This request is already on record as sent at ${request.outcome_at}.`, 'already_done', 'A message that left cannot become unsent. If it bounced, correct the contact for another job. This job has had its request.')
  if (Date.parse(at) < Date.parse(request.prepared_at) - 300_000) throw new Invalid(`This request was prepared at ${request.prepared_at}, after the time given in at.`)
  const stopped = await optedOut(ctx, job)
  const late = outcome !== 'not_sent' && stopped && stopped.said_at < at ? 1 : 0
  const changed = await write(ctx, ctx.db.prepare('UPDATE doorplate_requests SET outcome=?, outcome_at=?, outcome_by=?, evidence=?, after_optout=?, review_url=? WHERE id=? AND outcome=?')
    .bind(outcome, at, text(input, 'by'), text(input, 'evidence'), late, linkOf(request, await requireListing(ctx, request.listing_id, false)), request.id, request.outcome))
  if (!changed) throw new Invalid('This request changed at the same moment.', 'conflict')
  return { ...brief({ ...request, outcome, outcome_at: at }, job),
    ...(outcome === 'not_sent' ? { next: 'The job still counts as one to ask about. If this customer should not be asked, say why with doorplate.job.skip.' } : {}),
    ...(late ? { warning: 'This went out after the person had opted out. Tell the owner and find out why.' } : {}),
    ...(outcome !== 'not_sent' && request.step === 1 ? { follow_up_from: daysAfter(at, followUpAfter) } : {}) }
}

export type JobState = 'not_asked' | 'to_send' | 'waiting' | 'follow_up_due' | 'finished' | 'reviewed' | 'skipped' | 'opted_out' | 'erased'
export interface JobLine {
  job_id: string; ref: string; kind: Job['kind']; finished_on: string; state: JobState; skip_reason: string | null
  /** Not asked yet, because the job tool may have asked this customer itself. */
  finished_before_connection?: true
  /** The person said stop: when, whether to every letter of the company or only to review requests, and where in words. */
  stopped?: { at: string; letters: 'all' | 'about_reviews'; where: string | null }
  requests: Array<{ request_id: string; step: 1 | 2; site: string; outcome: Request['outcome']; outcome_at: string | null; sent_after_optout: boolean }>
}

export async function jobLines(ctx: Pick<Context, 'db' | 'now'>): Promise<JobLine[]> {
  const [early, jobs, requests, stops, reviewed] = await Promise.all([
    beforeConnection(ctx),
    ctx.db.prepare('SELECT * FROM doorplate_jobs ORDER BY finished_on DESC, recorded_at DESC LIMIT 5000').all<Job>(),
    ctx.db.prepare('SELECT r.*, l.site FROM doorplate_requests r JOIN doorplate_listings l ON l.id=r.listing_id ORDER BY r.step').all<Request & { site: string }>(),
    ctx.db.prepare('SELECT mark, reason, evidence, said_at FROM doorplate_optouts').all<Optout & { mark: string }>(),
    ctx.db.prepare('SELECT DISTINCT job_id FROM doorplate_reviews WHERE job_id IS NOT NULL').all<{ job_id: string }>(),
  ])
  const stopped = new Map(stops.results.map(row => [row.mark, row])), done = new Set(reviewed.results.map(row => row.job_id))
  const byJob = new Map<string, Array<Request & { site: string }>>()
  for (const row of requests.results) byJob.set(row.job_id, [...byJob.get(row.job_id) ?? [], row])
  return jobs.results.map(job => {
    const own = byJob.get(job.id) ?? [], [first, second] = own, sent = provenAt(first)
    const theirs = [job.email_mark, job.phone_mark, `job:${job.id}`].flatMap(value => value && stopped.get(value) || []), stop = theirs[0]?.reason
    // Who wants no letters at all is not shown as someone who only wants none about reviews. What an erased person said, if anything, is not known any more.
    const words = theirs.filter(row => row.reason === 'opted_out' && ![erased, erasedEarlier].includes(noteOf(row).text))
    const said = stop === 'opted_out' ? words.find(row => noteOf(row).said_to !== null) ?? words[0] : undefined, note = said && noteOf(said)
    const state: JobState = done.has(job.id) ? 'reviewed' : stop === 'erased' ? 'erased' : stop ? 'opted_out' :
      second ? second.outcome === 'prepared' ? 'to_send' : 'finished' :
      first && !sent ? job.skip_reason ? 'skipped' : 'to_send' :
      sent ? job.erased_at ? 'finished' : daysBetween(sent, ctx.now) >= followUpAfter ? daysBetween(sent, ctx.now) > followUpUntil ? 'finished' : 'follow_up_due' : 'waiting' :
      job.skip_reason ? 'skipped' : job.erased_at ? 'erased' : 'not_asked'
    return { job_id: job.id, ref: job.ref, kind: job.kind, finished_on: job.finished_on, state, skip_reason: job.skip_reason, ...(state === 'not_asked' && early.has(job.id) ? { finished_before_connection: true } : {}),
      ...(note ? { stopped: { at: note.at, letters: note.said_to === null ? 'about_reviews' as const : 'all' as const, where: whereSaid(said) } } : {}),
      requests: own.map(row => ({ request_id: row.id, step: row.step, site: row.site, outcome: row.outcome, outcome_at: row.outcome_at, sent_after_optout: row.after_optout === 1 })) }
  })
}

export async function listRequests(ctx: Context, input: Input) {
  const lines = await jobLines(ctx)
  const totals: Partial<Record<JobState, number>> = {}
  for (const line of lines) totals[line.state] = (totals[line.state] ?? 0) + 1
  return { totals, jobs: lines.filter(line => input.state === undefined || line.state === input.state).slice(0, Number(input.limit ?? 100))
    // Where they said it can be somebody else's words, so doorplate.request.read alone gives it.
    .map(({ stopped, ...line }) => ({ ...line, ...(stopped ? { stopped: { at: stopped.at, letters: stopped.letters } } : {}) })),
    about: 'not_asked: no request yet. With finished_before_connection, ask the owner first whether the job tool asked this customer itself: if it did, call doorplate.job.skip with reason asked_for_another_job, otherwise doorplate.request.prepare. to_send: prepared without proof that it went out. waiting: sent, too early for a follow-up. follow_up_due: one follow-up may be prepared. finished: nothing more to do for this job. stopped: the person said stop, letters:"about_reviews" to review requests alone, letters:"all" to every letter of the company.' }
}
