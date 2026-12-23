// What the connected job tool reports: a finished job, and later changes about its customer.
// Every finished job is recorded and gets its one request, in the same words for everyone.
// An open problem is therefore accepted and changes nothing: who may be unhappy is asked like anyone else.
import { signedByJobTool } from './job-tool.ts'
import { type Context, Invalid, instant, sha256 } from './model.ts'
import { recordOptout, salt } from './people.ts'
import { type Job, prepareRequest, recordJob, sameCustomerAndDay, skipJob } from './requests.ts'

const largest = 262_144
const answer = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
const said = 'The job tool reported that this customer wants no messages.'

interface Event { eventId: string; type: 'job.finished' | 'customer.changed'; email?: unknown; at: string; data: Record<string, unknown> }
const line = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : ''
const id = (value: unknown) => typeof value === 'string' && /^[^\u0000-\u001f\u007f]{1,120}$/.test(value) && value.trim() === value ? value : null

function read(ctx: Context, body: string): Event {
  let given: Record<string, unknown>
  try { given = JSON.parse(body) as Record<string, unknown> } catch { throw new Invalid('Send one JSON object.') }
  if (!given || typeof given !== 'object' || Array.isArray(given)) throw new Invalid('Send one JSON object.')
  if (typeof given.eventId !== 'string' || !/^[^\u0000-\u001f\u007f]{1,200}$/.test(given.eventId)) throw new Invalid('eventId must be a stable id of 1 to 200 characters.')
  if (given.type !== 'job.finished' && given.type !== 'customer.changed') throw new Invalid('type must be job.finished or customer.changed at this address.')
  const data = given.data as Record<string, unknown>
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Invalid('data must be an object.')
  if (!id(data.customer)) throw new Invalid('data.customer must be the sender\'s own id of the customer.')
  if (given.type === 'job.finished' && !id(data.job)) throw new Invalid('data.job must be the sender\'s own id of the job.')
  if (data.doNotContact !== undefined && typeof data.doNotContact !== 'boolean') throw new Invalid('data.doNotContact must be true or false.')
  return { eventId: given.eventId, type: given.type, email: given.email, at: instant(ctx, given, 'occurredAt'), data }
}

const jobOf = (ctx: Context, ref: unknown) => ctx.db.prepare(`SELECT j.*, EXISTS (SELECT 1 FROM doorplate_requests r WHERE r.job_id=j.id AND r.outcome IN ('sent','handed_over')) AS asked
  FROM doorplate_jobs j WHERE j.ref=?`).bind(ref).first<Job & { asked: number }>()
const optout = (ctx: Context, job_id: string, at: string) => recordOptout(ctx, { job_id, said_at: at, evidence: said })

async function record(ctx: Context, event: Event) {
  const phone = line(event.data.phone, 60), email = line(event.email, 320)
  const { job_id } = await recordJob(ctx, { ref: event.data.job, finished_on: event.at, what: line(event.data.service, 500), name: line(event.data.name, 120), another_job: true,
    ...(/^[^\s@]+@[^\s@]+$/.test(email) ? { email } : {}), ...(phone.replace(/\D/g, '').length >= 7 ? { phone } : {}) })
  return job_id
}

async function finished(ctx: Context, event: Event) {
  const before = await jobOf(ctx, event.data.job)
  // Its one request went out, or its customer was erased: a job finished a second time changes nothing.
  if (before && (before.asked || before.erased_at)) {
    if (event.data.doNotContact === true) await optout(ctx, before.id, event.at)
    return before.id
  }
  const job_id = await record(ctx, event)
  // A second job of one customer on one day is on record too. The other one is asked, so this one is not.
  const others = await sameCustomerAndDay(ctx, (await jobOf(ctx, event.data.job))!)
  if (event.data.doNotContact === true) await optout(ctx, job_id, event.at)
  else if (others.some(row => !row.skip_reason)) await skipJob(ctx, { job_id, reason: 'asked_for_another_job' })
  // Without a site that allows asking, or with several, the job stays in the list of jobs not asked yet.
  else await prepareRequest(ctx, { job_id }).catch(error => { if (!(error instanceof Invalid)) throw error })
  return job_id
}

async function changed(ctx: Context, event: Event) {
  const job = event.data.job === undefined ? null : await jobOf(ctx, event.data.job)
  if (event.data.undone === true && job && !job.asked && !job.erased_at) await skipJob(ctx, { job_id: job.id, reason: 'job_cancelled' })
  if (event.data.doNotContact === true) {
    const { results } = await ctx.db.prepare('SELECT DISTINCT job_id FROM doorplate_job_events WHERE customer=? AND job_id IS NOT NULL').bind(event.data.customer).all<{ job_id: string }>()
    await Promise.all(results.map(row => optout(ctx, row.job_id, event.at)))
  }
  return job?.id ?? null
}

/** Every step can run again, and the event is on record only once all of them are done. So a sender may repeat it at any time. */
async function take(ctx: Context, body: string) {
  const event = read(ctx, body), digest = await sha256(`${await salt(ctx)}:event:${body}`)
  const known = await ctx.db.prepare('SELECT digest FROM doorplate_job_events WHERE event_id=?').bind(event.eventId).first<string>('digest')
  if (known) return known === digest ? answer({ received: true, already: true }) : answer({ error: 'This eventId is on record with other content.' }, 409)
  const job_id = await (event.type === 'job.finished' ? finished : changed)(ctx, event)
  await ctx.db.prepare('INSERT INTO doorplate_job_events (event_id, digest, type, customer, job_id, occurred_at, received_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (event_id) DO NOTHING')
    .bind(event.eventId, digest, event.type, event.data.customer, job_id, event.at, ctx.now).run()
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
