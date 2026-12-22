import { type Context, type Input, Invalid, daysBetween, text } from './model.ts'
import { siteName, siteOf } from './sites.ts'
import { listings } from './listings.ts'
import { write } from './write.ts'

export interface Enquiries { month: string; number: number; source: string }
const current = 'SELECT site, month, number, source FROM doorplate_enquiries WHERE id IN (SELECT max(id) FROM doorplate_enquiries GROUP BY site, month)'

/** The newest month on record for each site. A site without one is unknown, never zero. */
export async function latestEnquiries(ctx: Pick<Context, 'db'>) {
  const { results } = await ctx.db.prepare(`${current} ORDER BY month`).all<Enquiries & { site: string }>()
  return Object.fromEntries(results.map(({ site, ...row }) => [site, row])) as Record<string, Enquiries | undefined>
}

export async function recordEnquiries(ctx: Context, input: Input) {
  const { site, name } = siteOf(input.site), month = String(input.month)
  if (month > ctx.now.slice(0, 7)) throw new Invalid('month is in the future.')
  await write(ctx, ctx.db.prepare(`INSERT INTO doorplate_enquiries (site, month, number, source, recorded_by, recorded_at) VALUES (?,?,?,?,?,?)`)
    .bind(site, month, input.number, text(input, 'source'), ctx.actor, ctx.now))
  return { site, site_name: name, month, number: input.number, source: text(input, 'source'),
    ...(month === ctx.now.slice(0, 7) ? { note: 'This month is not over. Record it again when it is, and the later number replaces this one.' } : {}) }
}

const monthsBack = (now: string, count: number) => Array.from({ length: count }, (_, back) =>
  new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 7)).reverse()
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2
}
const tenth = (value: number) => Math.round(value * 10) / 10

export interface MonthNumbers {
  month: string
  complete: boolean
  rating: number | null
  review_count: number | null
  read_at: string | null
  rating_change: number | null
  review_count_change: number | null
  reviews_recorded: number | null
  answered: number | null
  not_answered: number | null
  answer_days: number | null
  enquiries: number | null
  enquiries_source: string | null
  enquiries_change: number | null
  unknown: string[]
}

export async function readNumbers(ctx: Context, input: Input = {}) {
  const months = monthsBack(ctx.now, Number(input.months ?? 6))
  const wanted = input.site === undefined ? null : siteOf(input.site).site
  const [all, readings, reviews, enquiries, looked] = await Promise.all([
    listings(ctx),
    ctx.db.prepare(`SELECT l.site, r.listing_id, substr(r.read_at,1,7) AS month, r.rating, r.review_count, r.read_at FROM doorplate_readings r
      JOIN doorplate_listings l ON l.id=r.listing_id WHERE r.rating IS NOT NULL OR r.review_count IS NOT NULL ORDER BY r.read_at, r.recorded_at`)
      .all<{ site: string; listing_id: string; month: string; rating: number | null; review_count: number | null; read_at: string }>(),
    ctx.db.prepare(`SELECT l.site, substr(r.posted_at,1,7) AS month, r.posted_at, r.live_text, r.live_posted_at FROM doorplate_reviews r
      JOIN doorplate_listings l ON l.id=r.listing_id`).all<{ site: string; month: string | null; posted_at: string | null; live_text: string | null; live_posted_at: string | null }>(),
    ctx.db.prepare(current).all<Enquiries & { site: string }>(),
    ctx.db.prepare(`SELECT l.site, substr(max(r.read_at),1,7) AS month FROM doorplate_readings r JOIN doorplate_listings l ON l.id=r.listing_id
      WHERE r.kind='reviews' GROUP BY l.site`).all<{ site: string; month: string }>(),
  ])
  const names = [...new Set([...all.map(row => row.site), ...enquiries.results.map(row => row.site)])].filter(site => !wanted || site === wanted).sort()
  const change = (now: number | null, before: number | null | undefined) => now === null || before == null ? null : tenth(now - before)
  return {
    meaning: 'rating and review_count are what the page showed at the last reading in the month. answer_days is the middle number of days between a review and its answer, for reviews posted in that month. null means unknown, never zero. reviews_recorded counts the reviews on record that were posted in that month. It is known only if someone recorded reviews of the site in that month or later. A change is given only when both months are known, for enquiries only when the month is over, and for a rating only when both readings are of the same listing.',
    sites: names.map(site => {
      const pages = all.filter(row => row.site === site && row.state === 'found')
      let before: { row: MonthNumbers; rated?: string; counted?: string } | undefined
      return { site, site_name: siteName(site, all.find(row => row.site === site)?.site_name),
        ...(pages.length > 1 ? { caution: 'This site has more than one listing for the company. The rating and number are those of the listing that was read last.' } : {}),
        months: months.map(month => {
          const read = readings.results.filter(row => row.site === site && row.month === month)
          const rating = read.filter(row => row.rating !== null).at(-1), count = read.filter(row => row.review_count !== null).at(-1)
          const posted = reviews.results.filter(row => row.site === site && row.month === month)
          const answered = posted.filter(row => row.live_text !== null)
          // One of the two may be a day without a time. An answer dated days before its review is a wrong date, not a quick answer.
          const times = answered.filter(row => row.live_posted_at).map(row => daysBetween(row.posted_at!, row.live_posted_at!)).filter(days => days > -1).map(days => Math.max(0, days))
          const known = posted.length > 0 || looked.results.some(row => row.site === site && row.month >= month), complete = month < ctx.now.slice(0, 7)
          const asked = enquiries.results.find(row => row.site === site && row.month === month)
          const row: MonthNumbers = {
            month, complete,
            rating: rating?.rating ?? null, review_count: count?.review_count ?? null, read_at: read.at(-1)?.read_at ?? null,
            rating_change: change(rating?.rating ?? null, before?.rated === rating?.listing_id ? before?.row.rating : null), review_count_change: change(count?.review_count ?? null, before?.counted === count?.listing_id ? before?.row.review_count : null),
            reviews_recorded: known ? posted.length : null, answered: known ? answered.length : null, not_answered: known ? posted.length - answered.length : null,
            answer_days: times.length ? tenth(median(times)) : null,
            enquiries: asked?.number ?? null, enquiries_source: asked?.source ?? null, enquiries_change: complete ? change(asked?.number ?? null, before?.row.enquiries) : null,
            unknown: [
              rating ? '' : 'rating: no reading in this month shows it', count ? '' : 'review_count: no reading in this month shows it',
              known ? '' : 'reviews_recorded: nobody recorded reviews of this site in this month or later',
              times.length ? '' : posted.length ? 'answer_days: no review of this month has an answer with a known time' : 'answer_days: no review on record was posted in this month',
              asked ? '' : 'enquiries: nobody recorded a number',
              asked && !complete ? 'enquiries_change: the month is not over' : '',
            ].filter(Boolean),
          }
          before = { row, rated: rating?.listing_id, counted: count?.listing_id }
          return row
        }) }
    }),
    reviews_without_a_date: reviews.results.filter(row => !row.posted_at && (!wanted || row.site === wanted)).length,
  }
}
