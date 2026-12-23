import type { Difference } from '../compare.ts'
import { type Compared, show, unconfirmed } from '../compare.ts'
import { type Field, fields, labels } from '../facts.ts'
import { type Listing, type Seen, linkAdvice } from '../listings.ts'
import { howToEdit, sites } from '../sites.ts'
import type { SiteNote } from '../rules.ts'
import { hoursInputs } from './facts.ts'
import { area, check, e, form, hidden, input, moment, monthName, outside, type View, page, pill, select, stars, unknown, whenIn } from './shell.ts'

/** A starter note has no reading behind it, and says so. */
export const noteSource = (note: SiteNote, when: ReturnType<typeof whenIn>) => !note.source_url ? '' : note.basis === 'starter'
  ? `Starter note of ${when(note.gathered_on)}, gathered from search summaries. Nobody has read ${outside(note.source_url, 'the page')} itself, so read it before you rely on this.`
  : `${outside(note.source_url, 'Source')}, read ${when(note.read_at)}. ${e(note.advice)}`

/** Nobody looked for some of the facts, so nothing can be said about them. */
export const partly = (listing_id: string, compared: Compared) => (compared.unchecked as Array<{ listing_id: string }>).some(row => row.listing_id === listing_id)

const state: Record<Difference['state'], [string, string]> = { open: ['to correct', 'bad'], submitted: ['submitted, not seen live yet', 'warn'], still_wrong: ['submitted, still wrong when read again', 'bad'] }
const label = (field: string) => field === 'listing' ? 'Missing listing' : labels[field as Field]
type Ranked = Compared['differences'][number]
type Line = Listing & { last_reading_at: string | null; rating: number | null; review_count: number | null; rating_read_at: string | null }

function difference(row: Ranked, back: string, { now, zone, owner }: View) {
  const when = whenIn(zone)
  return `<li id="${row.listing_id}-${row.field}"><div class="spread"><h3>${row.rank}. ${e(label(row.field))} on <a href="/app/listings?listing=${row.listing_id}">${e(row.site_name)}</a></h3>${pill(...state[row.state])}</div>
<p class="soft">${e(row.why)}</p>
<div class="change"><div class="now"><small>The listing says</small>${row.listing_says === null ? unknown('nothing') : e(row.listing_says)}</div><span aria-hidden="true">→</span><div class="right"><small>It should say</small>${row.should_say === null ? unknown('nothing') : e(row.should_say)}</div></div>
<p><b>${e(row.correction)}</b></p>
<p class="soft">Where: ${row.where.url ? outside(row.where.url, 'open the listing') + '. ' : ''}${e(row.where.how)}</p>
<p class="soft">${row.fact ? row.fact.confirmed_by ? `Fact confirmed by ${e(row.fact.confirmed_by)} on ${when(row.fact.confirmed_at)}. ` : '' : ''}Seen on ${when(row.read_at, true)}${row.reading_id ? ` in <a href="/app/listings?reading=${row.reading_id}">this copy</a>` : ''}. ${row.enquiries_at_site ? `${row.enquiries_at_site.number} enquiries from this site in ${monthName(row.enquiries_at_site.month)}${row.enquiries_at_site.month === now.slice(0, 7) ? ' so far' : ''}.` : 'Enquiries from this site: unknown.'}</p>
${row.caution ? `<p>${pill('check first', 'warn')} ${e(owner ? row.caution.replace(unconfirmed.agent, unconfirmed.owner) : row.caution)}</p>` : ''}
${row.submitted_at ? `<p class="soft">Submitted ${when(row.submitted_at, true)}.</p>` : ''}
<details><summary>I entered this correction on the site</summary>${form('correction.record', back, `${hidden('listing_id', row.listing_id)}${hidden('field', row.field)}${input('entered', 'What was entered', { value: row.should_say ?? 'Removed', required: true, max: 2000 })}<div class="pair">${moment('submitted_at', 'When', now)}${input('submitted_by', 'Who entered it', { required: true, max: 120 })}</div>${input('evidence', 'What shows it', { required: true, max: 1000, help: 'Such as the message the site showed.' })}`, 'Record the correction')}</details></li>`
}

export function listingsPage(view: View, all: Line[], compared: Compared) {
  const back = '/app/listings', when = whenIn(view.zone)
  const table = all.length ? `<div class="scroll"><table><thead><tr><th>Site</th><th>State</th><th>Rating</th><th class="num">Reviews</th><th>Last read</th></tr></thead><tbody>${all.map(row => {
    const open = compared.differences.filter(item => item.listing_id === row.id && item.state !== 'submitted').length
    return `<tr><td><a href="/app/listings?listing=${row.id}">${e(row.site_name)}</a></td><td>${row.state === 'not_found' ? pill('not listed', 'bad') : !row.last_reading_at ? pill('never read', 'warn') : open ? pill(`${open} to correct`, 'bad') : partly(row.id, compared) ? pill('only partly read', 'warn') : pill('no known difference', 'good')} ${row.state === 'found' ? pill(row.ownership === 'unknown' ? 'ownership unknown' : row.ownership, 'quiet') : ''}</td>
<td>${row.rating === null ? unknown() : stars(row.rating)}</td><td class="num">${row.review_count ?? unknown()}</td><td>${row.state === 'not_found' ? `searched ${when(row.seen_at)}` : row.last_reading_at ? when(row.last_reading_at) : unknown('never')}</td></tr>`
  }).join('')}</tbody></table></div>` : '<p class="empty">No listing is on record. Add the pages where buyers find the company.</p>'
  const gaps = [...compared.unread as Array<{ site_name: string; url: string; reason: string }>, ...(compared.unchecked as Array<{ site_name: string; url: string; fields: Field[]; reason: string }>).map(row => ({ ...row, reason: row.fields.join() === 'hours' ? row.reason : `Nobody looked for: ${row.fields.map(field => labels[field].toLowerCase()).join(', ')}.` }))]
  return page(view, 'Listings', 'Listings', 'What the public sites say about the company, compared with the confirmed facts.', `<div class="stack">
<section class="card">${table}<details><summary>Add a listing</summary>${form('listing.save', back, `${input('site', 'Site', { required: true, max: 80, attributes: 'list="sites"' })}<datalist id="sites">${Object.values(sites).map(site => `<option value="${e(site.name)}">`).join('')}</datalist>
<div class="pair">${input('url', 'Address of the listing', { type: 'url', max: 2048 })}${input('review_url', 'Address where customers write a review', { type: 'url', max: 2048 })}</div>${check('not_found', 'I searched this site and the company is not there')}
<div class="pair">${select('ownership', 'Claimed by the company?', [['', 'Leave as it is'], ['claimed', 'Yes, and I can show it'], ['unclaimed', 'No'], ['unknown', 'Unknown']])}${moment('seen_at', 'Seen', view.now)}</div>${input('evidence', 'What shows this', { required: true, max: 1000, help: 'What the page displayed, or what you searched for.' })}`, 'Save the listing')}</details></section>
<section class="card"><h2>To correct</h2><p class="soft">${e(compared.order)}</p>${compared.differences.length ? `<ol class="list">${compared.differences.map(row => difference(row, back, view)).join('')}</ol>` : '<p class="empty">No difference is known. This holds only for the listings and facts on record.</p>'}</section>
${gaps.length ? `<section class="card"><h2>Not known yet</h2><ul class="list">${gaps.map(row => `<li>${outside(row.url, row.site_name)}: ${e(row.reason)}</li>`).join('')}</ul></section>` : ''}
${compared.fixed.length ? `<section class="card"><h2>Fixed and seen live</h2><ul class="list">${(compared.fixed as Array<{ site_name: string; field: Field; now_says: string | null; seen_fixed_at: string; reading_id: string }>).map(row => `<li>${pill('live', 'good')} ${labels[row.field]} on ${e(row.site_name)}: ${row.now_says === null ? 'removed' : e(row.now_says)}. Seen ${when(row.seen_fixed_at, true)} in <a href="/app/listings?reading=${row.reading_id}">this copy</a>.</li>`).join('')}</ul></section>` : ''}</div>`)
}

export function listingPage(view: View, listing: Listing, says: Partial<Record<Field, Seen>>, readings: Array<Record<string, unknown>>, compared: Compared, note: SiteNote) {
  const back = '/app/listings?listing=' + listing.id, when = whenIn(view.zone)
  const rows = compared.differences
  return page(view, 'Listings', listing.site_name, listing.url ? outside(listing.url, listing.url) : 'Searched and not found', `<div class="two"><div class="stack">
<section class="card"><h2>What it says</h2>${Object.keys(says).length ? `<dl class="facts">${fields.filter(field => says[field]).map(field => { const seen = says[field]!, wrong = rows.some(row => row.field === field)
    return `<dt>${labels[field]}</dt><dd>${seen.value === null ? unknown('not shown') : e(show(field, seen.value))} ${wrong ? pill('differs', 'bad') : ''}<small>Read ${when(seen.read_at)} by ${e(seen.read_by)}</small></dd>` }).join('')}</dl>` : '<p class="empty">Nobody has recorded what this listing says.</p>'}</section>
${rows.length ? `<section class="card"><h2>To correct</h2><ol class="list">${rows.map(row => difference(row, back, view)).join('')}</ol></section>` : ''}
<section class="card"><h2>Readings</h2>${readings.length ? `<ul class="list">${readings.map(row => `<li class="spread"><a href="/app/listings?reading=${row.reading_id}">${when(String(row.read_at), true)}</a><span class="soft">${row.kind === 'reviews' ? 'reviews' : 'listing'} by ${e(row.read_by)}${row.rating === null ? '' : `, rating ${row.rating}`}</span></li>`).join('')}</ul>` : '<p class="empty">None yet.</p>'}</section></div>
<div class="stack"><section class="card stack"><h2>About this listing</h2><p>${pill(listing.ownership === 'unknown' ? 'ownership unknown' : listing.ownership, 'quiet')}</p><p class="soft">${e(listing.evidence)}<br>Seen ${when(listing.seen_at)}.</p><p class="soft">${e(howToEdit(listing.site))}</p>
<p><b>Asking for reviews:</b> ${pill({ allowed: 'allowed', forbidden: 'not allowed', no_rule_found: 'no rule found', unclear: 'unclear', unknown: 'unknown' }[note.asking], note.asking === 'forbidden' ? 'bad' : note.asking === 'allowed' ? 'good' : 'warn')}</p><p class="soft">${e(note.note)} ${note.basis === 'none' ? '' : noteSource(note, when)}</p>
${listing.state === 'found' ? `<p class="soft">Review page: ${listing.review_url ? outside(listing.review_url, listing.review_url) : unknown('not on record, so no request can be prepared')}</p>${linkAdvice(listing) ? `<p>${pill('check', 'warn')} ${e(linkAdvice(listing))}</p>` : ''}` : ''}
<details><summary>Change these details</summary>${form('listing.save', back, `${hidden('listing_id', listing.id)}${input('url', 'Address of the listing', { type: 'url', value: listing.url, required: true, max: 2048 })}${input('review_url', 'Address where customers write a review', { type: 'url', value: listing.review_url, max: 2048 })}${select('ownership', 'Claimed by the company?', [['claimed', 'Yes, and I can show it'], ['unclaimed', 'No'], ['unknown', 'Unknown']], listing.ownership)}${moment('seen_at', 'Seen', view.now)}${input('evidence', 'What shows this', { required: true, max: 1000 })}`, 'Save the listing', 'plain')}</details></section>
${listing.state === 'found' ? `<section class="card"><h2>Record what it says now</h2><p class="soft">Open the listing, copy its text and enter what it shows. Enter what is there, not what should be there.</p>${form('listing.record_reading', back, `${hidden('listing_id', listing.id)}${hidden('read_by', view.person)}${moment('read_at', 'Read', view.now)}${area('copy', 'Text of the page', { required: true, max: 200000 })}
${input('name', 'Name', { max: 200 })}<div class="pair">${input('phone', 'Phone', { max: 60 })}${input('website', 'Website', { max: 2048 })}</div>${input('address', 'Address')}${input('service_area', 'Service area')}${input('category', 'Category', { max: 200 })}${area('services', 'Services, one on each line')}
<details><summary>Hours</summary>${hoursInputs()}${area('hours_text', 'The hours as the page writes them', { max: 2000 })}</details>
<div class="pair">${input('rating', 'Rating', { attributes: 'inputmode="decimal"' })}${input('review_count', 'Number of reviews', { attributes: 'inputmode="numeric"' })}</div>
<details><summary>Looked for and not shown</summary><fieldset>${fields.map(field => check('not_shown', labels[field], field)).join('')}</fieldset></details>`, 'Save this reading')}</section>` : ''}</div></div>`)
}

export function readingPage(view: View, reading: Record<string, unknown>, listing: Listing) {
  const when = whenIn(view.zone)
  return page(view, 'Listings', `${listing.site_name}, as read`, `${outside(String(reading.url), String(reading.url))}<br>Read ${when(String(reading.read_at), true)} by ${e(reading.read_by)}${reading.origin === 'file' ? ', from a file' : ''}.`,
    `<section class="card"><pre>${e(reading.copy)}</pre><p style="margin-top:16px"><a href="/app/listings?listing=${listing.id}">Back to ${e(listing.site_name)}</a></p></section>`)
}
