import type { JsonSchema, JsonSchemaObject } from '../../modules/agent-door/index.ts'
import type { CommandName } from '../commands.ts'
import { fields, weekdays } from '../facts.ts'
import { STOP_CALLS } from '../stops/company-stops.ts'

const visible = '^(?=[\\s\\S]*\\S)[^\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]*$'
const text = (maxLength: number, description?: string) => ({ type: 'string', maxLength, pattern: visible, ...(description ? { description } : {}) })
const line = (maxLength: number, description?: string) => ({ type: 'string', maxLength, pattern: '^(?=.*\\S)[^\\u0000-\\u001f\\u007f]*$', ...(description ? { description } : {}) })
const id = (kind: string, description?: string) => ({ type: 'string', pattern: `^${kind}-[0-9a-f-]{36}$`, ...(description ? { description } : {}) })
const moment = (description: string) => ({ type: 'string', format: 'date-time', maxLength: 40, description })
const dayOrMoment = (description: string) => ({ anyOf: [{ type: 'string', format: 'date', maxLength: 10 }, { type: 'string', format: 'date-time', maxLength: 40 }], description })
const url = (description: string) => ({ type: 'string', maxLength: 2048, pattern: '^[Hh][Tt][Tt][Pp][Ss]?://\\S+$', description })
const limit = (maximum: number) => ({ type: 'integer', minimum: 1, maximum })

/** Everything is optional unless it is named in `required`. */
function closed(required: string[], properties: Record<string, JsonSchema>): JsonSchemaObject {
  return { type: 'object', properties, required, additionalProperties: false }
}

const hours = { type: 'object', additionalProperties: false, minProperties: 1,
  properties: Object.fromEntries(weekdays.map(day => [day, { type: 'array', maxItems: 4, items: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]-(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' } }])),
  description: 'By day: {"mon":["08:00-17:30"],"sat":[]}. An empty list means closed. Leave out a day nobody knows.' }
const values = {
  name: line(200), phone: line(60), website: url('The company\'s own site.'), address: text(500), service_area: text(500, 'Towns, postcodes or a radius, separated by commas.'),
  hours, category: line(200), services: { type: 'array', minItems: 1, maxItems: 60, uniqueItems: true, items: line(200) }, links: { type: 'array', minItems: 1, maxItems: 20, uniqueItems: true, items: url('A public page such as a booking page.') },
}
const shown = { ...values, website: { ...line(2048), description: 'As the page shows it, for example ashby.example.' }, links: { type: 'array', minItems: 1, maxItems: 20, items: line(2048) } }
const fieldList = { type: 'array', minItems: 1, uniqueItems: true, items: { enum: [...fields] } }
const site = line(80, 'google, yelp, nextdoor, g2, capterra, or the name of any other site or directory.')
const copy = { type: 'string', minLength: 1, maxLength: 200_000, description: 'The text of the public page as read, word for word. Leave out nothing you rely on. Write link targets and star pictures as you saw them.' }
const readBy = line(120, 'Who read the page: your name as an agent, or the person who pasted it.')
const evidence = (description: string) => text(1000, description)
const rating = { type: 'number', minimum: 0, maximum: 10, description: 'The average rating the page shows.' }
const reviewCount = { type: 'integer', minimum: 0, maximum: 10_000_000, description: 'The number of reviews the page shows.' }

export const schemas: Record<CommandName, JsonSchemaObject> = {
  'workspace.read': closed([], { since: dayOrMoment('For a report: also give what came and what was done since then. Give the time of the last report. A day counts from its beginning.') }),
  'rules.read': closed([], { site }),
  'rules.save': closed(['site', 'asking', 'note', 'quote', 'source_url', 'read_at'], {
    site, asking: { enum: ['allowed', 'forbidden', 'no_rule_found', 'unclear'], description: 'May a business ask its customers for a review on this site? no_rule_found: you searched the site\'s rules and they say nothing.' },
    note: text(2000, 'What the site says about asking, rewards and replies, in your own words.'), quote: text(2000, 'The site\'s own sentence, word for word.'),
    source_url: url('The page of the site itself.'), read_at: moment('When you read it.') }),
  'fact.read': closed([], { field: { enum: [...fields], description: 'One fact with its earlier versions.' } }),
  'fact.save': closed(['source'], { ...values,
    time_zone: line(100, 'Where the company works, as an IANA name such as Australia/Melbourne. Dates for customers and the owner are that zone\'s days. Ask, never guess. Kept as a setting with who saved it, without source and confirmation.'),
    not_published: { ...fieldList, description: 'Facts the company does not want shown, for example ["address"] when it works from a home.' },
    source: text(500, 'Where these values come from, for example "Owner, by phone" or the company\'s own contact page.'),
    confirmed_by: line(120, 'The person of the company who told you they are right. Leave out if nobody has. It is kept as what you were told: the fact counts as confirmed once that person confirms it in the app.'), confirmed_at: moment('When that person confirmed them.') }),
  'listing.read': closed([], { listing_id: id('listing', 'One listing with what it says and all its readings.'), reading_id: id('reading', 'One reading with its full copy.') }),
  'listing.save': closed(['evidence', 'seen_at'], { site, listing_id: id('listing', 'Correct a listing on record.'), url: url('The public address of the listing.'),
    not_found: { const: true, description: 'You searched the site and the company is not there.' },
    review_url: url('The page where a customer writes a review. Requests carry this link.'),
    ownership: { enum: ['claimed', 'unclaimed', 'unknown'], description: 'claimed only if the page or the owner\'s account shows it.' },
    evidence: evidence('What shows this: what the page displayed, or what you searched for and where.'), seen_at: moment('When you saw it.') }),
  'listing.record_reading': closed(['listing_id', 'read_at', 'read_by', 'copy'], { listing_id: id('listing'), url: url('The page read, if it is not the address on record.'), read_at: moment('When the page was read.'), read_by: readBy, copy, ...shown,
    hours_text: text(2000, 'The lines of the page that show the hours, word for word. Required with hours.'),
    not_shown: { ...fieldList, description: 'What you looked for and the page does not show. Leave out what this kind of site has no place for.' }, rating, review_count: reviewCount }),
  'listing.compare': closed([], { listing_id: id('listing') }),
  'correction.record': closed(['listing_id', 'field', 'entered', 'submitted_at', 'submitted_by', 'evidence'], { listing_id: id('listing'), field: { enum: [...fields, 'listing'] },
    entered: text(2000, 'What was entered on the site.'), submitted_at: moment('When it was submitted.'), submitted_by: line(120), evidence: evidence('What shows it was submitted, such as the site\'s confirmation.') }),
  'job.record': closed(['ref', 'finished_on'], { ref: line(120, 'The company\'s own number for the job, invoice, order or case.'),
    kind: { enum: ['finished_job', 'good_moment'], description: 'A finished job, or a moment such as a solved support case or a renewal.' }, finished_on: dayOrMoment('The day it finished or happened.'),
    what: text(500, 'What was done. Not a guess at how the customer felt.'), name: line(120, 'How to address the customer.'), email: { type: 'string', format: 'email', maxLength: 320 }, phone: line(60),
    another_job: { const: true, description: 'Only when the same customer really had a second job on the same day.' } }),
  'job.skip': closed(['reason'], { job_id: id('job'), ref: line(120), reason: { enum: ['no_contact', 'no_site_allows_asking', 'job_cancelled', 'not_a_customer', 'too_long_ago', 'asked_for_another_job'], description: 'asked_for_another_job: this customer was asked already, about another job or by another tool such as the job tool.' } }),
  'request.list': closed([], { state: { enum: ['not_asked', 'to_send', 'waiting', 'follow_up_due', 'finished', 'reviewed', 'skipped', 'opted_out', 'erased'] }, limit: limit(500) }),
  'request.prepare': closed([], { job_id: id('job'), ref: line(120, 'The company\'s own number for the job.'), site: line(80, 'Which site to ask for. Needed only when several allow asking.'), listing_id: id('listing'),
    personal_line: line(200, 'Optional. One sentence that names the work. No praise, reward, link or hint at what to write.'), follow_up: { const: true, description: 'Prepare the one follow-up.' } }),
  'request.read': closed(['request_id'], { request_id: id('request') }),
  'request.record': closed(['request_id', 'outcome', 'at', 'by', 'evidence'], { request_id: id('request'),
    outcome: { enum: ['sent', 'handed_over', 'not_sent'], description: 'sent: it left by mail or text message. handed_over: the customer was given it in person. Taken by the owner to send later is neither: record it when it has gone out.' }, at: moment('When it happened.'), by: line(120, 'The mail system or person that did it.'),
    evidence: evidence('What proves it, such as the message id from the mail system, or the owner\'s words.') }),
  'optout.record': closed(['said_at', 'evidence'], { email: { type: 'string', format: 'email', maxLength: 320 }, phone: line(60), request_id: id('request'), job_id: id('job'), said_at: moment('When the person said it.'), evidence: evidence('How the person said it.') }),
  'stops.read': STOP_CALLS.read.input as unknown as JsonSchemaObject,
  'stops.take': STOP_CALLS.take.input as unknown as JsonSchemaObject,
  'person.erase': closed([], { email: { type: 'string', format: 'email', maxLength: 320 }, phone: line(60), request_id: id('request'), job_id: id('job'),
    review_id: id('review', 'A review the person wrote. Use it for a reviewer who is on no job, or together with the job or contact.') }),
  'review.record': closed(['listing_id', 'read_at', 'read_by', 'copy', 'reviews'], { listing_id: id('listing'), url: url('The page read, if it is not the address on record.'), read_at: moment('When the page was read.'), read_by: readBy, copy, rating, review_count: reviewCount,
    reviews: { type: 'array', minItems: 1, maxItems: 50, items: closed([], { reviewer: line(200, 'The name as shown.'), rating: { ...rating, description: 'The rating of this review.' }, text: text(20_000, 'The review, word for word.'),
      posted_at: dayOrMoment('When it was posted, if the page shows a date. Leave out "2 weeks ago".'), url: url('The address of this review.'), site_ref: line(300, 'The site\'s own id of this review.'),
      owner_reply: text(20_000, 'An answer by the company that the page already shows.'), owner_reply_at: dayOrMoment('When that answer was posted, if shown.'), edit_of: id('review', 'This is a changed version of a review on record.') }) } }),
  'review.import': closed(['listing_id', 'format', 'data', 'source', 'exported_at'], { listing_id: id('listing'), format: { enum: ['csv', 'google_json'] }, data: { type: 'string', minLength: 1, maxLength: 700_000 },
    columns: { ...closed([], Object.fromEntries(['reviewer', 'rating', 'text', 'posted_at', 'site_ref', 'url', 'owner_reply', 'owner_reply_at'].map(key => [key, line(200)]))), description: 'Heading of the file for each part, when the headings are unusual: {"text":"Pros and cons"}.' },
    source: line(300, 'Where the file came from.'), exported_at: moment('When the file was made.') }),
  'review.read': closed([], { review_id: id('review'), state: { enum: ['new', 'draft', 'approved', 'answered', 'closed'] }, site, limit: limit(200) }),
  'review.match': closed(['review_id', 'ref'], { review_id: id('review'), ref: line(120, 'The company\'s own number for the job this review is about.') }),
  'review.close': closed(['review_id', 'reason'], { review_id: id('review'), reason: text(500, 'Why it needs no answer.') }),
  'reply.draft': closed(['review_id', 'text'], { review_id: id('review'), text: text(4000, 'The answer in the company\'s name. Thank the person or deal with what went wrong. No private details about the customer.') }),
  'reply.record_live': closed(['review_id', 'read_at', 'read_by', 'copy'], { review_id: id('review'), url: url('The address where the reply can be seen, if it is not the listing\'s.'), read_at: moment('When you saw it live.'), read_by: readBy, copy,
    text: text(4000, 'The words that are live, if they differ from the approved ones.'), posted_at: dayOrMoment('When it was posted. Without it the answer time stays unknown.') }),
  'enquiry.record': closed(['site', 'month', 'number', 'source'], { site, month: { type: 'string', pattern: '^20[0-9]{2}-(0[1-9]|1[0-2])$', description: 'YYYY-MM' }, number: { type: 'integer', minimum: 0, maximum: 10_000_000 },
    source: text(500, 'Where the number comes from, such as "Owner\'s call log" or the site\'s own statistics page.') }),
  'number.read': closed([], { months: limit(24), site }),
  'connection.read': closed([], {}),
}
