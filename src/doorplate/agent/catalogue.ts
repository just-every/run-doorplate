import type { ClassAndFacts, JsonSchemaObject } from '../../modules/agent-door/index.ts'
import type { CommandName } from '../commands.ts'
import { STOP_CALLS, STOP_SCOPES } from '../stops/company-stops.ts'

export type Role = 'editor' | 'owner'
type Area = 'workspace' | 'rules' | 'facts' | 'listings' | 'requests' | 'people' | 'reviews' | 'numbers'

const standard: ClassAndFacts = { class: 'standard', facts: { measure: 1 } }
const sensitive = (kind: string): ClassAndFacts => ({ class: 'sensitive', facts: { measure: 1, kind } })
const destructive: ClassAndFacts = { class: 'destructive', facts: { measure: 1 } }

/** Every tool of the company has these two calls in the same words and under the same scopes. */
const told = ({ title, description, output }: { title: string; description: string; output: object }) => ({ title, description, output: output as JsonSchemaObject })

/** `imports` marks a call that brings records in from a file. In a paired installation the owner can turn those off at /agents. Taking stops is never turned off. */
interface Entry { title: string; area: Area; scope?: string; output?: JsonSchemaObject; reads?: true; imports?: true; role?: Role; classes: ClassAndFacts[]; clauses: string[]; description: string }

export const catalogue: Record<CommandName, Entry> = {
  'workspace.read': { title: 'See what needs doing', area: 'workspace', reads: true, classes: [standard], clauses: ['DOORPLATE-AGENT-001'],
    description: 'Start here. What is on record for the company and what to do next, most useful first, each with the tool to use. With since, also what came since that day, for the owner\'s weekly report: reviews, rating and number on each page, jobs, requests sent. Shows no contact details.' },
  'rules.read': { title: 'Read the rules', area: 'rules', reads: true, classes: [standard], clauses: ['RULE-001'],
    description: 'Read this before you prepare a review request. The rules Doorplate never breaks, with the reason for each, and for every site a dated note with its source on whether a business may ask for reviews.' },
  'rules.save': { title: 'Save a site note', area: 'rules', classes: [standard], clauses: ['RULE-001'],
    description: 'Save what a site\'s own rules say about asking for reviews, after you read the page. The newest note decides whether a request can be prepared for that site.' },
  'fact.read': { title: 'Read the business facts', area: 'facts', reads: true, classes: [standard], clauses: ['FACT-001'],
    description: 'The current business facts with their source and who confirmed them in the app, and which are unknown. said_to_be_confirmed is what an agent was told and no confirmation. With field, its earlier versions too.' },
  'fact.save': { title: 'Save business facts', area: 'facts', classes: [standard], clauses: ['FACT-001'],
    description: 'Save one or more business facts from one source. A new value replaces the old one, which stays in the history. Say who told you they are right and when, and only if someone did. Copying a listing is not a confirmation, and only a signed-in person can confirm a fact, under Facts in the app. time_zone is where the company works, so that dates are its own days.' },
  'listing.read': { title: 'Read listings', area: 'listings', reads: true, classes: [standard], clauses: ['LIST-001'],
    description: 'All listings with address, ownership, last reading, rating and number of reviews. With listing_id, what it says and its readings. With reading_id, the full copy.' },
  'listing.save': { title: 'Save a listing', area: 'listings', classes: [standard], clauses: ['LIST-001'],
    description: 'Record where the company is listed, or that you searched a site and it is not there (not_found:true). Needs evidence. Add review_url, the page where a customer writes a review, before you prepare requests.' },
  'listing.record_reading': { title: 'Record what a listing says', area: 'listings', classes: [standard], clauses: ['LIST-001'],
    description: 'Record a public page that you or a person read: address, time, a copy of its text, and each value exactly as the page shows it. Doorplate opens no page itself. Every value must occur in the copy. Then use doorplate.listing.compare.' },
  'listing.compare': { title: 'Compare listings with the facts', area: 'listings', reads: true, classes: [standard], clauses: ['LIST-002'],
    description: 'Every difference between the listings and the facts, costliest first: what the listing says, what it should say, the exact correction, where to make it, why it matters and who confirmed the fact. Also what nobody has read or checked yet.' },
  'correction.record': { title: 'Record a submitted correction', area: 'listings', classes: [standard], clauses: ['LIST-002'],
    description: 'Record that a correction was entered on the site, with evidence. It counts as fixed only when a later reading shows it.' },
  'job.record': { title: 'Record a finished job', area: 'requests', classes: [standard, sensitive('customer contact')], clauses: ['ASK-001'],
    description: 'Record every finished job or good moment once, with the company\'s own number and the customer\'s contact. Record all of them, not only those that went well. The same number again corrects the job until a request went out. What a correction leaves out stays as it is.' },
  'job.skip': { title: 'Mark a job as not to be asked', area: 'requests', classes: [standard], clauses: ['ASK-001'],
    description: 'Say why a job is not asked. The reasons are fixed. A customer who may be unhappy is not a reason: everyone is asked.' },
  'request.list': { title: 'List jobs and their requests', area: 'requests', reads: true, classes: [standard], clauses: ['ASK-001'],
    description: 'Every job with where it stands: not asked, prepared, sent, follow-up due, finished, reviewed, skipped or opted out. No contact details.' },
  'request.prepare': { title: 'Prepare a review request', area: 'requests', classes: [standard, sensitive('customer contact')], clauses: ['RULE-001', 'ASK-001', 'ASK-002'],
    description: 'Prepare the one honest request for a job, in the same words for everyone. With follow_up:true, the one follow-up, from five days after proof of the first. Read doorplate.rules.read first. Sends nothing. Refused where the site forbids asking or the person opted out.' },
  'request.read': { title: 'Read a request to send it', area: 'requests', reads: true, classes: [sensitive('customer contact')], clauses: ['ASK-001', 'ASK-002'],
    description: 'The text, the customer\'s contact and may_send, checked at this moment. Read it right before you send. If may_send is false, do not send.' },
  'request.record': { title: 'Record what happened to a request', area: 'requests', classes: [standard], clauses: ['ASK-001', 'ASK-002'],
    description: 'Record that a request was sent, handed over or not sent, with when, by whom and the proof. Prepared never counts as sent.' },
  'optout.record': { title: 'Record an opt-out', area: 'people', classes: [standard, sensitive('customer contact')], clauses: ['ASK-002'],
    description: 'A customer said they want no more messages. Final for this person on every job. No tool undoes it.' },
  'stops.read': { ...told(STOP_CALLS.read), area: 'people', scope: STOP_SCOPES.read, reads: true, classes: [standard], clauses: ['ASK-002'] },
  'stops.take': { ...told(STOP_CALLS.take), area: 'people', scope: STOP_SCOPES.take, classes: [standard], clauses: ['ASK-002'] },
  'person.erase': { title: 'Erase a person', area: 'people', role: 'owner', classes: [destructive, sensitive('customer contact')], clauses: ['ASK-002'],
    description: 'Remove a person\'s name, contact, reviews, what was done for them, their part of every saved copy and calls about them that wait for approval. Name them by contact, job, request or review. Keeps a one-way mark so they are never asked again. The answer names reviews that may be theirs too. Cannot be undone.' },
  'review.record': { title: 'Record reviews from a page', area: 'reviews', classes: [standard], clauses: ['REVIEW-001'],
    description: 'Record the reviews on a page that you or a person read, with a copy of its text. Each review is kept once, however often you record it. An edited review keeps its earlier version. Returns which are new.' },
  'review.import': { title: 'Import reviews from a file', area: 'reviews', imports: true, classes: [standard], clauses: ['REVIEW-001'],
    description: 'Import reviews from a CSV file or a saved Google Business Profile reviews list (google_json). Reviews already on record are recognised. Rows that cannot be read are returned with the reason.' },
  'review.read': { title: 'Read reviews', area: 'reviews', reads: true, classes: [standard], clauses: ['REVIEW-001', 'REPLY-001'],
    description: 'Reviews with their state, draft and live answer, newest first. state:"new" shows those nobody has dealt with. With review_id, its earlier versions too.' },
  'review.match': { title: 'Connect a review with a job', area: 'reviews', classes: [standard], clauses: ['REVIEW-001', 'ASK-001'],
    description: 'Say which job a review is about, when name and date make it clear. That customer is then not asked again for it. Leave it unmatched if you are not sure.' },
  'review.close': { title: 'Close a review without an answer', area: 'reviews', classes: [standard], clauses: ['REVIEW-001'],
    description: 'Mark a review as needing no answer, with the reason. It opens again if the reviewer changes it.' },
  'reply.draft': { title: 'Draft an answer to a review', area: 'reviews', classes: [standard], clauses: ['REPLY-001'],
    description: 'Save an answer for a person to approve in the app. A new draft replaces the last one and needs approval again.' },
  'reply.record_live': { title: 'Record that an answer is live', area: 'reviews', classes: [standard], clauses: ['REPLY-001'],
    description: 'After an approved answer was posted on the site, record the address, the time and a copy of the page that contains it. Without that copy it is not live.' },
  'enquiry.record': { title: 'Record enquiries', area: 'numbers', classes: [standard], clauses: ['NUM-001'],
    description: 'Record how many enquiries came from a site in a month, with where the number comes from. Record 0 only if someone counted and found none. A later number replaces the earlier one.' },
  'number.read': { title: 'See how the numbers move', area: 'numbers', reads: true, classes: [standard], clauses: ['NUM-001'],
    description: 'Rating, number of reviews, answer time and enquiries by site and month, with the change from the month before. null means unknown, never zero, and the reason is given.' },
  'connection.read': { title: 'See connections', area: 'workspace', reads: true, classes: [standard], clauses: ['ASK-003', 'CONNECT-001'],
    description: 'Whether finished jobs arrive by themselves from the company\'s job tool, and what the owner does to connect it. Which listing providers are connected (none in this version) and what Google Business Profile would need.' },
}
