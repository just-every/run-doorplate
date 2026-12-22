import { type Context, Invalid, dayOrInstant } from '../model.ts'
import type { Given } from '../reviews.ts'

// The review resource of Google's Business Profile API. A saved answer of its
// reviews list can be imported as a file today. A connection would pass its
// answers through this same function, so a review is recognised either way.
interface GoogleReview {
  reviewId?: string
  name?: string
  reviewer?: { displayName?: string; isAnonymous?: boolean }
  starRating?: string
  comment?: string
  createTime?: string
  reviewReply?: { comment?: string; updateTime?: string }
}
const stars: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }

export function readGoogle(ctx: Context, data: string) {
  let parsed: { reviews?: unknown } | null = null
  try { parsed = JSON.parse(data) } catch { /* refused below */ }
  if (!Array.isArray(parsed?.reviews)) throw new Invalid('This is not the JSON of a Google reviews list. It needs a "reviews" array.')
  const items: Given[] = [], refused: Array<{ row: number; problem: string }> = []
  ;(parsed.reviews as GoogleReview[]).forEach((review, at) => {
    const site_ref = review?.reviewId ?? review?.name?.split('/').at(-1)
    if (!site_ref) { refused.push({ row: at + 1, problem: 'It has no reviewId.' }); return }
    try {
      const reply = review.reviewReply?.comment?.trim()
      items.push({ site_ref, reviewer: review.reviewer?.isAnonymous ? null : review.reviewer?.displayName?.trim() || null, rating: stars[review.starRating ?? ''] ?? null,
        text: review.comment?.trim() || null, posted_at: review.createTime ? dayOrInstant(ctx, review.createTime, 'createTime') : null,
        owner_reply: reply ? { text: reply, posted_at: review.reviewReply!.updateTime ? dayOrInstant(ctx, review.reviewReply!.updateTime, 'updateTime') : null } : null })
    } catch (error) {
      if (!(error instanceof Invalid)) throw error
      refused.push({ row: at + 1, problem: error.message })
    }
  })
  return { items, refused }
}
