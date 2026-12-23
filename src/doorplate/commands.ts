import type { Command } from './model.ts'
import { readFacts, saveFacts } from './facts.ts'
import { readRules, saveRule } from './rules.ts'
import { readListings, recordReading, saveListing } from './listings.ts'
import { compare } from './compare.ts'
import { recordCorrection } from './corrections.ts'
import { listRequests, prepareRequest, readRequest, recordJob, recordRequest, skipJob } from './requests.ts'
import { erasePerson, recordOptout } from './people.ts'
import { closeReview, importReviews, matchReview, readReviews, recordReviews } from './reviews.ts'
import { draftReply, recordLive } from './replies.ts'
import { readNumbers, recordEnquiries } from './numbers.ts'
import { readConnections } from './connections.ts'
import { readWorkspace } from './overview.ts'
import { readHeard, takeStops } from './stops/index.ts'

/** The app and the agent door run the same commands. Approving a reply is not among them: only a person does that. */
export const commands = {
  'workspace.read': readWorkspace,
  'rules.read': readRules,
  'rules.save': saveRule,
  'fact.read': readFacts,
  'fact.save': saveFacts,
  'listing.read': readListings,
  'listing.save': saveListing,
  'listing.record_reading': recordReading,
  'listing.compare': compare,
  'correction.record': recordCorrection,
  'job.record': recordJob,
  'job.skip': skipJob,
  'request.list': listRequests,
  'request.prepare': prepareRequest,
  'request.read': readRequest,
  'request.record': recordRequest,
  'optout.record': recordOptout,
  'stops.read': readHeard,
  'stops.take': takeStops,
  'person.erase': erasePerson,
  'review.record': recordReviews,
  'review.import': importReviews,
  'review.read': readReviews,
  'review.match': matchReview,
  'review.close': closeReview,
  'reply.draft': draftReply,
  'reply.record_live': recordLive,
  'enquiry.record': recordEnquiries,
  'number.read': readNumbers,
  'connection.read': readConnections,
} satisfies Record<string, Command>
export type CommandName = keyof typeof commands
