import { iconHead } from '../../base/icon-head.ts'
import { dayOf } from '../zone.ts'
import { style } from './style.ts'

export const e = (value: unknown) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')

export interface View {
  /** The installation's own name. */
  brand: string
  owner: boolean
  person: string
  url: URL
  now: string
  newReviews: number
  /** The company's time zone, or null when it is not on record. */
  zone: string | null
}

const tabs = [['Overview', '/app'], ['Facts', '/app/facts'], ['Listings', '/app/listings'], ['Requests', '/app/requests'], ['Reviews', '/app/reviews'], ['Numbers', '/app/numbers'], ['Agents', '/agents']] as const
export type Tab = typeof tabs[number][0]

export function page(view: View, active: Tab, title: string, lead: string, body: string, script = '') {
  const done = view.url.searchParams.has('saved')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} · ${e(view.brand)}</title>${iconHead}<style>${style}</style></head><body>
<a class="skip" href="#main">Skip to the page</a>
<header class="top"><div><a class="logo" href="/app"><img src="/brand/mark.svg" width="32" height="32" alt="">${e(view.brand)}</a>
<nav class="tabs" aria-label="Main">${tabs.map(([name, href]) => `<a href="${href}"${name === active ? ' aria-current="page"' : ''}>${name}${name === 'Reviews' && view.newReviews ? `<span class="badge" aria-label="${view.newReviews} new">${view.newReviews}</span>` : ''}</a>`).join('')}</nav></div></header>
<main id="main" tabindex="-1">${done ? '<p class="note" role="status">Saved.</p>' : ''}<div class="head"><div><h1>${e(title)}</h1>${lead ? `<p>${lead}</p>` : ''}</div></div>${body}</main><script>{const n=document.querySelector('.tabs'),t=n.querySelector('[aria-current]');if(t)n.scrollLeft=t.offsetLeft-n.offsetLeft-60}${script}</script></body></html>`
}

export function problem(brand: string, message: string, next?: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not saved · ${e(brand)}</title>${iconHead}<style>${style}</style></head><body><main id="main" style="max-width:620px">
<div class="card stack"><h1>Not saved</h1><p>${e(message)}</p>${next ? `<p class="soft">${e(next)}</p>` : ''}<p><a href="/app" onclick="if(history.length>1){history.back();return false}">Go back and change it</a></p></div></main></body></html>`
}

/** What an action did, when the page it came from would not show it. */
export function outcome(brand: string, title: string, body: string) {
  return problem(brand, '').replace('<title>Not saved', `<title>${e(title)}`).replace(/<div class="card stack">[\s\S]*<\/div>/, () => `<div class="card stack"><h1>${e(title)}</h1>${body}</div>`)
}

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/**
 * 4 Mar 2026. A day alone is the company's day, and says UTC when the company's zone is not on record.
 * With the time, both are UTC and say so.
 */
export const whenIn = (zone: string | null) => (value: string | null | undefined, time = false) => {
  if (!value) return '<span class="unknown">unknown</span>'
  const timed = time && value.length > 10
  const shown = timed ? value : dayOf(zone, value), date = new Date(shown)
  return `<time datetime="${e(value)}" title="${days[date.getUTCDay()]} ${e(shown)}">${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}${timed ? ` ${value.slice(11, 16)} UTC` : zone || value.length <= 10 ? '' : ' (UTC)'}</time>`
}
export const monthName = (month: string) => `${months[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`
export const unknown = (why = 'unknown') => `<span class="unknown">${e(why)}</span>`
export const pill = (label: string, tone = '') => `<span class="pill ${tone}">${e(label)}</span>`
export const stars = (rating: number | null) => rating === null ? unknown('no rating read') : rating > 5 ? `${rating} of 10` :
  `<span class="stars" style="--part:${rating * 20}%" aria-hidden="true">★★★★★</span> <span>${rating}<span hidden> of 5</span></span>`
export const outside = (url: string, label: string) => `<a href="${e(url)}" rel="noreferrer noopener" target="_blank">${e(label)}</a>`

/** A form that runs one command and comes back to `back`. */
export function form(command: string, back: string, body: string, button: string, tone = '') {
  return `<form class="form" method="post" action="/app/do/${command}"><input type="hidden" name="back" value="${e(back)}">${body}<button class="${tone}">${e(button)}</button></form>`
}
export const hidden = (name: string, value: unknown) => `<input type="hidden" name="${name}" value="${e(value)}">`
interface Options { value?: unknown; type?: string; required?: boolean; help?: string; max?: number; attributes?: string }
export const input = (name: string, label: string, { value, type = 'text', required = false, help, max = 500, attributes = '' }: Options = {}) =>
  `<label>${label}<input name="${name}" type="${type}" value="${e(value)}"${['text', 'email', 'tel', 'url'].includes(type) ? ` maxlength="${max}"` : ''}${required ? ' required' : ''} ${attributes}>${help ? `<small>${help}</small>` : ''}</label>`
export const area = (name: string, label: string, { value, required = false, help, max = 4000, attributes = '' }: Options = {}) =>
  `<label>${label}<textarea name="${name}" maxlength="${max}"${required ? ' required' : ''} ${attributes}>${e(value)}</textarea>${help ? `<small>${help}</small>` : ''}</label>`
export const select = (name: string, label: string, options: Array<[string, string]>, value?: unknown, help?: string) =>
  `<label>${label}<select name="${name}">${options.map(([key, text]) => `<option value="${e(key)}"${key === value ? ' selected' : ''}>${e(text)}</option>`).join('')}</select>${help ? `<small>${help}</small>` : ''}</label>`
export const check = (name: string, label: string, value = 'true') => `<label class="check"><input type="checkbox" name="${name}" value="${e(value)}"><span>${label}</span></label>`
/** Times are entered in UTC and start at the present minute. */
export const moment = (name: string, label: string, now: string) => input(name, `${label} (UTC)`, { type: 'datetime-local', value: now.slice(0, 16), required: true })
