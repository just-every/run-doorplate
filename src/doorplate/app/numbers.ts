import type { MonthNumbers, readNumbers } from '../numbers.ts'
import { e, form, input, monthName, type View, page, unknown } from './shell.ts'

const moved = (value: number | null) => value === null ? '' : value === 0 ? ' <small>no change</small>' : ` <small class="${value > 0 ? 'up' : 'down'}">${value > 0 ? '+' : '−'}${Math.abs(value)}</small>`
const cell = (value: number | null, change: number | null = null, unit = '') => `<td class="num">${value === null ? unknown() : `${value}${unit}${moved(change)}`}</td>`

export function numbersPage(view: View, numbers: Awaited<ReturnType<typeof readNumbers>>) {
  const rows: Array<[string, (month: MonthNumbers) => string]> = [
    ['Rating', month => cell(month.rating, month.rating_change)], ['Reviews on the site', month => cell(month.review_count, month.review_count_change)],
    ['Posted that month, on record', month => cell(month.reviews_recorded)], ['Of these, answered', month => month.reviews_recorded === 0 ? '<td class="num">none to answer</td>' : month.reviews_recorded ? `<td class="num">${month.answered} of ${month.reviews_recorded}</td>` : cell(null)],
    ['Days to an answer', month => cell(month.answer_days)], ['Enquiries', month => cell(month.enquiries, month.enquiries_change)],
  ]
  return page(view, 'Numbers', 'Numbers', 'How each site moves from month to month. Unknown means that nobody recorded it. It never means zero.', `<div class="stack">
${numbers.sites.length ? numbers.sites.map(({ months, ...rest }) => ({ ...rest, months: [...months].reverse() })).map(site => `<section class="card"><h2>${e(site.site_name)}</h2>${'caution' in site && site.caution ? `<p class="soft">${e(site.caution)}</p>` : ''}<div class="scroll"><table style="margin-top:14px"><thead><tr><th></th>${site.months.map(month => `<th class="num">${monthName(month.month)}${month.complete ? '' : '<br>so far'}</th>`).join('')}</tr></thead><tbody>${rows.map(([name, show]) => `<tr><th scope="row">${name}</th>${site.months.map(show).join('')}</tr>`).join('')}</tbody></table></div></section>`).join('') : '<section class="card"><p class="empty">No listing is on record, so there is nothing to count.</p></section>'}
<section class="card"><h2>Record enquiries</h2><p class="soft">Enter a number that someone counted. Enter 0 only if someone looked and there was none.</p>${form('enquiry.record', '/app/numbers', `<div class="pair">${input('site', 'Site', { required: true, max: 80, attributes: 'list="sites"' })}<datalist id="sites">${numbers.sites.map(site => `<option value="${e(site.site_name)}">`).join('')}</datalist>${input('month', 'Month', { type: 'month', required: true, value: view.now.slice(0, 7) })}</div><div class="pair">${input('number', 'Enquiries', { type: 'number', required: true, attributes: 'min="0"' })}${input('source', 'Where the number comes from', { required: true })}</div>`, 'Record')}</section></div>`)
}
