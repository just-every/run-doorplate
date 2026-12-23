// The seam for a listing provider. No provider is connected in this version and no
// tool pretends otherwise. A connection reads and posts through this shape and
// hands its reviews to the same records as pasted text and files.
import { jobTool } from './job-tool.ts'
import type { Context } from './model.ts'
import type { Given } from './reviews.ts'
import type { Says } from './listings.ts'

export interface ListingConnection {
  site: string
  /** What the provider holds for the profile the owner chose. */
  readListing(): Promise<{ url: string; says: Says; rating: number | null; review_count: number | null }>
  /** Reviews with the provider's own ids, so none is recorded twice. */
  readReviews(since: string | null): Promise<Given[]>
  /** Post one approved reply, then read it back. The answer is the evidence. */
  postReply(site_ref: string, text: string): Promise<{ text: string; posted_at: string }>
}

/** A second sender is the one thing Doorplate cannot see. */
export const askFromOnePlace = 'Switch off review messages in the job tool itself, or a customer is asked twice.'
/** What the owner does to let finished jobs arrive by themselves. */
const jobToolSteps = ['Open Requests in the app and choose Connect the job tool. It shows an address and a signing secret, once.', 'Enter both in the job tool, where it asks for the review tool. In Glove: More, Team, Connected tools.', askFromOnePlace]

export async function readConnections(ctx: Context) {
  const tool = await jobTool(ctx)
  return { job_tool: tool ? { state: 'connected', ...tool, does: 'Each finished job is recorded by itself and its request is prepared, so do not record it again. Find it with doorplate.request.list {"state":"to_send"}, then send it and record the proof.', ask_the_owner: `Does the job tool send review messages too, or did it before it was connected? ${askFromOnePlace} Jobs that finished before it was connected are recorded and not prepared, because it may have asked those customers. Prepare them with doorplate.request.prepare, or leave them out with doorplate.job.skip, reason asked_for_another_job.` }
    : { state: 'not_connected', works_without: 'Record each finished job with doorplate.job.record.', owner_steps: jobToolSteps }, connections: [{
    site: 'google', name: 'Google Business Profile', state: 'not_connected',
    works_without: 'Everything. Paste what the profile shows, or import a saved reviews list with doorplate.review.import and format google_json.',
    would_add: ['Read the verified profile and its reviews without pasting', 'Post an approved reply and read it back'],
    owner_steps: [
      'Have a Google account that owns or manages the verified Business Profile.',
      'Create a Google Cloud project and note its project number.',
      'Ask Google for access to the Business Profile APIs with its contact form for basic API access. Google asks for a business reason and a website. Approval is Google\'s decision and can take days or weeks.',
      'After approval, enable the Business Profile APIs in that project and create an OAuth client.',
      'Give the OAuth client and consent to a version of Doorplate that has the connection. This version has no place to enter them.',
    ],
    source: { url: 'https://developers.google.com/my-business/content/prereqs', read_at: null, gathered_on: '2026-12-22', basis: 'Search summaries. Nobody read the page itself. Read it before you start.' },
  }], others: 'No connection to Yelp, Nextdoor, G2, Capterra or a trade directory is planned in this version. Use pasted text and files.' }
}
