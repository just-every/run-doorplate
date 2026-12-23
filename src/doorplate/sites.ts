import type { Field } from './facts.ts'
import { Invalid } from './model.ts'

export type Asking = 'allowed' | 'forbidden' | 'no_rule_found' | 'unclear'
interface Site {
  name: string
  also?: string[]
  /** Where its own rules live. A saved note must come from here. */
  hosts: string[]
  /** Where its links for writing a review lead, besides those. */
  links?: RegExp
  how: string
  /** Facts this kind of site has no place for. */
  lacks?: Field[]
  note: { asking: Asking; note: string; source: string }
}

/** The day the starter notes were gathered. They come from search summaries. Nobody read the pages. */
export const starterGathered = '2026-12-22'
export const starterBasis = 'Starter note shipped with Doorplate. It was gathered on 2026-12-22 from search summaries, and nobody read the page itself. Read the page and save your own note before you rely on it.'

const local: Field[] = ['address', 'service_area', 'hours']

export const sites: Record<string, Site> = {
  google: {
    name: 'Google Business Profile', also: ['google business', 'google maps', 'google my business'],
    hosts: ['google.com'], links: /(^|\.)(google\.[a-z]{2,3}(\.[a-z]{2})?|g\.page|goo\.gl|g\.co)$/,
    how: 'The owner signs in to the Google account that manages the profile, finds the business on Google Search or Maps and chooses Edit profile. Anyone can use Suggest an edit on Maps when nobody has claimed it.',
    note: {
      asking: 'allowed',
      note: 'Asking customers for honest reviews is allowed, for example with a link. Rewards for posting, changing or removing a review are not. Neither is discouraging negative reviews, asking only for positive ones, pressing people while they are at the premises or asking for particular words.',
      source: 'https://support.google.com/contributionpolicy/answer/7400114',
    },
  },
  yelp: {
    name: 'Yelp', hosts: ['yelp.com', 'yelp-support.com', 'yelp.co.uk'],
    how: 'The owner signs in to Yelp for Business and opens Business Information. An unclaimed page has a Claim link and an Edit link.',
    note: {
      asking: 'forbidden',
      note: 'Yelp tells businesses not to ask anyone for a review: not customers, mailing list subscribers, friends or family. Reviews it thinks were asked for may be left out of the rating.',
      source: 'https://www.yelp-support.com/article/Don-t-Ask-for-Reviews',
    },
  },
  nextdoor: {
    name: 'Nextdoor', hosts: ['nextdoor.com', 'nextdoor.co.uk'],
    how: 'The owner signs in to the Nextdoor business page and edits the business details.',
    note: {
      asking: 'allowed',
      note: 'Nextdoor encourages businesses to share their page link and ask neighbours for a recommendation. No official text about rewards was found, so offer none.',
      source: 'https://business.nextdoor.com/en-us/blog/small-business-guide-to-getting-nextdoor-recommendations',
    },
  },
  g2: {
    name: 'G2', also: ['g2 crowd'], hosts: ['g2.com'], lacks: local,
    how: 'The product owner signs in to the G2 seller area and edits the product profile.',
    note: {
      asking: 'allowed',
      note: 'Asking is allowed when the whole customer base is asked. G2 can remove reviews when only happy customers were asked. G2 itself permits some rewards. Doorplate never offers one.',
      source: 'https://legal.g2.com/community-guidelines',
    },
  },
  capterra: {
    name: 'Capterra', also: ['gartner digital markets', 'software advice', 'getapp'], hosts: ['capterra.com', 'gartner.com', 'gartnerdigitalmarkets.com'], lacks: local,
    how: 'The product owner signs in to the Gartner Digital Markets vendor portal and edits the product listing.',
    note: {
      asking: 'allowed',
      note: 'Vendors may invite customers to write a review. Any reward must be the same for everyone whatever they write. Doorplate never offers one.',
      source: 'https://www.capterra.com/legal/community-guidelines/',
    },
  },
}

export interface SiteName { site: string; name: string }

/** "Google Maps" and "google" are one site. Any other name becomes its own site. */
export function siteOf(value: unknown): SiteName {
  const said = String(value ?? '').trim()
  const plain = said.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  for (const [site, known] of Object.entries(sites)) {
    if ([site, known.name.toLowerCase(), ...known.also ?? []].includes(plain)) return { site, name: known.name }
  }
  const site = plain.normalize('NFKD').replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-').slice(0, 60)
  if (!site) throw new Invalid('Name the site, for example google, yelp or the name of a trade directory.')
  return { site, name: said }
}

const within = (host: string, known: string) => host === known || host.endsWith('.' + known)
const hostOf = (address: string) => new URL(address).hostname.toLowerCase().replace(/^www\./, '')

/** Whether an address belongs to the site. A page of the company's own in between can send unhappy customers elsewhere. */
export function onSite(listing: { site: string; url: string | null }, address: string) {
  const host = hostOf(address), known = sites[listing.site], own = listing.url && hostOf(listing.url)
  return !!known?.hosts.some(value => within(host, value)) || !!known?.links?.test(host) || !!own && (within(host, own) || within(own, host))
}

export const siteName = (site: string, saved?: string | null) => sites[site]?.name ?? saved ?? site

/** Google Business Profile is the name of the owner's tool. A customer knows the site as Google. */
export const nameForCustomers = (site: string, saved: string) => site === 'google' ? 'Google' : siteName(site, saved)

export const howToEdit = (site: string) => sites[site]?.how ??
  'The owner signs in to the listing and edits the business details. If nobody has claimed it, look for a claim or suggest an edit link on the page.'
