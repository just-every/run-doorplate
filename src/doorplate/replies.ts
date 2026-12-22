import { type Context, type Input, Invalid, dayOrInstant, id, occursIn, sameWords, squash, text, uncut } from './model.ts'
import { insertReading, readSource, requireListing } from './listings.ts'
import { checkReply } from './rules.ts'
import { type Draft, requireReview } from './reviews.ts'
import { write } from './write.ts'

const latest = (ctx: Context, reviewId: string) => ctx.db.prepare(`SELECT id AS reply_id, version, review_version, text, drafted_by, drafted_at, approved_by, approved_at
  FROM doorplate_replies WHERE review_id=? ORDER BY version DESC LIMIT 1`).bind(reviewId).first<Draft>()

export async function draftReply(ctx: Context, input: Input) {
  const review = await requireReview(ctx, input.review_id), words = text(input, 'text')!
  checkReply(words)
  const old = await latest(ctx, review.id)
  if (old?.text === words && old.review_version === review.version) {
    const { text: _words, ...rest } = old
    return { review_id: review.id, ...rest, already: true }
  }
  const reply = { reply_id: id('reply'), version: (old?.version ?? 0) + 1, review_version: review.version }
  const made = await write(ctx, ctx.db.prepare(`INSERT INTO doorplate_replies (id, review_id, version, review_version, text, drafted_by, drafted_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
    .bind(reply.reply_id, review.id, reply.version, reply.review_version, words, ctx.actor, ctx.now))
  if (!made) throw new Invalid('Someone else saved a draft at the same moment.', 'conflict', 'Read the review again before you write another draft.')
  return { review_id: review.id, ...reply, state: 'draft', approve_at: `${ctx.origin}/app/reviews#${review.id}`,
    next: 'A person has to approve this exact text in the app. Give them the approve_at address. Do not post it before that.' }
}

/** Only the app calls this, for a signed-in person. */
export async function approveReply(ctx: Context, input: Input) {
  const changed = await write(ctx, ctx.db.prepare(`UPDATE doorplate_replies SET approved_by=?, approved_at=? WHERE id=? AND approved_at IS NULL
    AND version=(SELECT max(version) FROM doorplate_replies p WHERE p.review_id=doorplate_replies.review_id)
    AND review_version=(SELECT version FROM doorplate_reviews r WHERE r.id=doorplate_replies.review_id AND r.erased_at IS NULL)`).bind(ctx.actor, ctx.now, input.reply_id))
  if (!changed) throw new Invalid('This draft was replaced, was already approved, or its review changed. Reload the page and read it again.', 'conflict')
  return { approved: true }
}

export async function recordLive(ctx: Context, input: Input) {
  const review = await requireReview(ctx, input.review_id), listing = await requireListing(ctx, review.listing_id)
  const source = readSource(ctx, input, listing), draft = await latest(ctx, review.id)
  const approved = draft?.approved_at ? draft.text : null, words = text(input, 'text') ?? approved
  if (!words) throw new Invalid('No approved reply is on record for this review. If a reply is live all the same, give its words in text.', 'evidence_missing')
  if (!occursIn(source.copy, words)) {
    throw new Invalid('The reply does not occur in the copy, so nothing shows that it is live.', 'evidence_missing',
      'Open the page again after posting. Copy the part with the review and the whole reply. If the posted words differ from the approved ones, give them in text.')
  }
  // The same thanks can stand under several reviews, so the copy has to show whose answer it is.
  const start = uncut(review.text ?? '').split(' ').slice(0, 5).join(' '), named = review.reviewer && squash(review.reviewer)
  if ((start || named) && !(start && occursIn(source.copy, start)) && !(named && occursIn(source.copy, named))) {
    throw new Invalid('The copy shows these words, but neither the reviewer nor the opening words of this review. They may be the answer to another review.', 'evidence_missing',
      'Copy the part of the page that shows this review together with its answer.')
  }
  const asApproved = approved !== null && sameWords(words, approved)
  const reading_id = id('reading'), posted = input.posted_at === undefined ? null : dayOrInstant(ctx, input.posted_at, 'posted_at')
  await write(ctx, insertReading(ctx, { ...source, id: reading_id, listing_id: listing.id, kind: 'reviews', origin: 'page' }), [
    ctx.db.prepare('UPDATE doorplate_reviews SET live_text=?, live_version=version, live_url=?, live_posted_at=coalesce(?,live_posted_at), live_seen_at=?, live_reading_id=? WHERE id=?')
      .bind(words, source.url, posted, source.read_at, reading_id, review.id),
    // The words on the site take the place of a draft that was not posted as written.
    ...(draft && draft.review_version === review.version && !sameWords(words, draft.text) ? [ctx.db.prepare(`INSERT INTO doorplate_replies (id, review_id, version, review_version, text, drafted_by, drafted_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`).bind(id('reply'), review.id, draft.version + 1, review.version, words, `Seen live by ${source.read_by}`, ctx.now)] : [])])
  return { review_id: review.id, state: 'answered', url: source.url, seen_at: source.read_at, posted_at: posted, as_approved: asApproved,
    ...(asApproved ? {} : { warning: approved ? 'The live words differ from the approved ones.' : 'Nobody approved these words in the app.' }),
    ...(posted ? {} : { note: 'Without posted_at the answer time stays unknown.' }) }
}
