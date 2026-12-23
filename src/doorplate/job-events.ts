// What the connected job tool reports: a finished job, and later changes about its customer.
// Every finished job is recorded and gets its one request, in the same words for everyone.
// An open problem is therefore accepted and changes nothing: who may be unhappy is asked like anyone else.
import { signedByJobTool } from './job-tool.ts'
import { type Context, type Input, Invalid,daysBetween, instant, sha256 } from './model.ts'
import { type Optout, marks, optedOut, salt, sayStop } from './people.ts'
import { type Job, followUpUntil, prepareRequest, recordJob, sameCustomerAndDay, skipJob } from './requests.ts'
import { erasedEarlier, jobToolSaid, noteOf } from './stops/note.ts'

const largest = 262_144
const answer = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
const saidNo = (at: string): Optout => ({ reason: 'opted_out', said_at: at, evidence: jobToolSaid })

interface Event {
  eventId: string
  type: 'job.finished' | 'customer.changed'
  at: string
  /** The sender's own ids as one-way digests, because a tool may use an address or a number as its id. */
  customer: string
  job: string | null
  /** The sender's id of the job itself. The job is recorded under it. */
  ref: string | null
  contact: { email?: string; phone?: string }
  name: string
  what: string
  no_contact: boolean
  undone: boolean
}
const line = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : ''
const id = (value: unknown) => typeof value === 'string' && /^[^\u0000-\u001f\u007f]{1,120}$/.test(value) && value.trim() === value ? value : null

async function read(ctx: Context, body: string, digest: (kind: string, value: string) => Promise<string>): Promise<Event> {
  let given: Record<string, unknown>
  try { given = JSON.parse(body) as Record<string, unknown> } catch { throw new Invalid('Send one JSON object.') }
  if (!given || typeof given !== 'object' || Array.isArray(given)) throw new Invalid('Send one JSON object.')
  if (typeof given.eventId !== 'string' || !/^[^\u0000-\u001f\u007f]{1,200}$/.test(given.eventId)) throw new Invalid('eventId must be a stable id of 1 to 200 characters.')
  if (given.type !== 'job.finished' && given.type !== 'customer.changed') throw new Invalid('type must be job.finished or customer.changed at this address.')
  const data = given.data as Record<string, unknown>
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Invalid('data must be an object.')
  const customer = id(data.customer), ref = id(data.job)
  if (!customer) throw new Invalid('data.customer must be the sender\'s own id of the customer.')
  // Whether to leave someone alone is never read from a value that could mean either.
  for (const key of ['doNotContact', 'undone']) if (data[key] !== undefined && typeof data[key] !== 'boolean') throw new Invalid(`data.${key} must be true or false.`)
  if (!ref && (given.type === 'job.finished' || data.undone === true)) throw new Invalid('data.job must be the sender\'s own id of the job.')
  const email = line(given.email, 320), phone = line(data.phone, 60)
  return { eventId: await digest('event', given.eventId), type: given.type, at: instant(ctx, given, 'occurredAt'),
    customer: await digest('customer', customer), job: ref && await digest('job', ref), ref,
    contact: { ...(/^[^\s@]+@[^\s@]+$/.test(email) ? { email } : {}), ...(phone.replace(/\D/g, '').length >= 7 ? { phone } : {}) },
    name: line(data.name, 120), what: line(data.service, 500), no_contact: data.doNotContact === true, undone: data.undone === true }
}

const jobOf = (ctx: Context, ref: string) => ctx.db.prepare(`SELECT j.*, j.rowid AS place, EXISTS (SELECT 1 FROM doorplate_requests r WHERE r.job_id=j.id AND r.outcome IN ('sent','handed_over')) AS asked
  FROM doorplate_jobs j WHERE j.ref=?`).bind(ref).first<Job & { place: number; asked: number }>()

/** The no of this customer: under the contact given now, on another job of theirs, reported before any job, or in this event. */
async function theirNo(ctx: Context, event: Event): Promise<Optout | null> {
  const { results } = await ctx.db.prepare(`SELECT o.reason, o.said_at, o.evidence FROM doorplate_job_events e JOIN doorplate_jobs j ON j.id=e.job_id JOIN doorplate_optouts o ON o.mark IN (j.email_mark, j.phone_mark, 'job:'||j.id) WHERE e.customer=?
    UNION ALL SELECT 'opted_out', occurred_at, ? FROM doorplate_job_events WHERE customer=? AND no_contact=1`).bind(event.customer, jobToolSaid, event.customer).all<Optout>()
  const known = await optedOut(ctx, { id: '', ...await marks(ctx, event.contact) }), all = [...results, ...(known ? [known] : []), ...(event.no_contact ? [saidNo(event.at)] : [])]
  // Who wants no letters at all is not kept as someone who only wants none about reviews.
  return all.find(row => row.reason === 'erased') ?? all.find(row => noteOf(row).said_to !== null) ?? all[0] ?? null
}

const isEarly = async (ctx: Context, at: string) => await ctx.db.prepare('SELECT 1 AS early FROM doorplate_job_tool WHERE connected_at>?').bind(at).first() !== null

/** Prepare the one request, unless another job of this customer on this day has it or a person decided against it. */
async function ask(ctx: Context, ref: string) {
  const job = (await jobOf(ctx, ref))!, others = await sameCustomerAndDay(ctx, job)
  // What the job tool itself left out it may take up again: a job that was undone, or one that stood back for a job that was.
  const again = job.skip_reason === 'job_cancelled' || job.skip_reason === 'asked_for_another_job' && others.some(row => row.skip_reason === 'job_cancelled')
  if (job.skip_reason && !again) return
  // Two jobs can arrive at the same moment. The one recorded first is asked, so exactly one is.
  if (others.some(row => !row.skip_reason && (row.has_request || row.place < job.place))) await skipJob(ctx, { job_id: job.id, reason: 'asked_for_another_job' })
  // A tool that is new here may send its whole past.
  else if (daysBetween(job.finished_on, ctx.now) > followUpUntil) await skipJob(ctx, { job_id: job.id, reason: 'too_long_ago' })
  // Before it was connected, the tool may have asked its customers itself. Nobody here knows, so somebody has to decide.
  else if (await isEarly(ctx, job.finished_on)) return
  // Without a site that allows asking, or with several, the job stays in the list of jobs not asked yet.
  else await prepareRequest(ctx, { job_id: job.id }).catch(error => { if (!(error instanceof Invalid)) throw error })
}

async function finished(ctx: Context, event: Event) {
  const ref = event.ref!, before = await jobOf(ctx, ref), stop = await theirNo(ctx, event), erased = stop?.reason === 'erased'
  const refuse = (who: Input) => sayStop(ctx, who, erased ? { text: erasedEarlier, said_to: null, at: stop.said_at } : noteOf(stop!))
  // Its one request went out, or its customer was erased: a job finished a second time changes nothing.
  if (before && (before.asked || before.erased_at)) {
    if (stop) await refuse({ job_id: before.id })
    return before.id
  }
  // Someone who was erased does not come back with name and contact. The job itself is on record.
  if (erased && Object.keys(event.contact).length) await refuse(event.contact)
  const { job_id } = await recordJob(ctx, { ref, finished_on: event.at, another_job: true, ...(erased ? {} : { what: event.what, name: event.name, ...event.contact }) })
  // Events can arrive out of order: that the job was undone may be reported before the job.
  const undone = await ctx.db.prepare('SELECT 1 AS found FROM doorplate_job_events WHERE job=? AND undone=1 AND job_id IS NULL AND occurred_at>=? LIMIT 1').bind(event.job, event.at).first()
  if (undone) await skipJob(ctx, { job_id, reason: 'job_cancelled' })
  if (stop) await refuse({ job_id })
  else if (!undone) await ask(ctx, ref)
  return job_id
}

async function changed(ctx: Context, event: Event) {
  const job = event.ref ? await jobOf(ctx, event.ref) : null
  if (event.undone && job && !job.asked && !job.erased_at) {
    const others = await sameCustomerAndDay(ctx, job)
    if (!job.skip_reason || job.skip_reason === 'asked_for_another_job' && others.length) await skipJob(ctx, { job_id: job.id, reason: 'job_cancelled' })
    // Another job of that day stood back for this one. Now it is asked.
    for (const row of others) if (row.skip_reason === 'asked_for_another_job') await ask(ctx, row.ref)
  }
  if (event.no_contact) {
    const { results } = await ctx.db.prepare('SELECT job_id FROM doorplate_job_events WHERE customer=? AND job_id IS NOT NULL').bind(event.customer).all<{ job_id: string }>()
    const ids = new Set([...results.map(row => row.job_id), ...(job ? [job.id] : [])])
    for (const who of [...[...ids].map(job_id => ({ job_id })), ...(Object.keys(event.contact).length ? [event.contact] : [])]) await sayStop(ctx, who, noteOf(saidNo(event.at)))
  }
  return job?.id ?? null
}

/** Every step can run again, and the event is on record only once all of them are done. So a sender may repeat it at any time. */
async function take(ctx: Context, body: string) {
  const key = await salt(ctx), event = await read(ctx, body, (kind, value) => sha256(`${key}:${kind}:${value}`)), digest = await sha256(`${key}:body:${body}`)
  const known = await ctx.db.prepare('SELECT digest FROM doorplate_job_events WHERE event_id=?').bind(event.eventId).first<string>('digest')
  if (known) return known === digest ? answer({ received: true, already: true }) : answer({ error: 'This eventId is on record with other content.' }, 409)
  const job_id = await (event.type === 'job.finished' ? finished : changed)(ctx, event)
  await ctx.db.prepare('INSERT INTO doorplate_job_events (event_id, digest, type, customer, job, job_id, no_contact, undone, early, occurred_at, received_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (event_id) DO NOTHING')
    .bind(event.eventId, digest, event.type, event.customer, event.job, job_id, Number(event.no_contact), Number(event.undone), Number(await isEarly(ctx, event.at)), event.at, ctx.now).run()
  return answer({ received: true })
}

export async function jobEvents(ctx: Context, root: string, request: Request) {
  if (request.method !== 'POST') return answer({ error: 'Send events here with POST.' }, 405)
  if (Number(request.headers.get('Content-Length')) > largest) return answer({ error: 'This event is too large.' }, 413)
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.length > largest) return answer({ error: 'This event is too large.' }, 413)
  if (!await signedByJobTool(ctx.db, root, request, bytes)) return answer({ error: 'No connected tool signed this. The owner connects one under Requests.' }, 401)
  try { return await take(ctx, new TextDecoder().decode(bytes)) } catch (error) {
    if (!(error instanceof Invalid)) throw error
    // Somebody changed the same record at the same moment. The sender tries again.
    return answer({ error: error.message }, error.reason === 'conflict' ? 503 : error.status)
  }
}
