import { commands, type CommandName } from '../commands.ts'
import { compare } from '../compare.ts'
import { type Fact, currentFacts, fields, readFacts } from '../facts.ts'
import { waitingCalls } from '../held.ts'
import { jobTool } from '../job-tool.ts'
import { listings, readListings, requireListing } from '../listings.ts'
import { type Command, type Context, Invalid } from '../model.ts'
import { readNumbers } from '../numbers.ts'
import { overview } from '../overview.ts'
import type { erasePerson } from '../people.ts'
import { approveReply } from '../replies.ts'
import { jobLines, readRequest } from '../requests.ts'
import { reviewLines } from '../reviews.ts'
import { readRules, siteNote } from '../rules.ts'
import { companyZone } from '../zone.ts'
import { factsPage } from './facts.ts'
import { readForm } from './form.ts'
import { changeJobTool } from './job-tool.ts'
import { listingPage, listingsPage, readingPage } from './listings.ts'
import { numbersPage } from './numbers.ts'
import { overviewPage } from './overview.ts'
import { requestPage, requestsPage } from './requests.ts'
import { reviewsPage } from './reviews.ts'
import { type View, e, outcome, problem } from './shell.ts'

/** Commands a person can run from a page. */
const allowed = new Set<CommandName>(['fact.save', 'listing.save', 'listing.record_reading', 'correction.record', 'job.record', 'job.skip', 'request.prepare', 'request.record', 'optout.record', 'person.erase', 'review.record', 'review.import', 'review.close', 'reply.draft', 'reply.record_live', 'enquiry.record'])
const largest = 1_000_000

const html = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' } })

function erasedPage(brand: string, done: Awaited<ReturnType<typeof erasePerson>>) {
  const count = (number: number, one: string) => `${number} ${one}${number === 1 ? '' : 's'}`
  return outcome(brand, 'Erased', `<p role="status">${count(done.erased_jobs, 'job')}, ${count(done.erased_reviews, 'review')}, ${count(done.copies_cleaned, 'saved copy').replace('copys', 'copies')} and ${count(done.held_calls_closed, 'waiting call')} no longer name this person.</p>
<p class="soft">${e(done.kept)}</p><p class="soft">${e(done.outside)}</p>${done.their_stop ? `<p>They had told you to write no letters at all, and Doorplate cannot tell whether your other tools heard it. Unless that is done, record it in each of them.</p>` : ''}
${done.perhaps_theirs ? `<h2>Are these theirs too?</h2><p>These reviews carry a like name and are on no job, so they were left. Erase each one that is theirs.</p><ul>${done.perhaps_theirs.map((id, at) => `<li><a href="/app/reviews#${id}">Review ${at + 1}</a></li>`).join('')}</ul>` : ''}
<p><a href="/app/requests">Back to requests</a></p>`)
}

async function post(ctx: Context, request: Request, name: string, brand: string, owner: boolean, root: string) {
  if (request.headers.get('Origin') !== ctx.origin) throw new Invalid('This form came from another site.', 'forbidden')
  if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) throw new Invalid('Send this as a form.')
  if (Number(request.headers.get('Content-Length')) > largest) throw new Invalid('This is too large. Send it in parts.')
  const body = await request.text()
  if (body.length > largest) throw new Invalid('This is too large. Send it in parts.')
  const form = new URLSearchParams(body)
  let back = form.get('back') ?? '/app'
  try {
    if (name === 'tool.connect' || name === 'tool.disconnect') return html(await changeJobTool(ctx, name, brand, owner, root))
    if (name === 'reply.approve') await approveReply(ctx, { reply_id: form.get('reply_id') })
    else {
      if (!allowed.has(name as CommandName)) throw new Invalid('There is no such action.', 'missing')
      if (name === 'person.erase' && !owner) throw new Invalid('Only the owner can erase a person.', 'forbidden')
      const result = await (commands[name as CommandName] as Command)(ctx, readForm(name as CommandName, form, ctx.actor, ctx.now))
      if (name === 'person.erase') return html(erasedPage(brand, result as Awaited<ReturnType<typeof erasePerson>>))
      if (back === 'request') back = '/app/requests?id=' + (result as { request_id: string }).request_id
    }
  } catch (error) {
    if (!(error instanceof Invalid)) throw error
    return html(problem(brand, error.message, error.next && !/doorplate\.|idempotency/.test(error.next) ? error.next : undefined), error.status)
  }
  if (!/^\/app(\/[a-z]+)?([?#][\w=&#-]*)?$/.test(back)) back = '/app'
  const [path, anchor] = back.split('#')
  return new Response(null, { status: 303, headers: { Location: `${path}${path!.includes('?') ? '&' : '?'}saved=1${anchor ? '#' + anchor : ''}`, 'Cache-Control': 'no-store' } })
}

export async function app(ctx: Context, request: Request, brand: string, role: 'owner' | 'editor', root: string) {
  const url = new URL(request.url), owner = role === 'owner', path = url.pathname.replace(/\/$/, '')
  if (path.startsWith('/app/do/')) {
    if (request.method !== 'POST') throw new Invalid('Open this from its page.', 'missing')
    return post(ctx, request, path.slice(8), brand, owner, root)
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new Invalid('This page cannot be changed that way.')
  const reviews = await reviewLines(ctx)
  const view: View = { brand, owner, person: ctx.actor, url, now: ctx.now, newReviews: reviews.filter(row => row.state === 'new').length, zone: await companyZone(ctx.db) }
  switch (path) {
    case '/app': return html(overviewPage(view, await overview(ctx), owner ? await waitingCalls(ctx) : 0))
    case '/app/facts': {
      const history = (await Promise.all(fields.map(field => readFacts(ctx, { field })))).flatMap(row => row.history as Fact[])
      return html(factsPage(view, await currentFacts(ctx), history))
    }
    case '/app/listings': {
      const reading_id = url.searchParams.get('reading'), listing_id = url.searchParams.get('listing')
      if (reading_id) {
        const { reading } = await readListings(ctx, { reading_id }) as { reading: Record<string, unknown> }
        return html(readingPage(view, reading, await requireListing(ctx, reading.listing_id, false)))
      }
      if (listing_id) {
        const { listing, says, readings } = await readListings(ctx, { listing_id }) as Required<Pick<Awaited<ReturnType<typeof readListings>>, 'listing' | 'says' | 'readings'>>
        return html(listingPage(view, listing, says, readings, await compare(ctx, { listing_id }), await siteNote(ctx, listing.site, listing.site_name)))
      }
      const all = await readListings(ctx, {}) as Required<Pick<Awaited<ReturnType<typeof readListings>>, 'listings'>>
      return html(listingsPage(view, all.listings, await compare(ctx)))
    }
    case '/app/requests': {
      const request_id = url.searchParams.get('id')
      if (request_id) return html(requestPage(view, await readRequest(ctx, { request_id })))
      const { sites: notes } = await readRules(ctx, {}), all = await listings(ctx)
      const open = notes.filter(note => ['allowed', 'no_rule_found'].includes(note.asking) && all.some(row => row.site === note.site && row.review_url)).map(note => note.site)
      return html(requestsPage(view, await jobLines(ctx), notes, open, await jobTool(ctx)))
    }
    case '/app/reviews': return html(reviewsPage(view, reviews, await listings(ctx)))
    case '/app/numbers': return html(numbersPage(view, await readNumbers(ctx, {})))
  }
  throw new Invalid('There is no such page.', 'missing')
}
