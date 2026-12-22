import { type Context, type Input, Invalid, daysBetween, instant, squash, text, webAddress } from './model.ts'
import { type Asking, siteName, siteOf, sites, starterBasis, starterGathered } from './sites.ts'
import { write } from './write.ts'

/** What Doorplate never does. These are rules with a reason, not settings. */
export const rules = [
  { id: 'ask_everyone', rule: 'Every customer is asked in the same words. Nobody is left out, or sent somewhere else, because they may be unhappy.',
    reason: 'Reviews from chosen customers mislead buyers. Google and G2 remove them, and consumer law in several countries treats them as deceptive.' },
  { id: 'no_reward', rule: 'Nothing is offered or given for a review, for changing one or for taking one down.',
    reason: 'A paid review is an advertisement that pretends not to be one. Most sites remove it and may mark the listing.' },
  { id: 'no_ghostwriting', rule: 'Doorplate never writes a review, suggests its words or posts as a customer.',
    reason: 'Only the customer knows what happened. A review by anyone else is false.' },
  { id: 'ask_once', rule: 'One request and at most one follow-up for each job. An opt-out is final.',
    reason: 'Asking again and again is pressure, and people who said stop must be left alone.' },
  { id: 'show_it', rule: 'A listing, a correction, a sent request or a live reply is recorded only with its evidence.',
    reason: 'The owner makes decisions from this record. A guess that looks like a fact costs more than a gap.' },
] as const

export interface SiteNote {
  site: string
  name: string
  asking: Asking | 'unknown'
  note: string
  quote: string | null
  source_url: string | null
  read_at: string | null
  basis: 'saved' | 'starter' | 'none'
  /** The day a starter note was put together. Nobody read the page for it, so its read_at is null. */
  gathered_on?: string
  advice?: string
}

/** Rules pages change. After this many days the agent is told to read the page again. */
const oldAfter = 180

export async function siteNote(ctx: Context, site: string, name?: string | null): Promise<SiteNote> {
  const saved = await ctx.db.prepare(`SELECT asking, note, quote, source_url, read_at FROM doorplate_site_notes
    WHERE site=? ORDER BY read_at DESC, id DESC LIMIT 1`).bind(site)
    .first<{ asking: Asking; note: string; quote: string; source_url: string; read_at: string }>()
  const starter = sites[site]?.note
  const base = { site, name: siteName(site, name) }
  if (saved) return { ...base, ...saved, basis: 'saved',
    ...(daysBetween(saved.read_at, ctx.now) > oldAfter ? { advice: 'This note is more than six months old. Read the page again and save a new note.' } : {}) }
  if (starter) return { ...base, asking: starter.asking, note: starter.note, quote: null, source_url: starter.source,
    read_at: null, basis: 'starter', gathered_on: starterGathered, advice: starterBasis }
  return { ...base, asking: 'unknown', note: 'Nobody has recorded what this site says about asking for reviews.', quote: null,
    source_url: null, read_at: null, basis: 'none', advice: 'Read the site\'s own rules and save a note with doorplate.rules.save before you prepare a request for it.' }
}

export async function readRules(ctx: Context, input: Input) {
  const listed = (await ctx.db.prepare('SELECT DISTINCT site, site_name AS name FROM doorplate_listings ORDER BY site').all<{ site: string; name: string }>()).results
  const noted = (await ctx.db.prepare('SELECT DISTINCT site FROM doorplate_site_notes').all<{ site: string }>()).results
  const wanted = input.site === undefined
    ? [...new Set([...Object.keys(sites), ...listed.map(row => row.site), ...noted.map(row => row.site)])]
    : [siteOf(input.site).site]
  return { rules, sites: await Promise.all(wanted.map(site => siteNote(ctx, site, listed.find(row => row.site === site)?.name))) }
}

export async function saveRule(ctx: Context, input: Input) {
  const { site, name } = siteOf(input.site)
  const source = webAddress(input.source_url, 'source_url')
  const hosts = sites[site]?.hosts, host = new URL(source).hostname.toLowerCase()
  if (hosts && !hosts.some(known => host === known || host.endsWith('.' + known))) {
    throw new Invalid(`A note about ${name} must come from ${name} itself (${hosts.join(', ')}). ${host} is another site.`, 'evidence_missing')
  }
  const quote = text(input, 'quote')!
  if (squash(quote).split(' ').length < 4) throw new Invalid('quote must be the site\'s own sentence about reviews, or for no_rule_found the heading and opening words of the page you searched.', 'evidence_missing')
  await write(ctx, ctx.db.prepare(`INSERT INTO doorplate_site_notes (site, asking, note, quote, source_url, read_at, recorded_by, recorded_at)
    VALUES (?,?,?,?,?,?,?,?)`).bind(site, input.asking, text(input, 'note'), quote, source, instant(ctx, input, 'read_at'), ctx.actor, ctx.now))
  return siteNote(ctx, site, name)
}

/** The same line for everyone. The words a request may not carry, with the rule each breaks. */
const reward = /\b(discounts?|vouchers?|coupons?|gift ?cards?|gifts?|rewards?|prizes?|raffles?|prize draws?|complimentary|cash|refunds?|credits?|freebies?|entered into)\b|\d ?% ?off|[$£€] ?\d|\b(a|get|for|your|one) free\b|\bfree of charge\b|\bon the house\b|\b(in|into|enter\w*|win\w*)\b[^.!?]{0,20}\bdraws?\b|\boffer\w*\b[^.!?]{0,20}\bfree\b/i
const barred: Array<[RegExp, string]> = [
  [reward, 'It offers something. Nothing may be offered for a review (no_reward).'],
  [/\b(5|five|4|four)[- ]?stars?\b|[★⭐]|\b(good|great|positive|nice|glowing|excellent|favou?rable|top)\b[\w ]{0,20}\b(reviews?|ratings?|feedback)\b|\b(kind|nice|good|lovely|positive) words?\b|\b(tell|let) (people|others|everyone|your friends|the world)\b/i,
    'It asks for a good review. Ask only for an honest one (ask_everyone).'],
  [/\bif (you|you're|you are|you were|we|anything|something)\b[^.!?]{0,60}\b(happy|pleased|satisfied|glad|enjoyed|liked|loved|unhappy|dissatisfied|disappointed|problem|wrong|not (right|good|perfect)|n't (right|good|perfect))\b|\bonly\b[^.!?]{0,30}\bif\b|\bif (we|it|all|everything)\b[^.!?]{0,20}\b(well|good|great|right|perfect)\b|\b(contact|call|ring|tell|email|text|talk to|speak to|come to) (us|me) first\b|\b(unhappy|dissatisfied|disappointed|not happy|complaint)\b|\b(before|instead of|rather than)\b[^.!?]{0,30}\b(review|posting|leaving)/i,
    'It treats happy and unhappy customers differently. Everyone gets the same request (ask_everyone).'],
  [/\b(mention|please say|write that|be sure to|make sure to|for example,? (say|write))\b/i,
    'It suggests what to write. The words must be the customer\'s own (no_ghostwriting).'],
]

export function checkPersonalLine(line: string) {
  if (/https?:|www\./i.test(line)) throw new Invalid('personal_line may not carry a link. The request already has the review link and the opt-out link.', 'rule_refused')
  const broken = barred.find(([pattern]) => pattern.test(line))
  if (broken) throw new Invalid(`This personal_line cannot go in a review request. ${broken[1]}`, 'rule_refused',
    'Leave personal_line out, or use it only to name the work, for example "It was a pleasure to sweep the two flues at the mill house."')
}

/** A reply may tell of a refund. It may not tie one to what the reviewer writes. */
export function checkReply(reply: string) {
  const tied = /\b(in return|in exchange|if you|once you|when you|and we('ll| will))\b[^.!?]*\b(chang\w*|updat\w*|remov\w*|delet\w*|reconsider\w*|revis\w*|review|rating|stars?)\b/i
  const asks = /\b(chang|updat|edit|amend|rais|increas|improv|remov|delet|reconsider|revis)\w*\b[^.!?]{0,40}\b(reviews?|ratings?|stars?|feedback)\b|\btak(e|ing)\b[^.!?]{0,30}\bdown\b/i
  if (reward.test(reply) && (tied.test(reply) || asks.test(reply))) {
    throw new Invalid('This reply offers something in return for a review or a change to one (no_reward).', 'rule_refused',
      'Answer what the reviewer wrote. Settle any refund privately, whatever they decide to write.')
  }
}
