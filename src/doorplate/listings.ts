import { type Context, type Input, Invalid, id, instant, occursIn, squash, text, webAddress } from './model.ts'
import { type Field, type Hours, type Value, checkHours, fields } from './facts.ts'
import { onSite, siteOf } from './sites.ts'
import { write } from './write.ts'

export interface Listing {
  id: string
  site: string
  site_name: string
  state: 'found' | 'not_found'
  url: string | null
  review_url: string | null
  ownership: 'unknown' | 'claimed' | 'unclaimed'
  evidence: string
  seen_at: string
  recorded_by: string
  recorded_at: string
}
export type Says = Partial<Record<Field, Value | null>>
export interface Reading {
  id: string
  listing_id: string
  url: string
  read_at: string
  read_by: string
  says: Says
  rating: number | null
  review_count: number | null
}

export async function listings(ctx: Pick<Context, 'db'>) {
  return (await ctx.db.prepare('SELECT * FROM doorplate_listings ORDER BY site, recorded_at').all<Listing>()).results
}

export async function requireListing(ctx: Pick<Context, 'db'>, value: unknown, found = true) {
  const listing = await ctx.db.prepare('SELECT * FROM doorplate_listings WHERE id=?').bind(String(value)).first<Listing>()
  if (!listing) throw new Invalid('No listing has this listing_id.', 'missing', 'Call doorplate.listing.read for the listings on record.')
  if (found && listing.state === 'not_found') {
    throw new Invalid(`${listing.site_name} is recorded as searched and not found, so there is no page to work with.`, 'evidence_missing',
      'If the company is listed there after all, save its address with doorplate.listing.save and this listing_id.')
  }
  return listing
}

/** Doorplate cannot see what a page does. It can say that the link does not lead to the site. */
export const linkAdvice = (listing: Listing, address = listing.review_url) => !address || onSite(listing, address) ? undefined :
  `${new URL(address).hostname} is not an address of ${listing.site_name}. Every customer must reach the same page of ${listing.site_name} straight away. A page in between that asks how it went, or sends some people elsewhere, breaks ask_everyone. Open the link. Unless it leads straight to ${listing.site_name}, save the site's own address as review_url.`

export async function saveListing(ctx: Context, input: Input) {
  const missing = input.not_found === true
  if (missing === (input.url !== undefined)) {
    throw new Invalid('Give url, the public address of the listing, or not_found:true after a search that found nothing.')
  }
  const url = missing ? null : webAddress(input.url, 'url')
  const review_url = input.review_url === undefined ? undefined : webAddress(input.review_url, 'review_url')
  if (missing && (review_url || input.ownership !== undefined)) throw new Invalid('A site where nothing was found has no review_url and no ownership.')
  const all = await listings(ctx)
  let old = input.listing_id === undefined ? undefined : await requireListing(ctx, input.listing_id, false)
  const { site, name } = old && input.site === undefined ? { site: old.site, name: old.site_name } : siteOf(input.site ?? '')
  if (old && old.site !== site) throw new Invalid(`This listing_id belongs to ${old.site_name}, not to ${name}.`)
  const here = all.filter(row => row.site === site)
  old ??= here.find(row => row.url === url) ?? here.find(row => row.state === 'not_found')
  if (missing && !old && here.length) {
    throw new Invalid(`${name} already has a listing at ${here[0]!.url}. A listing that is gone from the site is recorded with its own listing_id and not_found:true.`, 'conflict')
  }
  if (url && here.some(row => row.url === url && row.id !== old?.id)) throw new Invalid(`Another record already holds ${url}.`, 'conflict')
  const listingId = old?.id ?? id('listing')
  const values = [missing ? 'not_found' : 'found', url,
    missing ? null : review_url ?? old?.review_url ?? null,
    missing ? 'unknown' : input.ownership ?? old?.ownership ?? 'unknown',
    text(input, 'evidence'), instant(ctx, input, 'seen_at'), ctx.actor, ctx.now]
  const changed = await write(ctx, old
    ? ctx.db.prepare(`UPDATE doorplate_listings SET state=?, url=?, review_url=?, ownership=?, evidence=?, seen_at=?, recorded_by=?, recorded_at=? WHERE id=?`)
      .bind(...values, listingId)
    : ctx.db.prepare(`INSERT INTO doorplate_listings (state, url, review_url, ownership, evidence, seen_at, recorded_by, recorded_at, id, site, site_name)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`).bind(...values, listingId, site, name))
  if (!changed) throw new Invalid('Someone else saved this listing at the same moment.', 'conflict')
  const twins = here.filter(row => row.id !== listingId && row.state === 'found').map(row => row.url!)
  const listing = await requireListing(ctx, listingId, false), review_url_advice = linkAdvice(listing)
  return { listing, ...(review_url_advice ? { review_url_advice } : {}),
    ...(url && twins.length ? { possible_duplicates: twins, advice: `${name} has more than one listing for this company. Buyers and reviews split between them. Ask the site to merge or remove the extra one.` } : {}) }
}

const digits = (value: string) => value.replace(/\D/g, '')
function shown(copy: string, field: string, value: string) {
  const plain = field === 'website' || field === 'links' ? value.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : value
  if (occursIn(copy, plain) || field === 'phone' && copy.split('\n').some(line => digits(line).includes(digits(value)))) return
  throw new Invalid(`${field}: "${value}" does not occur in the copy. Give the value exactly as the page shows it, or add the part of the page that shows it to copy.`, 'evidence_missing',
    'Never fill in what the page should say. For something the page does not show, put the field in not_shown. A link target or a picture may be written into copy as you saw it.')
}

/** The number may stand as 4.6, 4,6 or 5 for 5.0. */
export function shownNumber(copy: string, key: string, value: number) {
  const forms = [String(value), value.toFixed(1), value.toFixed(2)].flatMap(form => [form, form.replace('.', ',')])
  if (value >= 1000) forms.push(value.toLocaleString('en-US'), value.toLocaleString('en-US').replace(/,/g, '.'), value.toLocaleString('en-US').replace(/,/g, ' '))
  const escaped = forms.map(form => form.replace(/[.]/g, '\\.'))
  if (new RegExp(`(?<![\\d.,])(${escaped.join('|')})(?![\\d]|[.,]\\d)`).test(copy)) return
  if (value === 0 && /\b(no|not yet|first)\b[^.\n]{0,30}\b(review|rated|rating)/i.test(copy)) return
  throw new Invalid(`${key}: ${value} does not occur in the copy. Add the part of the page that shows it, or leave ${key} out.`, 'evidence_missing')
}

export function readSource(ctx: Context, input: Input, listing: Listing) {
  return { url: input.url === undefined ? listing.url! : webAddress(input.url, 'url'), read_at: instant(ctx, input, 'read_at'),
    read_by: text(input, 'read_by')!, copy: String(input.copy) }
}

export function insertReading(ctx: Context, reading: { id: string; listing_id: string; kind: 'listing' | 'reviews'; origin: 'page' | 'file' | 'connection'
  url: string; read_at: string; read_by: string; copy: string; says?: Says; rating?: number | null; review_count?: number | null }) {
  return ctx.db.prepare(`INSERT INTO doorplate_readings (id, listing_id, kind, origin, url, read_at, read_by, copy, says, rating, review_count, recorded_by, recorded_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(reading.id, reading.listing_id, reading.kind, reading.origin, reading.url, reading.read_at, reading.read_by,
    reading.copy, JSON.stringify(reading.says ?? {}), reading.rating ?? null, reading.review_count ?? null, ctx.actor, ctx.now)
}

export function readTotals(copy: string, input: Input) {
  const rating = input.rating as number | undefined, review_count = input.review_count as number | undefined
  if (rating !== undefined) shownNumber(copy, 'rating', rating)
  if (review_count !== undefined) shownNumber(copy, 'review_count', review_count)
  return { rating, review_count }
}

export async function recordReading(ctx: Context, input: Input) {
  const listing = await requireListing(ctx, input.listing_id)
  const source = readSource(ctx, input, listing)
  const absent = (input.not_shown ?? []) as Field[]
  const says: Says = {}
  for (const field of fields) {
    const value = input[field] as Value | undefined
    if (value === undefined) { if (absent.includes(field)) says[field] = null; continue }
    if (absent.includes(field)) throw new Invalid(`${field} has a value and is also listed in not_shown. Give one of them.`)
    if (field === 'hours') {
      const lines = text(input, 'hours_text')
      if (!lines) throw new Invalid('hours needs hours_text: the lines of the page that show the opening hours, word for word.', 'evidence_missing')
      for (const line of lines.split('\n').filter(line => squash(line))) shown(source.copy, 'hours_text', line)
      says.hours = checkHours(value as Hours)
      continue
    }
    for (const item of Array.isArray(value) ? value : [value as string]) shown(source.copy, field, item)
    says[field] = value
  }
  const totals = readTotals(source.copy, input)
  if (!Object.keys(says).length && totals.rating === undefined && totals.review_count === undefined) {
    throw new Invalid('Give at least one thing the page says, or name in not_shown what you looked for and did not find.')
  }
  const readingId = id('reading')
  await write(ctx, insertReading(ctx, { ...source, ...totals, id: readingId, listing_id: listing.id, kind: 'listing', origin: 'page', says }))
  return { reading_id: readingId, listing_id: listing.id, not_looked_at: fields.filter(field => !(field in says)) }
}

/** What each listing says now: for every field, the newest reading that looked at it. */
export interface Seen { value: Value | null; read_at: string; read_by: string; reading_id: string; url: string }
export async function whatListingsSay(ctx: Pick<Context, 'db'>) {
  const { results } = await ctx.db.prepare(`SELECT id, listing_id, url, read_at, read_by, says FROM doorplate_readings
    WHERE kind='listing' ORDER BY read_at, recorded_at`).all<{ id: string; listing_id: string; url: string; read_at: string; read_by: string; says: string }>()
  const seen: Record<string, { last: string; fields: Partial<Record<Field, Seen>> }> = {}
  for (const row of results) {
    const listing = seen[row.listing_id] ??= { last: row.read_at, fields: {} }
    listing.last = row.read_at
    for (const [field, value] of Object.entries(JSON.parse(row.says) as Says)) {
      listing.fields[field as Field] = { value: value ?? null, read_at: row.read_at, read_by: row.read_by, reading_id: row.id, url: row.url }
    }
  }
  return seen
}

export async function readListings(ctx: Context, input: Input) {
  if (input.reading_id !== undefined) {
    const row = await ctx.db.prepare(`SELECT id, listing_id, kind, origin, url, read_at, read_by, copy, says, rating, review_count, recorded_by, recorded_at
      FROM doorplate_readings WHERE id=?`).bind(String(input.reading_id)).first<{ says: string }>()
    if (!row) throw new Invalid('No reading has this reading_id.', 'missing')
    return { reading: { ...row, says: JSON.parse(row.says) } }
  }
  if (input.listing_id !== undefined) {
    const listing = await requireListing(ctx, input.listing_id, false)
    const { results } = await ctx.db.prepare(`SELECT id AS reading_id, kind, origin, url, read_at, read_by, rating, review_count FROM doorplate_readings
      WHERE listing_id=? ORDER BY read_at DESC LIMIT 100`).bind(listing.id).all()
    return { listing, says: (await whatListingsSay(ctx))[listing.id]?.fields ?? {}, readings: results }
  }
  const seen = await whatListingsSay(ctx)
  const { results: totals } = await ctx.db.prepare(`SELECT listing_id, rating, review_count, read_at FROM doorplate_readings
    WHERE rating IS NOT NULL OR review_count IS NOT NULL ORDER BY read_at`).all<{ listing_id: string; rating: number | null; review_count: number | null; read_at: string }>()
  return { listings: (await listings(ctx)).map(listing => {
    const last = totals.filter(row => row.listing_id === listing.id).at(-1)
    return { ...listing, last_reading_at: seen[listing.id]?.last ?? null,
      rating: last?.rating ?? null, review_count: last?.review_count ?? null, rating_read_at: last?.read_at ?? null }
  }) }
}
