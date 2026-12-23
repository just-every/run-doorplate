import { type Context, type Input, daysBetween, squash } from './model.ts'
import { type Fact, type Field, type Hours, type Value, currentFacts, fields, labels, weekdays } from './facts.ts'
import { type Listing, type Seen, listings, requireListing, whatListingsSay } from './listings.ts'
import { latestEnquiries } from './numbers.ts'
import { howToEdit, sites } from './sites.ts'

export const orderRule = 'First what stops a buyer from reaching the company, then what makes a buyer choose someone else, then what makes it harder to find. Inside each group, sites with more recorded enquiries come first. This is a rule of thumb, not a measured loss.'
const cost: Record<Field | 'listing', { group: 1 | 2 | 3; why: string }> = {
  phone: { group: 1, why: 'A buyer who calls this number does not reach the company.' },
  website: { group: 1, why: 'A buyer who follows this link does not arrive at the company\'s site.' },
  address: { group: 1, why: 'A buyer goes to, or writes to, the wrong place.' },
  listing: { group: 2, why: 'Buyers who choose on this site cannot find the company at all.' },
  hours: { group: 2, why: 'A buyer calls or comes when nobody is there, or believes the company is closed.' },
  service_area: { group: 2, why: 'A buyer in the area believes the company does not come to them.' },
  category: { group: 2, why: 'The listing is shown for the wrong searches.' },
  name: { group: 3, why: 'Buyers and sites may take this for another company.' },
  services: { group: 3, why: 'A buyer who looks for this service does not see it here.' },
  links: { group: 3, why: 'A buyer cannot go on to the company\'s other pages.' },
}

const digits = (value: string) => value.replace(/\D/g, '').replace(/^0+/, '')
const short: Record<string, string> = { street: 'st', road: 'rd', avenue: 'ave', lane: 'ln', drive: 'dr', suite: 'ste', court: 'ct', boulevard: 'blvd', place: 'pl', square: 'sq' }
const place = (value: string) => squash(value).split(' ').map(word => short[word] ?? word).join('')
function link(value: string) {
  try {
    const url = new URL(/^https?:/i.test(value) ? value : 'https://' + value)
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|gclid|fbclid)/i.test(key)) url.searchParams.delete(key)
    return url.host.toLowerCase().replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + url.search
  } catch { return squash(value) }
}
const parts = (value: string) => value.split(/[,;\n]| and /).map(squash).filter(Boolean).sort().join('|')

function same(field: Field, listing: Value, right: Value): boolean {
  if (field === 'phone') {
    const [a, b] = [digits(listing as string), digits(right as string)]
    return a === b || Math.min(a.length, b.length) >= 9 && (a.endsWith(b) || b.endsWith(a))
  }
  if (field === 'website') return link(listing as string) === link(right as string)
  if (field === 'address') return place(listing as string) === place(right as string)
  if (field === 'service_area') return parts(listing as string) === parts(right as string)
  // Sites name their categories themselves, often in the plural.
  if (field === 'category') return squash(listing as string).replace(/s$/, '') === squash(right as string).replace(/s$/, '')
  return squash(listing as string) === squash(right as string)
}

export const day: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }
export const showHours = (hours: Hours, only: readonly string[] = weekdays) => weekdays.filter(key => hours[key] && only.includes(key))
  .map(key => `${day[key]} ${hours[key]!.length ? hours[key]!.join(' and ') : 'closed'}`).join(', ')
export const show = (field: Field, value: Value) =>
  field === 'hours' ? showHours(value as Hours) : Array.isArray(value) ? value.join(', ') : value as string

export interface Difference {
  listing_id: string
  site: string
  site_name: string
  field: Field | 'listing'
  listing_says: string | null
  should_say: string | null
  correction: string
  where: { url: string | null; how: string }
  why: string
  group: 1 | 2 | 3
  fact: { source: string; confirmed_by: string | null; confirmed_at: string | null } | null
  read_at: string
  reading_id: string | null
  state: 'open' | 'submitted' | 'still_wrong'
  submitted_at?: string
  caution?: string
}

/** The same caution for whoever works for the owner, and for the owner. */
export const unconfirmed = {
  agent: 'Nobody has confirmed this fact in the app. Ask the owner before you change the listing.',
  owner: 'You have not confirmed this fact. Confirm it under Facts before you change the listing.',
}

interface Correction { listing_id: string; field: string; entered: string; submitted_at: string; submitted_by: string; evidence: string }

/** What differs in one field, in words that can be entered as they stand. Null when nothing does. */
function differs(field: Field, seen: Value | null, fact: Fact): { says: string | null; should: string | null; correction: string } | null {
  const name = labels[field].toLowerCase()
  if (!fact.published) return seen === null ? null : { says: show(field, seen), should: null,
    correction: `Remove the ${name} "${show(field, seen)}". The company does not publish it.` }
  const right = fact.value!
  if (seen === null) return { says: null, should: show(field, right), correction: `Add the ${name}: ${show(field, right)}` }
  if (field === 'hours') {
    const [listed, real] = [seen as Hours, right as Hours]
    const wrong = weekdays.filter(key => listed[key] && real[key] && listed[key]!.join() !== real[key]!.join())
    return wrong.length ? { says: showHours(listed, wrong), should: showHours(real, wrong), correction: `Set the hours to: ${showHours(real, wrong)}` } : null
  }
  if (Array.isArray(right)) {
    const key = field === 'links' ? link : squash
    const listed = (seen as string[]).map(key)
    const lacking = right.filter(item => !listed.includes(key(item)))
    const extra = (seen as string[]).filter(item => !right.some(known => key(known) === key(item)))
    if (!lacking.length && !extra.length) return null
    return { says: show(field, seen), should: show(field, right), correction: [
      lacking.length ? `Add: ${lacking.join(', ')}.` : '', extra.length ? `Check and remove if wrong: ${extra.join(', ')}.` : ''].filter(Boolean).join(' ') }
  }
  return same(field, seen, right) ? null : { says: show(field, seen), should: show(field, right), correction: `Replace "${show(field, seen)}" with "${show(field, right)}"` }
}

/** A reading older than this may no longer be what a buyer sees. */
export const staleAfter = 45

export async function compare(ctx: Context, input: Input = {}) {
  if (input.listing_id !== undefined) await requireListing(ctx, input.listing_id, false)
  const [facts, all, seen, enquiries, corrections] = await Promise.all([
    currentFacts(ctx), listings(ctx), whatListingsSay(ctx), latestEnquiries(ctx),
    ctx.db.prepare('SELECT listing_id, field, entered, submitted_at, submitted_by, evidence FROM doorplate_corrections ORDER BY submitted_at').all<Correction>(),
  ])
  const differences: Difference[] = [], fixed: unknown[] = [], unread: unknown[] = [], unchecked: unknown[] = []
  for (const listing of all.filter(row => input.listing_id === undefined || row.id === input.listing_id)) {
    const base = { listing_id: listing.id, site: listing.site, site_name: listing.site_name }
    const how = howToEdit(listing.site) + (listing.ownership === 'claimed' ? '' :
      ` The record does not show that the company has claimed this listing${listing.ownership === 'unknown' ? ' yet' : ''}, so claim it first if the site allows that.`)
    if (listing.state === 'not_found') {
      differences.push({ ...base, field: 'listing', listing_says: null, should_say: 'A listing for the company', correction: `Create a listing on ${listing.site_name} with the current facts.`,
        where: { url: null, how: 'The owner creates or claims the listing on the site.' }, why: cost.listing.why, group: 2, fact: null, read_at: listing.seen_at, reading_id: null, state: 'open' })
      continue
    }
    const said = seen[listing.id]
    if (!said) { unread.push({ ...base, url: listing.url, reason: 'Nobody has recorded what this listing says.' }); continue }
    if (daysBetween(said.last, ctx.now) > staleAfter) unread.push({ ...base, url: listing.url, last_read_at: said.last, reason: `The last reading is more than ${staleAfter} days old.` })
    const open: string[] = []
    for (const field of fields) {
      const fact = facts[field], at: Seen | undefined = said.fields[field]
      if (!fact) continue
      if (!at) { if (!sites[listing.site]?.lacks?.includes(field)) open.push(field); continue }
      const found = differs(field, at.value, fact)
      const sent = corrections.results.filter(row => row.listing_id === listing.id && row.field === field).at(-1)
      if (!found) {
        if (sent && at.read_at > sent.submitted_at) fixed.push({ ...base, field, now_says: at.value === null ? null : show(field, at.value), submitted_at: sent.submitted_at, seen_fixed_at: at.read_at, url: at.url, reading_id: at.reading_id })
        continue
      }
      const caution = [
        fact.confirmed_by ? '' : unconfirmed.agent,
        field === 'hours' && weekdays.some(key => !(fact.value as Hours | null)?.[key]) && fact.published ? 'Hours are not on record for every day.' : '',
      ].filter(Boolean).join(' ')
      const privacy = !fact.published
      differences.push({ ...base, field, listing_says: found.says, should_say: found.should, correction: found.correction, where: { url: listing.url, how },
        why: privacy ? 'The company does not publish this, and buyers can see it.' : cost[field].why, group: cost[field].group,
        fact: { source: fact.source, confirmed_by: fact.confirmed_by, confirmed_at: fact.confirmed_at }, read_at: at.read_at, reading_id: at.reading_id,
        state: !sent ? 'open' : at.read_at > sent.submitted_at ? 'still_wrong' : 'submitted', ...(sent ? { submitted_at: sent.submitted_at } : {}), ...(caution ? { caution } : {}) })
    }
    const listed = said.fields.hours?.value as Hours | null | undefined, real = facts.hours?.published ? facts.hours.value as Hours : null
    const silent = listed && real ? weekdays.filter(key => real[key] && !listed[key]) : []
    if (silent.length) unchecked.push({ ...base, url: listing.url, fields: ['hours'], reason: `The reading gives no hours for ${silent.map(key => day[key]).join(', ')}. Read the page again. If it shows none, it should say: ${showHours(real!, silent)}.` })
    if (open.length) unchecked.push({ ...base, url: listing.url, fields: open, reason: 'No reading says whether the page shows these.' })
  }
  // A site without a recorded number is unknown, so it stands between sites with enquiries and sites with none.
  const weight = (site: string) => { const last = enquiries[site]; return !last ? 0.5 : last.number }
  const position = [...fields, 'listing']
  differences.sort((a, b) => a.group - b.group || weight(b.site) - weight(a.site) || position.indexOf(a.field) - position.indexOf(b.field) || a.site.localeCompare(b.site))
  return {
    order: orderRule,
    differences: differences.map((row, at) => ({ rank: at + 1, ...row, enquiries_at_site: enquiries[row.site] ?? null })),
    fixed, unread, unchecked,
    unknown_facts: fields.filter(field => !facts[field]),
  }
}

export type Compared = Awaited<ReturnType<typeof compare>>
export type { Listing }
