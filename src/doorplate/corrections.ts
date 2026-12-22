import { type Context, type Input, id, instant, text } from './model.ts'
import { requireListing } from './listings.ts'
import { compare } from './compare.ts'
import { write } from './write.ts'

/** A correction was entered on the site. It counts as fixed only when a later reading shows it. */
export async function recordCorrection(ctx: Context, input: Input) {
  const listing = await requireListing(ctx, input.listing_id, input.field !== 'listing')
  const at = instant(ctx, input, 'submitted_at')
  await write(ctx, ctx.db.prepare(`INSERT INTO doorplate_corrections (id, listing_id, field, entered, submitted_at, submitted_by, evidence, recorded_by, recorded_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).bind(id('correction'), listing.id, input.field, text(input, 'entered'), at, text(input, 'submitted_by'), text(input, 'evidence'), ctx.actor, ctx.now))
  const { differences } = await compare(ctx, { listing_id: listing.id })
  const open = differences.find(row => row.field === input.field)
  return { listing_id: listing.id, field: input.field, state: open?.state ?? 'no_difference', submitted_at: at,
    next: 'Sites can take days to show a change. Read the page again later and record it with doorplate.listing.record_reading. Only that reading shows the correction as fixed.' }
}
