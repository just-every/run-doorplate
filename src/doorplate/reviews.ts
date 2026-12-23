import { type Context, type Input, Invalid, dayOrInstant, fingerprint, id, instant, occursIn, sameWords, sha256, squash, strike, text, uncut, webAddress } from './model.ts'
import { type Listing, insertReading, readSource, readTotals, requireListing } from './listings.ts'
import { readCsv } from './import/csv.ts'
import { readGoogle } from './import/google.ts'
import { siteOf } from './sites.ts'
import { write } from './write.ts'

/** One review as a page, a file or a connection gives it. */
export interface Given {
  reviewer: string | null
  rating: number | null
  text: string | null
  posted_at: string | null
  site_ref?: string | null
  url?: string | null
  owner_reply?: { text: string; posted_at: string | null } | null
  edit_of?: string | null
}
export interface Review {
  id: string
  listing_id: string
  site_ref: string | null
  fingerprint: string
  reviewer: string | null
  rating: number | null
  text: string | null
  posted_at: string | null
  url: string | null
  version: number
  first_seen_at: string
  job_id: string | null
  closed_at: string | null
  closed_reason: string | null
  live_text: string | null
  live_version: number | null
  live_url: string | null
  live_posted_at: string | null
  live_seen_at: string | null
  erased_at: string | null
}

interface Source { reading_id: string; url: string; read_at: string }

const opening = (item: { reviewer: string | null; text: string | null }) => `${squash(item.reviewer ?? '')}:${uncut(item.text ?? '').slice(0, 40)}`

/** Match each review with what is on record, and build the writes that keep it once. */
async function collect(ctx: Context, listing: Listing, items: Given[], source: Source) {
  const [{ results: known }, { results: versions }] = await Promise.all([
    ctx.db.prepare('SELECT * FROM doorplate_reviews WHERE listing_id=?').bind(listing.id).all<Review>(),
    ctx.db.prepare(`SELECT v.review_id, v.text, v.replaced_at FROM doorplate_review_versions v JOIN doorplate_reviews r ON r.id=v.review_id
      WHERE r.listing_id=? ORDER BY v.version`).bind(listing.id).all<{ review_id: string; text: string | null; replaced_at: string }>(),
  ])
  // An edited review is recognised by its words now and by those it had before.
  const byWords = new Map<string, Review>(), since = new Map(known.map(row => [row.id, row.first_seen_at]))
  const remember = (words: { reviewer: string | null; text: string | null }, row: Review) => { const key = opening(words); if (key !== ':' && !byWords.has(key)) byWords.set(key, row) }
  for (const row of known) if (!row.erased_at) remember(row, row)
  for (const old of versions) {
    since.set(old.review_id, old.replaced_at)
    const row = known.find(({ id }) => id === old.review_id)!
    if (old.text !== null && !row.erased_at) remember({ reviewer: row.reviewer, text: old.text }, row)
  }
  const statements: D1PreparedStatement[] = [], fresh: Array<Record<string, unknown>> = [], changed: Array<Record<string, unknown>> = [], older: string[] = [], gone: string[] = []
  let already = 0
  for (const item of items) {
    let mark = await fingerprint(listing.id, item)
    const other = (row?: Review) => row && !(row.site_ref && item.site_ref && row.site_ref !== item.site_ref) ? row : undefined
    const match = item.edit_of ? known.find(row => row.id === item.edit_of)
      : known.find(row => item.site_ref && row.site_ref === item.site_ref) ?? known.find(row => row.fingerprint === mark && other(row)) ?? other(byWords.get(opening(item)))
    if (item.edit_of && !match) throw new Invalid(`edit_of names ${item.edit_of}, which is not a review of this listing.`, 'missing')
    const live = item.owner_reply
    if (!match) {
      // Two people can leave the same words, or none. The site's own ids tell them apart.
      if (item.site_ref && known.some(row => row.fingerprint === mark)) mark = await sha256(`${mark}:${item.site_ref}`)
      const reviewId = id('review')
      const review = { id: reviewId, listing_id: listing.id, site_ref: item.site_ref ?? null, fingerprint: mark, reviewer: item.reviewer, rating: item.rating, text: item.text,
        posted_at: item.posted_at, url: item.url ?? null, version: 1, first_seen_at: source.read_at, live_text: live?.text ?? null, live_version: live ? 1 : null, live_seen_at: live ? source.read_at : null } as Review
      const twin = item.reviewer && known.find(row => row.reviewer && squash(row.reviewer) === squash(item.reviewer!))
      statements.push(ctx.db.prepare(`INSERT INTO doorplate_reviews (id, listing_id, site_ref, fingerprint, reviewer, rating, text, posted_at, url, first_reading_id, first_seen_at,
        live_text, live_version, live_url, live_posted_at, live_seen_at, live_reading_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
        .bind(reviewId, listing.id, review.site_ref, mark, item.reviewer, item.rating, item.text, item.posted_at, review.url, source.reading_id, source.read_at,
          live?.text ?? null, live ? 1 : null, live ? item.url ?? source.url : null, live?.posted_at ?? null, live ? source.read_at : null, live ? source.reading_id : null))
      known.push(review); remember(review, review); since.set(reviewId, source.read_at)
      fresh.push({ review_id: reviewId, rating: item.rating, posted_at: item.posted_at, answered: !!live,
        ...(twin ? { same_reviewer_as: twin.id, advice: 'The same name already has a review here. If this is that review after an edit, record it again with edit_of.' } : {}) })
      continue
    }
    if (match.erased_at) {
      already++
      // Its part of the new copy goes too.
      gone.push(...[item.reviewer, item.text, live?.text].filter(value => typeof value === 'string'))
      continue
    }
    const [old, now] = [uncut(match.text ?? ''), uncut(item.text ?? '')]
    const cut = now.length < old.length && old.startsWith(now), fuller = old.length < now.length && now.startsWith(old)
    // An older page or file cannot say what the review says now.
    const past = source.read_at < since.get(match.id)!
    const words = !past && item.text !== null && !cut && !fuller && old !== now
    const edited = words && (match.text !== null || !!item.edit_of) || !past && item.rating !== null && match.rating !== null && item.rating !== match.rating
    if (past && (old !== now && !cut && !fuller || item.rating !== null && item.rating !== match.rating)) older.push(match.id)
    if (edited) {
      statements.push(ctx.db.prepare('INSERT INTO doorplate_review_versions (review_id, version, rating, text, replaced_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING')
        .bind(match.id, match.version, match.rating, match.text, source.read_at))
      changed.push({ review_id: match.id, version: match.version + 1, rating_before: match.rating, rating: item.rating ?? match.rating, text_changed: words })
      since.set(match.id, source.read_at)
    } else already++
    const version = match.version + (edited ? 1 : 0)
    const newest = live && !(match.live_seen_at && source.read_at < match.live_seen_at) ? live : null
    // The same answer under an edited review still belongs to what the review said before.
    const answer = newest && !(match.live_text && sameWords(match.live_text, newest.text)) ? newest : null
    const next = { version, rating: past ? match.rating ?? item.rating : item.rating ?? match.rating, text: words || !past && fuller || match.text === null ? item.text ?? match.text : match.text,
      site_ref: match.site_ref ?? item.site_ref ?? null, live_text: answer?.text ?? match.live_text, live_version: answer ? version : match.live_version, live_seen_at: newest ? source.read_at : match.live_seen_at }
    statements.push(ctx.db.prepare(`UPDATE doorplate_reviews SET site_ref=?, url=coalesce(url,?), posted_at=CASE WHEN posted_at IS NULL OR length(posted_at)<length(coalesce(?,'')) THEN coalesce(?,posted_at) ELSE posted_at END,
      rating=?, text=?, version=?, closed_at=CASE WHEN ? THEN NULL ELSE closed_at END, closed_reason=CASE WHEN ? THEN NULL ELSE closed_reason END,
      live_text=?, live_version=?, live_seen_at=?, live_url=CASE WHEN ? THEN ? ELSE live_url END, live_posted_at=coalesce(?,live_posted_at), live_reading_id=CASE WHEN ? THEN ? ELSE live_reading_id END WHERE id=? AND version=?`)
      .bind(next.site_ref, item.url ?? null, item.posted_at, item.posted_at, next.rating, next.text, version, edited ? 1 : 0, edited ? 1 : 0,
        next.live_text, next.live_version, next.live_seen_at, newest ? 1 : 0, item.url ?? source.url, newest?.posted_at ?? null, newest ? 1 : 0, source.reading_id, match.id, match.version))
    // The next item of the same call sees this one as it will be stored.
    Object.assign(match, next)
    remember(match, match)
  }
  return { statements, gone, result: { new: fresh, changed, already_on_record: already,
    ...(older.length ? { older_than_the_record: older, note: 'This source is older than what is on record for these reviews, so their newer words and ratings stay.' } : {}) } }
}

const next = 'Read each new review with doorplate.review.read. Draft an answer with doorplate.reply.draft, or close it with doorplate.review.close if none is needed.'

export async function recordReviews(ctx: Context, input: Input) {
  const listing = await requireListing(ctx, input.listing_id), source = readSource(ctx, input, listing)
  const items = (input.reviews as Input[]).map((item, at): Given => {
    const where = `reviews[${at}]`, reviewer = text(item, 'reviewer'), words = text(item, 'text'), rating = (item.rating as number | undefined) ?? null
    if (!reviewer && !words) throw new Invalid(`${where} needs the reviewer's name or the text.`)
    for (const [key, value] of [['reviewer', reviewer], ['text', words], ['owner_reply', text(item, 'owner_reply')]]) {
      if (value && !occursIn(source.copy, key === 'text' ? uncut(value) : value)) {
        throw new Invalid(`${where}.${key} does not occur in the copy. Record only what the page shows, word for word.`, 'evidence_missing', 'Correct the text, or add the part of the page that shows this review to copy.')
      }
    }
    const reply = text(item, 'owner_reply')
    return { reviewer, rating, text: words, posted_at: item.posted_at === undefined ? null : dayOrInstant(ctx, item.posted_at, `${where}.posted_at`),
      site_ref: text(item, 'site_ref'), url: item.url === undefined ? null : webAddress(item.url, `${where}.url`), edit_of: text(item, 'edit_of'),
      owner_reply: reply ? { text: reply, posted_at: item.owner_reply_at === undefined ? null : dayOrInstant(ctx, item.owner_reply_at, `${where}.owner_reply_at`) } : null }
  })
  const totals = readTotals(source.copy, input), reading_id = id('reading')
  const { statements, gone, result } = await collect(ctx, listing, items, { reading_id, url: source.url, read_at: source.read_at })
  await write(ctx, insertReading(ctx, { ...source, copy: strike(source.copy, gone), ...totals, id: reading_id, listing_id: listing.id, kind: 'reviews', origin: 'page' }), statements)
  return { reading_id, listing_id: listing.id, ...result, ...(result.new.length || result.changed.length ? { next } : {}) }
}

export async function importReviews(ctx: Context, input: Input) {
  const listing = await requireListing(ctx, input.listing_id), data = String(input.data)
  const { items, refused } = input.format === 'google_json' ? readGoogle(ctx, data) : readCsv(ctx, data, (input.columns ?? {}) as Record<string, string>)
  if (!items.length) throw new Invalid(refused.length ? `No row could be read. First problem: row ${refused[0]!.row}: ${refused[0]!.problem}` : 'The file holds no reviews.')
  const reading_id = id('reading'), read_at = instant(ctx, input, 'exported_at')
  const { statements, gone, result } = await collect(ctx, listing, items, { reading_id, url: listing.url!, read_at })
  await write(ctx, insertReading(ctx, { id: reading_id, listing_id: listing.id, kind: 'reviews', origin: 'file', url: listing.url!, read_at, read_by: text(input, 'source')!, copy: strike(data, gone) }), statements)
  return { reading_id, listing_id: listing.id, rows_read: items.length, rows_refused: refused, ...result, ...(result.new.length || result.changed.length ? { next } : {}) }
}

export async function requireReview(ctx: Context, value: unknown) {
  const review = await ctx.db.prepare('SELECT * FROM doorplate_reviews WHERE id=?').bind(String(value)).first<Review>()
  if (!review) throw new Invalid('No review has this review_id.', 'missing', 'Call doorplate.review.read for the reviews on record.')
  if (review.erased_at) throw new Invalid('This reviewer was erased.', 'missing')
  return review
}

export interface Draft { reply_id: string; version: number; review_version: number; text: string; drafted_by: string; drafted_at: string; approved_by: string | null; approved_at: string | null }
export type ReviewState = 'new' | 'draft' | 'approved' | 'answered' | 'closed' | 'erased'

/** answered and closed are settled. An edited review opens again. */
export function reviewState(review: Review, draft?: Draft): ReviewState {
  if (review.erased_at) return 'erased'
  const live = review.live_text && review.live_version === review.version
  const pending = draft && draft.review_version === review.version && !(live && sameWords(draft.text, review.live_text!)) && !(review.closed_at && review.closed_at >= draft.drafted_at)
  if (pending) return draft.approved_at ? 'approved' : 'draft'
  if (live) return 'answered'
  return review.closed_at ? 'closed' : 'new'
}

export async function reviewLines(ctx: Pick<Context, 'db'>) {
  const [reviews, drafts] = await Promise.all([
    ctx.db.prepare(`SELECT r.*, l.site, l.site_name, j.ref AS job_ref, r.first_seen_at<=(SELECT min(read_at) FROM doorplate_readings WHERE listing_id=r.listing_id AND kind='reviews') AS at_first_look FROM doorplate_reviews r JOIN doorplate_listings l ON l.id=r.listing_id LEFT JOIN doorplate_jobs j ON j.id=r.job_id
      ORDER BY coalesce(r.posted_at, r.first_seen_at) DESC, r.id LIMIT 5000`).all<Review & { site: string; site_name: string; job_ref: string | null; at_first_look: number | null }>(),
    ctx.db.prepare(`SELECT id AS reply_id, review_id, version, review_version, text, drafted_by, drafted_at, approved_by, approved_at FROM doorplate_replies p
      WHERE version=(SELECT max(version) FROM doorplate_replies WHERE review_id=p.review_id)`).all<Draft & { review_id: string }>(),
  ])
  const latest = new Map(drafts.results.map(({ review_id, ...draft }) => [review_id, draft]))
  return reviews.results.map(review => {
    const last = latest.get(review.id), draft = last && !(review.live_text && sameWords(last.text, review.live_text)) ? last : null
    const caution = !draft ? null : draft.review_version < review.version ? 'The review changed after this draft was written.' :
      review.live_text ? 'The site already shows another answer. Posting this draft would replace it.' : null
    return { review_id: review.id, state: reviewState(review, last), site: review.site, site_name: review.site_name, listing_id: review.listing_id,
      reviewer: review.reviewer, rating: review.rating, text: review.text, posted_at: review.posted_at, first_seen_at: review.first_seen_at, version: review.version, url: review.url,
      job_ref: review.job_ref, closed_reason: review.closed_reason, at_first_look: review.at_first_look === 1,
      live_reply: review.live_text === null ? null : { text: review.live_text, url: review.live_url, posted_at: review.live_posted_at, seen_at: review.live_seen_at },
      draft, ...(caution ? { caution } : {}) }
  })
}
export type ReviewLine = Awaited<ReturnType<typeof reviewLines>>[number]

export async function readReviews(ctx: Context, input: Input) {
  const lines = await reviewLines(ctx)
  if (input.review_id !== undefined) {
    const review = lines.find(line => line.review_id === input.review_id)
    if (!review) throw new Invalid('No review has this review_id.', 'missing')
    const { results } = await ctx.db.prepare('SELECT version, rating, text, replaced_at FROM doorplate_review_versions WHERE review_id=? ORDER BY version').bind(input.review_id).all()
    return { review, earlier_versions: results }
  }
  const site = input.site === undefined ? null : siteOf(input.site).site
  const wanted = lines.filter(line => (!site || line.site === site) && (input.state === undefined || line.state === input.state))
  const totals: Partial<Record<ReviewState, number>> = {}
  for (const line of lines) totals[line.state] = (totals[line.state] ?? 0) + 1
  return { totals, reviews: wanted.slice(0, Number(input.limit ?? 50)), more: Math.max(0, wanted.length - Number(input.limit ?? 50)),
    about: 'new: nobody has dealt with it, or it changed after it was answered or closed. draft: an answer waits for a person to approve it. approved: ready to post on the site. answered: seen live. closed: no answer needed. at_first_look: it stood on the page when somebody first recorded reviews from there.' }
}

export async function closeReview(ctx: Context, input: Input) {
  const review = await requireReview(ctx, input.review_id)
  await write(ctx, ctx.db.prepare('UPDATE doorplate_reviews SET closed_at=?, closed_by=?, closed_reason=? WHERE id=?').bind(ctx.now, ctx.actor, text(input, 'reason'), review.id))
  return { review_id: review.id, state: 'closed' }
}

/** Connect a review with the job it is about, so that customer is not asked again. */
export async function matchReview(ctx: Context, input: Input) {
  const review = await requireReview(ctx, input.review_id)
  const job = await ctx.db.prepare('SELECT id, ref FROM doorplate_jobs WHERE ref=?').bind(input.ref).first<{ id: string; ref: string }>()
  if (!job) throw new Invalid(`No job has the ref ${input.ref}.`, 'missing')
  await write(ctx, ctx.db.prepare('UPDATE doorplate_reviews SET job_id=? WHERE id=?').bind(job.id, review.id))
  return { review_id: review.id, ref: job.ref, matched: true, effect: 'No further request is prepared for this job.' }
}
