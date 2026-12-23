// What came and what was done since a day, for the message an owner gets every week.
import { type Context, dayOrInstant } from './model.ts'
import type { Listing } from './listings.ts'
import type { ReviewLine } from './reviews.ts'
import { part, saidHere } from './stops/note.ts'
import { dayOf } from './zone.ts'

interface Totals { listing_id: string; read_at: string; rating: number | null; review_count: number | null }

/** A day starts at the company's midnight. An instant is compared as it is. */
const reaches = (zone: string | null, since: string) => (at: string | null) =>
  at !== null && (since.length === 10 || at.length === 10 ? dayOf(zone, at) >= dayOf(zone, since) : at >= since)

export async function period(ctx: Context, given: unknown, zone: string | null, listings: Listing[], reviews: ReviewLine[]) {
  const since = dayOrInstant(ctx, given, 'since'), inside = reaches(zone, since)
  const [readings, requests, jobs, stops] = await Promise.all([
    ctx.db.prepare('SELECT listing_id, read_at, rating, review_count FROM doorplate_readings WHERE rating IS NOT NULL OR review_count IS NOT NULL ORDER BY read_at, recorded_at').all<Totals>(),
    ctx.db.prepare("SELECT step, outcome_at FROM doorplate_requests WHERE outcome IN ('sent','handed_over')").all<{ step: number; outcome_at: string }>(),
    ctx.db.prepare("SELECT finished_on FROM doorplate_jobs WHERE kind='finished_job' AND skip_reason IS NOT 'job_cancelled'").all<{ finished_on: string }>(),
    // One no can leave a mark for the address, the number and the job. A stop said to another tool of the company is not counted here.
    ctx.db.prepare(`SELECT DISTINCT said_at, ${part('said_to')} AS said_to FROM doorplate_optouts o WHERE reason='opted_out'`).all<{ said_at: string; said_to: string | null }>(),
  ])
  const seen = reviews.filter(review => review.state !== 'erased' && inside(review.first_seen_at))
  // What stood on the page when somebody first looked did not come in this time, unless its own date says so.
  const came = seen.filter(review => review.posted_at ? inside(review.posted_at) : !review.at_first_look)
  return {
    since, until: ctx.now,
    reviews_came: came.map(({ review_id, site_name, reviewer, rating, text, posted_at, first_seen_at, state, job_ref }) => ({ review_id, site_name, reviewer, rating, text, posted_at, first_seen_at, state, job_ref })),
    older_reviews_recorded: seen.length - came.length,
    listings: listings.filter(row => row.state === 'found').map(listing => {
      const own = readings.results.filter(row => row.listing_id === listing.id), last = own.at(-1), now = last && inside(last.read_at) ? last : null
      const before = own.filter(row => !inside(row.read_at)).at(-1) ?? own.find(row => row !== last)
      const shown = (row?: Totals | null) => row ? { read_at: row.read_at, rating: row.rating, review_count: row.review_count } : null
      return { listing_id: listing.id, site_name: listing.site_name, before: shown(before), now: shown(now),
        ...(now ? {} : { unknown: 'Nobody recorded the rating and number of reviews of this page in this time, so whether something came is unknown. Read the page before you report.' }) }
    }),
    jobs_finished: jobs.results.filter(row => inside(row.finished_on)).length,
    requests_sent: requests.results.filter(row => row.step === 1 && inside(row.outcome_at)).length,
    follow_ups_sent: requests.results.filter(row => row.step === 2 && inside(row.outcome_at)).length,
    times_someone_said_no: new Set(stops.results.filter(row => inside(row.said_at) && (row.said_to === null || saidHere.includes(row.said_to))).map(row => row.said_at)).size,
    about: 'From the record alone, so read the pages and record what they show first. A review follows from a request only as far as job_ref shows. Match it with doorplate.review.match when name and time fit, and otherwise do not say that a request brought it.',
  }
}
