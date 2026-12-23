import { iconHead } from '../../base/icon-head.ts'
import { type Context, Invalid } from '../model.ts'
import { stopByToken } from '../people.ts'
import { e } from './shell.ts'
import { style } from './style.ts'

const respond = (brand: string, title: string, body: string, status = 200) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${e(title)}</title>${iconHead}<style>${style}</style></head><body><main style="max-width:560px"><div class="card stack"><p class="soft">${e(brand)}</p><h1>${e(title)}</h1>${body}</div></main></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } })

/** The link in every request. Mail programs open links by themselves, so only the button counts. */
export async function stopPage(ctx: Context, request: Request, brand: string) {
  const token = new URL(request.url).pathname.slice('/stop/'.length)
  const known = /^[0-9a-f]{32}$/.test(token) ? await stopByToken(ctx, token) : null
  if (!known) return respond(brand, 'This link does not work', '<p>It may have been cut off. Answer the message you received instead and say that you want no more.</p>', 404)
  if (request.method === 'GET' || request.method === 'HEAD') return respond(brand, 'No more messages about reviews?', `<p>We will never ask you for a review again. This cannot be undone.</p><form class="form" method="post"><button>Stop the messages</button></form>
<p class="soft">Or do you want no letters from us at all, about anything? What you order or ask us for still gets its answer.</p><form class="form" method="post" action="?all=1"><button class="plain">Stop all letters</button></form>`)
  if (request.method !== 'POST') throw new Invalid('This page cannot be used that way.')
  const everything = new URL(request.url).searchParams.get('all') === '1'
  const done = await known.stop(everything)
  return respond(brand, 'Done', everything && 'not_handed_on' in done ? '<p>We will not ask you for a review again. Your address was erased here, so this page cannot stop our other letters. If one comes, answer it and say that you want no more.</p>' : everything ? '<p>We will not ask you for a review again, and we will send you no other letters.</p>' : '<p>We will not ask you for a review again.</p>')
}
