import { labels, fields } from '../facts.ts'
import { show } from '../compare.ts'
import type { overview } from '../overview.ts'
import { partly } from './listings.ts'
import { e, type View, page, pill, stars, unknown, whenIn } from './shell.ts'

type All = Awaited<ReturnType<typeof overview>>

/** `waiting`: how many calls of agents wait for the owner. */
export function overviewPage(view: View, all: All, waiting: number) {
  const steps = [...(waiting ? [{ do: `Answer ${waiting === 1 ? 'a request' : `${waiting} requests`} from your agent`, why: 'It waits for your yes or no. Nothing happens until you answer.', app: '/agents' }] : []),
    ...all.steps.map(step => view.owner ? { ...step, ...step.you } : step)]
  const when = whenIn(view.zone)
  const open = all.compared.differences.filter(row => row.state !== 'submitted'), found = all.listings.filter(row => row.state === 'found')
  const asked = all.jobs.filter(job => job.requests.some(row => ['sent', 'handed_over'].includes(row.outcome))).length
  const notAsked = all.jobs.filter(job => job.state === 'not_asked').length
  const fresh = all.reviews.filter(row => row.state === 'new').length, answered = all.reviews.filter(row => row.live_reply).length
  const known = fields.length - all.missing.length
  const tiles = `<div class="tiles">
<a class="tile" href="/app/facts"><span class="soft">Facts</span><b>${known} of ${fields.length}</b><span class="soft">${all.unconfirmed.length ? `${all.unconfirmed.length} not confirmed` : known ? 'all confirmed' : 'none on record'}</span></a>
<a class="tile" href="/app/listings"><span class="soft">Listings</span><b>${found.length}</b><span class="soft">${all.listings.length ? open.length ? `${open.length} to correct` : 'no known difference' : 'none on record'}</span></a>
<a class="tile" href="/app/requests"><span class="soft">Jobs asked</span><b>${all.jobs.length ? `${asked} of ${all.jobs.length}` : '0'}</b><span class="soft">${all.jobs.length ? `${notAsked} not asked yet` : 'no job on record'}</span></a>
<a class="tile" href="/app/reviews"><span class="soft">Reviews</span><b>${all.reviews.length}</b><span class="soft">${all.reviews.length ? `${fresh} new, ${answered} answered` : 'none on record'}</span></a></div>`
  const next = steps.length ? `<ol class="list">${steps.slice(0, 7).map((step, at) => `<li class="step"><span>${at + 1}</span><div><a href="${step.app}">${e(step.do)}</a><div class="soft">${e(step.why)}</div></div></li>`).join('')}</ol>`
    : '<p class="empty">Nothing is waiting. Read the listings again in a few weeks.</p>'
  const listings = all.listings.length ? `<ul class="list">${all.listings.map(row => {
    const wrong = open.filter(item => item.listing_id === row.id).length, sent = all.compared.differences.some(item => item.listing_id === row.id && item.state === 'submitted')
    const unread = all.compared.unread.some(item => (item as { listing_id: string }).listing_id === row.id)
    return `<li class="spread"><a href="/app/listings?listing=${row.id}">${e(row.site_name)}</a>${row.state === 'not_found' ? pill('not listed', 'bad') : unread ? pill('read it', 'warn') : wrong ? pill(`${wrong} to correct`, 'bad') : sent ? pill('correction submitted', 'warn') : partly(row.id, all.compared) ? pill('only partly read', 'warn') : pill('no known difference', 'good')}</li>`
  }).join('')}</ul>` : '<p class="empty">No listing is on record.</p>'
  const facts = `<dl class="facts">${(['name', 'phone', 'website', 'address', 'service_area', 'hours'] as const).map(field => {
    const fact = all.facts[field]
    return `<dt>${labels[field]}</dt><dd>${!fact ? unknown() : fact.published ? e(show(field, fact.value!)) : pill('not published', 'quiet')}${fact && !fact.confirmed_by ? ' ' + pill('not confirmed', 'warn') : ''}</dd>`
  }).join('')}</dl>`
  const reviews = all.reviews.length ? `<ul class="list">${all.reviews.slice(0, 3).map(row => `<li><div class="spread"><span>${stars(row.rating)} ${e(row.reviewer ?? (row.state === 'erased' ? 'Erased' : 'No name shown'))}</span><small>${e(row.site_name)}, ${row.posted_at ? when(row.posted_at) : 'date unknown'}</small></div>${row.text ? `<p>${e(row.text.length > 160 ? row.text.slice(0, 160) + '…' : row.text)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="empty">No review is on record.</p>'
  return page(view, 'Overview', 'Overview', '', `${tiles}<div class="two"><div class="stack"><section class="card"><h2>What to do next</h2>${next}</section>
<section class="card"><div class="spread"><h2>Newest reviews</h2><a href="/app/reviews">All reviews</a></div>${reviews}</section></div>
<div class="stack"><section class="card"><div class="spread"><h2>Listings</h2><a href="/app/listings">All listings</a></div>${listings}</section>
<section class="card"><div class="spread"><h2>Business facts</h2><a href="/app/facts">All facts</a></div>${facts}</section>${view.owner ? `
<section class="card"><h2>Let an agent do it</h2><p>The agent on your own computer can do this work with a key you make here.</p><p><a href="/agents/keys">Let your own agent in</a></p></section>` : ''}</div></div>`)
}
