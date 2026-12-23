import branding from '../branding.json' with { type: 'json' }
import { type Context, type Input, daysAfter } from './model.ts'
import { setupHints } from './first-run.ts'
import { companyName, currentFacts, fields, type Field, type Hours, weekdays } from './facts.ts'
import { compare, day } from './compare.ts'
import { period } from './period.ts'
import { jobTool } from './job-tool.ts'
import { listings } from './listings.ts'
import { latestEnquiries } from './numbers.ts'
import { jobLines } from './requests.ts'
import { reviewLines } from './reviews.ts'
import { siteName } from './sites.ts'
import { companyZone, dayOf, noZone } from './zone.ts'

export interface Step {
  do: string; why: string; tool: string; app: string; count?: number
  /** What the owner reads on the page, where the words for an agent speak of the owner. */
  you?: { do?: string; why?: string }
}

/** Everything the overview page and doorplate.workspace.read need, read once. */
export async function overview(ctx: Context) {
  const [facts, all, compared, jobs, reviews, enquiries, zone, tool] = await Promise.all([
    currentFacts(ctx), listings(ctx), compare(ctx), jobLines(ctx), reviewLines(ctx), latestEnquiries(ctx), companyZone(ctx.db), jobTool(ctx)])
  const missing = fields.filter(field => !facts[field]), unconfirmed = fields.filter(field => facts[field] && !facts[field]!.confirmed_by)
  const steps: Step[] = [], hints = setupHints(branding)
  const add = (test: unknown, step: Step) => { if (test) steps.push(step) }
  const jobsIn = (state: string) => jobs.filter(job => job.state === state), reviewsIn = (state: string) => reviews.filter(review => review.state === state)
  const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`
  const vital = missing.filter(field => (['name', 'phone', 'website', 'hours'] as Field[]).includes(field))

  const fresh = reviewsIn('new').filter(review => !review.at_first_look || review.version > 1), old = reviewsIn('new').length - fresh.length
  const spans = facts.hours?.published ? facts.hours.value as Hours : null, noHours = spans ? weekdays.filter(key => !spans[key]).map(key => day[key]) : []
  const lowest = Math.min(...fresh.flatMap(review => review.rating === null ? [] : [review.rating]))
  add(fresh.length, { do: `Read ${plural(fresh.length, 'new review')}${lowest <= 2 ? `, first the one with ${plural(lowest, 'star')},` : ''} and draft an answer, or close it if none is needed`, why: `Buyers read the newest reviews and how the company answers.${lowest <= 2 ? ' Tell the owner at once what went wrong for this customer.' : ''} A review that changed after its answer counts as new.`, tool: 'doorplate.review.read {"state":"new"}', app: '/app/reviews', count: fresh.length,
    you: { why: 'Buyers read the newest reviews and how the company answers. A review that changed after its answer counts as new.' } })
  add(reviewsIn('draft').length, { do: `A person has to approve ${plural(reviewsIn('draft').length, 'drafted reply', 'drafted replies')}`, why: 'No reply is posted without a person\'s approval.', tool: '', app: '/app/reviews', count: reviewsIn('draft').length })
  add(reviewsIn('approved').length, { do: `Post ${plural(reviewsIn('approved').length, 'approved reply', 'approved replies')} and record ${reviewsIn('approved').length === 1 ? 'it' : 'them'} live`, why: 'An approved reply is not on the site until someone posts it.', tool: 'doorplate.reply.record_live', app: '/app/reviews', count: reviewsIn('approved').length })
  const toConfirm = unconfirmed.map(field => field.replace('_', ' ')).join(', ')
  add(unconfirmed.length, { do: `Ask the owner to confirm: ${toConfirm}${noHours.length ? `. Also ask about the hours on ${noHours.join(', ')}` : ''}`, why: 'Nobody has confirmed this in the app, and corrections and requests are made from it. Only a signed-in person can.', tool: '', app: '/app/facts',
    you: { do: `Confirm what is right: ${toConfirm}${noHours.length ? `. Also add the hours on ${noHours.join(', ')}` : ''}`, why: 'You have not confirmed this yet, and corrections and requests are made from it.' } })
  const top = compared.differences.find(row => row.state !== 'submitted')
  const open = compared.differences.filter(row => row.state !== 'submitted').length
  add(top, { do: `Correct ${plural(open, 'difference')}, first the ${top?.field === 'listing' ? 'missing listing' : top?.field.replace('_', ' ')} on ${top?.site_name}`, why: top?.why ?? '', tool: 'doorplate.listing.compare {}', app: '/app/listings', count: open })
  add(vital.length, { do: `Record the ${vital.join(', ')} of the company`, why: 'A listing can only be checked against facts on record.', tool: 'doorplate.fact.save', app: '/app/facts' })
  add(hints.address && missing.includes('address'), { do: `Ask the owner whether the company publishes its address (${hints.address}), then record it or name it in not_published`, why: 'Set-up was given this address. It may be a private one, so it is not a fact yet.', tool: 'doorplate.fact.save', app: '/app/facts',
    you: { do: `Say whether the company publishes its address (${hints.address}): record it, or mark it as not published` } })
  const guess = hints.zone ? `. Set-up has ${hints.zone}, which may only be the zone of the computer it ran on` : ''
  add(!zone, { do: `Ask the owner where the company works and record its time zone${guess}`, why: 'Without it a follow-up names no date, and the other dates are UTC days.', tool: 'doorplate.fact.save', app: '/app/facts',
    you: { do: `Record the time zone where the company works${guess}` } })
  add(!all.length,{ do: 'Find the company on the sites its buyers use and save each listing', why: 'No listing is on record, so nothing can be compared.', tool: 'doorplate.listing.save', app: '/app/listings' })
  add(compared.unread.length, { do: `Read ${plural(compared.unread.length, 'listing')} and record what each says`, why: 'Never read, or read too long ago to rely on.', tool: 'doorplate.listing.record_reading', app: '/app/listings', count: compared.unread.length })
  const waiting = compared.differences.filter(row => row.state === 'submitted').length
  add(waiting, { do: `Read the pages with ${plural(waiting, 'submitted correction')} again`, why: 'Only a later reading shows that a correction is live.', tool: 'doorplate.listing.record_reading', app: '/app/listings', count: waiting })
  add(jobsIn('to_send').length, { do: `Send or hand over ${plural(jobsIn('to_send').length, 'prepared request')} and record what happened`, why: 'Prepared is not sent. Read the company\'s mailbox first and record every no.', tool: 'doorplate.request.list {"state":"to_send"}', app: '/app/requests', count: jobsIn('to_send').length })
  const early = jobsIn('not_asked').filter(job => job.finished_before_connection).length, unasked = jobsIn('not_asked').length - early
  add(unasked, { do: `Ask about ${plural(unasked, 'job')} not asked yet`, why: 'Every customer is asked, whatever they may think.', tool: 'doorplate.request.list {"state":"not_asked"}', app: '/app/requests', count: unasked })
  add(early, { do: `Ask the owner whether the job tool asked the ${early === 1 ? 'customer' : 'customers'} of ${plural(early, 'job')} itself, then prepare the request or leave the job out`, why: 'These jobs finished before the job tool was connected. Doorplate cannot see what the tool sent then, and nobody should be asked twice.', tool: 'doorplate.request.list {"state":"not_asked"}', app: '/app/requests', count: early,
    you: { do: `Check whether the job tool asked the ${early === 1 ? 'customer' : 'customers'} of ${plural(early, 'job')} itself, then prepare the request or leave the job out` } })
  add(jobsIn('follow_up_due').length, { do: `Prepare the one follow-up for ${plural(jobsIn('follow_up_due').length, 'job')}, if no review came`, why: 'Look for a review by this customer first. A follow-up is allowed, not required, so leave it if the owner wants none.', tool: 'doorplate.request.list {"state":"follow_up_due"}', app: '/app/requests', count: jobsIn('follow_up_due').length,
    you: { why: 'Look for a review by this customer first. A follow-up is allowed, not required, so leave it if you want none.' } })
  add(!jobs.length && !tool, { do: 'Ask the owner to connect the tool that holds the company\'s jobs, or record each finished job by hand', why: 'Connected, every finished job arrives by itself and its request is prepared.', tool: 'doorplate.connection.read {}', app: '/app/requests',
    you: { do: 'Connect the tool that holds the company\'s jobs, or record each finished job by hand' } })
  add(old, { do: `Look through ${plural(old, 'review')} that ${old === 1 ? 'was' : 'were'} there before Doorplate, and answer or close ${old === 1 ? 'it' : 'each'}`, why: 'They are not news. An answer still helps buyers who read them.', tool: 'doorplate.review.read {"state":"new"}', app: '/app/reviews', count: old })
  const last = new Date(Date.UTC(Number(ctx.now.slice(0, 4)), Number(ctx.now.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7)
  const uncounted = [...new Set(all.filter(row => row.state === 'found').map(row => row.site))].filter(site => (enquiries[site]?.month ?? '') < last)
  const count = `Record the enquiries of ${last} from ${uncounted.map(site => siteName(site, all.find(row => row.site === site)?.site_name)).join(', ')}`
  add(uncounted.length, { do: `${count}, if the owner knows them`, why: 'Without a number nobody can say what a listing brings in.', tool: 'doorplate.enquiry.record', app: '/app/numbers',
    you: { do: `${count}, if you know them` } })

  const { results: rated } = await ctx.db.prepare('SELECT listing_id, max(read_at) AS last FROM doorplate_readings WHERE rating IS NOT NULL OR review_count IS NOT NULL GROUP BY listing_id').all<{ listing_id: string; last: string }>()
  const unrated = all.filter(row => row.state === 'found' && rated.some(({ listing_id, last }) => listing_id === row.id && last.slice(0, 7) < ctx.now.slice(0, 7)))
  add(unrated.length, { do: `Read the rating and number of reviews of this month on ${unrated.map(row => row.site_name).join(', ')}`, why: 'A month without a reading stays unknown.', tool: 'doorplate.listing.record_reading', app: '/app/listings', count: unrated.length })

  return { facts, missing, unconfirmed, listings: all, compared, jobs, reviews, steps, zone, tool }
}

export async function readWorkspace(ctx: Context, input: Input) {
  const all = await overview(ctx), today = dayOf(all.zone, ctx.now)
  const count = <T extends { state: string }>(rows: T[]) => rows.reduce<Record<string, number>>((sum, row) => ({ ...sum, [row.state]: (sum[row.state] ?? 0) + 1 }), {})
  return {
    company: companyName(all.facts) ?? null, today, time_zone: all.zone,
    ...(all.zone ? {} : { time_zone_note: `today is the UTC day. ${noZone}` }),
    next: all.steps.map(({ do: action, why, tool, app }) => ({ do: action, why, ...(tool ? { tool } : { who: 'A signed-in person' }), app: ctx.origin + app })),
    facts: { on_record: fields.filter(field => all.facts[field]), unknown: all.missing, unconfirmed: all.unconfirmed },
    listings: all.listings.map(row => ({ listing_id: row.id, site: row.site, state: row.state, url: row.url, ownership: row.ownership,
      open_differences: all.compared.differences.filter(item => item.listing_id === row.id && item.state !== 'submitted').length })),
    jobs: count(all.jobs), reviews: count(all.reviews),
    ...(input.since === undefined ? { report: `For the owner's weekly message, read the public pages, record what they show, then call doorplate.workspace.read {"since":"${daysAfter(today, -7).slice(0, 10)}"}, or better give the time of the last message.` }
      : { came_since: await period(ctx, input.since, all.zone, all.listings, all.reviews) }),
    not_connected: [...(all.tool ? [] : ['Job tool']), 'Google Business Profile'],
  }
}
