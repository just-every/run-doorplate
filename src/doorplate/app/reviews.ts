import type { Listing } from '../listings.ts'
import type { ReviewLine, ReviewState } from '../reviews.ts'
import { area, e, form, hidden, input, moment, outside, type View, page, pill, select, stars, when } from './shell.ts'

const states: Record<ReviewState, [string, string]> = { new: ['new', 'warn'], draft: ['answer waits for approval', 'warn'], approved: ['approved, not live yet', 'warn'], answered: ['answered', 'good'], closed: ['no answer needed', 'quiet'], erased: ['person erased', 'quiet'] }

function review(row: ReviewLine, view: View) {
  const back = '/app/reviews#' + row.review_id
  const approve = row.draft && row.state === 'draft'
  return `<li id="${row.review_id}"><div class="spread"><h3>${stars(row.rating)} ${e(row.reviewer ?? (row.state === 'erased' ? 'Erased' : 'No name shown'))}</h3>${pill(...states[row.state])}</div>
<p class="soft">${row.url ? outside(row.url, row.site_name) : e(row.site_name)}, ${row.posted_at ? when(row.posted_at) : 'date unknown'}. First seen ${when(row.first_seen_at)}.${row.version > 1 ? ` Changed ${row.version - 1} ${row.version === 2 ? 'time' : 'times'}.` : ''}${row.job_ref ? ` About ${e(row.job_ref)}.` : ''}</p>
${row.text ? `<blockquote>${e(row.text)}</blockquote>` : row.state === 'erased' ? '' : '<p class="soft">Rating without words.</p>'}
${row.live_reply ? `<p><b>Live answer</b>, ${row.live_reply.posted_at ? `posted ${when(row.live_reply.posted_at)}` : 'time of posting unknown'}, seen ${when(row.live_reply.seen_at, true)} at ${outside(row.live_reply.url ?? '', 'this address')}</p><blockquote>${e(row.live_reply.text)}</blockquote>` : ''}
${row.draft ? `<p><b>${row.draft.approved_at ? 'Approved answer' : 'Drafted answer'}</b> <span class="soft">by ${e(row.draft.drafted_by)}${row.draft.approved_by ? `, approved by ${e(row.draft.approved_by)} ${when(row.draft.approved_at, true)}` : ''}</span></p><blockquote>${e(row.draft.text)}</blockquote>` : ''}
${'caution' in row && row.caution ? `<p>${pill('check', 'warn')} ${e(row.caution)}</p>` : ''}
${approve ? form('reply.approve', back, hidden('reply_id', row.draft!.reply_id), 'Approve this answer') : ''}
${row.state === 'erased' ? '' : `<details><summary>${row.draft || row.live_reply ? 'Write another answer' : 'Write an answer'}</summary>${form('reply.draft', back, hidden('review_id', row.review_id) + area('text', 'Answer', { value: row.draft?.text, required: true }), 'Save the draft', 'plain')}</details>`}
${row.state === 'approved' ? `<details open><summary>I posted it on the site</summary>${form('reply.record_live', back, `${hidden('review_id', row.review_id)}${hidden('read_by', view.person)}${input('url', 'Address where it can be seen', { type: 'url', max: 2048 })}<div class="pair">${moment('posted_at', 'Posted', view.now)}${moment('read_at', 'Seen live', view.now)}</div>${area('copy', 'Text of the page with the answer', { required: true, max: 200000 })}`, 'Record it live')}</details>` : ''}
${row.state === 'new' ? `<details><summary>No answer needed</summary>${form('review.close', back, hidden('review_id', row.review_id) + input('reason', 'Why', { required: true }), 'Close', 'plain')}</details>` : ''}</li>`
}

export function reviewsPage(view: View, rows: ReviewLine[], listings: Listing[]) {
  const filter = view.url.searchParams.get('state'), shown = filter ? rows.filter(row => row.state === filter) : rows, back = '/app/reviews'
  const count = (state: ReviewState) => rows.filter(row => row.state === state).length
  const pages = listings.filter(row => row.state === 'found').map(row => [row.id, row.site_name] as [string, string])
  return page(view, 'Reviews', 'Reviews', 'What people wrote, each review once. An answer goes on the site only after a person approves its words here.', `<div class="two"><section class="card">${rows.length ? `<div class="row" style="margin-bottom:12px">${[`<a href="${back}">All ${rows.length}</a>`, ...(Object.keys(states) as ReviewState[]).filter(count).map(state => `<a href="${back}?state=${state}">${count(state)} ${states[state][0]}</a>`)].join('<span class="soft">·</span>')}</div>` : ''}
${shown.length ? `<ul class="list">${shown.slice(0, 200).map(row => review(row, view)).join('')}</ul>` : `<p class="empty">${filter ? 'No review is in this state.' : 'No review is on record.'}</p>`}</section>
<div class="stack">${pages.length ? `<section class="card"><h2>Add a review</h2><p class="soft">Copy it from the site, word for word.</p>${form('review.record', back, `${select('listing_id', 'Listing', pages)}${hidden('read_by', view.person)}${moment('read_at', 'Read', view.now)}${area('copy', 'Text of the page', { required: true, max: 200000 })}<div class="pair">${input('review_reviewer', 'Name shown', { max: 200 })}${input('review_rating', 'Rating', { attributes: 'inputmode="decimal"' })}</div>${area('review_text', 'The review', { max: 20000 })}${input('review_posted_at', 'Date shown, if any', { type: 'date' })}${area('review_owner_reply', 'Answer already on the page, if any', { max: 20000 })}`, 'Add the review')}</section>
<section class="card"><h2>Import a file</h2>${form('review.import', back, `${select('listing_id', 'Listing', pages)}${select('format', 'Format', [['csv', 'CSV with headings'], ['google_json', 'Google reviews list (JSON)']])}${area('data', 'Contents of the file', { required: true, max: 700000 })}<div class="pair">${input('source', 'Where it came from', { required: true, max: 300 })}${moment('exported_at', 'Made', view.now)}</div>`, 'Import')}</section>` : '<section class="card"><p>Add a listing first. Each review belongs to one.</p><p><a href="/app/listings">Go to listings</a></p></section>'}</div></div>`)
}
