import type { RunData } from '../../base/run-site'
import { documentPage, foot, header, launch } from '../shell'
import { styles } from './styles'

const line = 'Doorplate keeps your business facts, shows where each public listing is wrong, prepares one honest request for every customer and keeps each answer with its proof.'

const jobs = [
  ['Facts', 'One record of what is true', 'Keep one confirmed record of your business facts: name, phone, hours, area, services. Each has its source and the person who confirmed it.'],
  ['Listings', 'The costliest mistake first', 'See where each listing is wrong, costliest first, with the exact correction and where to make it. It counts as fixed only when someone reads it live.'],
  ['Requests', 'Everyone is asked, once', 'Ask every customer once, in the same honest words, with an opt-out that is final. No rewards, and nobody is left out because they may be unhappy.'],
  ['Reviews', 'Each review once, with your answer', 'Collect each review once and answer it with your approval. An answer is live only with its address and a copy.'],
  ['Numbers', 'What moves, site by site', 'See rating, number, answer time and enquiries by site and month. What nobody counted stays unknown.'],
]

const example = `<figure class="example"><div class="sheet"><div class="top"><b>Phone on Google Business Profile</b><span class="tag">to correct</span></div>
<p>A buyer who calls this number does not reach the company.</p>
<div class="swap"><div class="is"><small>The listing says</small>01632 960 199</div><div class="be"><small>It should say</small>01632 960 144</div></div>
<p class="proof">Confirmed by the owner on 2 March. Seen on the page on 4 March, copy kept.</p></div>
<div class="sheet note"><p>“Would you write a review of us? Please say what you honestly think, <b>good or bad</b>.”</p><p class="proof">Asked once. Sent, with proof.</p></div>
<figcaption>An example with an invented chimney sweep.</figcaption></figure>`

export function homeHtml(run: RunData) {
  return documentPage('Right wherever people look you up', line, `${header(true)}<main>
<section class="hero"><div><h1>Be right wherever people look you up.</h1><p>${line}</p><div class="go">${launch}<a href="/docs">Read the docs</a></div><p class="fine">Free and open source. It works without connecting any listing site.</p></div>${example}</section>
<section class="jobs">${jobs.map(([name, title, text]) => `<div><h3>${name}</h3><div><h2>${title}</h2><p>${text}</p></div></div>`).join('')}</section>
<section class="agent"><h2>Made for an agent to run</h2><p>Your agent reads the public pages, or you paste them. It records what they say, prepares each request and drafts each answer. You approve what is said in your name.</p><p>Doorplate sends no message and posts nothing by itself. A Google Business Profile connection is not in this version.</p><p><a href="/docs/agents">How an agent works with it</a></p></section></main>${foot}`, styles)
}
