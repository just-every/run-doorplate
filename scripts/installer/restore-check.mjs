// An earlier archive may be restored with a later one beside it (--journal) while nothing in the later one takes
// something back: a stop, an erasure, or an approved answer that no longer holds. Otherwise the later archive is the one to restore.
import { relative } from 'node:path';
import { RerError } from '@runeditrun/rer/errors';
import { PortabilityError } from '@runeditrun/rer/modules/portability';
import { fileRecords } from '@runeditrun/rer/modules/portability/files';
import { tombstone } from '@runeditrun/rer/modules/portability/journal';

const watched = ['doorplate_optouts', 'doorplate_job_events', 'doorplate_replies', 'doorplate_reviews'];

async function contents(path) {
 const rows = Object.fromEntries(watched.map(name => [name, []]));
 let manifest;
 for await (const record of fileRecords(path)) {
  if (record.kind === 'manifest') manifest = record;
  if (record.kind === 'part') for (const { kind, table, row } of record.items) if (kind === 'row') rows[table]?.push(row);
 }
 return { ...manifest, rows };
}

/** The day of a stop, and where it was said if it holds for every letter. Earlier versions kept the words alone. */
function stop({ evidence, said_at }) {
 let note;
 try { note = JSON.parse(evidence); } catch { /* the words alone */ }
 return { at: note?.at ?? said_at, every: Boolean(note?.said_to) };
}
function newerStop(earlier, later) {
 const known = new Map(earlier.doorplate_optouts.map(row => [row.mark, stop(row)]));
 const events = new Set(earlier.doorplate_job_events.map(row => row.event_id));
 return later.doorplate_job_events.some(row => row.no_contact === 1 && !events.has(row.event_id))
  || later.doorplate_optouts.some(row => {
   const before = known.get(row.mark), now = stop(row);
   return !before || now.at > before.at || now.every && !before.every;
  });
}

/** The approved answers in an archive that still hold, and which of them are on the site. Kept in step with reviewState. */
function approvedAnswers({ doorplate_reviews, doorplate_replies }) {
 const last = new Map(), waiting = new Set(), posted = new Set();
 for (const row of doorplate_replies) if (!(last.get(row.review_id)?.version > row.version)) last.set(row.review_id, row);
 for (const review of doorplate_reviews) {
  const reply = last.get(review.id);
  if (!reply?.approved_at || reply.review_version !== review.version) continue;
  if (review.live_version === review.version && review.live_text === reply.text) posted.add(reply.id);
  else if (!(review.closed_at >= reply.drafted_at)) waiting.add(reply.id);
 }
 return { waiting, posted };
}
/** An answer was approved, and then it was replaced or its review was closed or changed. */
function answerTakenBack(earlier, later) {
 const now = approvedAnswers(later);
 return [...approvedAnswers(earlier).waiting].some(id => !now.waiting.has(id) && !now.posted.has(id));
}

async function takesBack(path, journal) {
 let earlier, later;
 try { earlier = await contents(path); later = await contents(journal); } catch (error) {
  // The restore reads both archives again and says what is wrong with a damaged one.
  if (error instanceof PortabilityError || error.message === 'archive_json') return false;
  throw error;
 }
 if (earlier.sourceIdentity !== later.sourceIdentity) return false;
 const erased = later.epoch > earlier.epoch && later.journal.includes(await tombstone(later.sourceIdentity, 'rer_portability_state', { id: 1 }));
 return erased || newerStop(earlier.rows, later.rows) || answerTakenBack(earlier.rows, later.rows);
}

/** The same transfers, with this check before anything is written. */
export const checkedRestore = portability => ({ ...portability, async import(context) {
 const { root, path, journal } = context;
 if (journal && await takesBack(path, journal)) throw new RerError('restore_refused',
  `Restore refused: after the earlier backup was made, somebody said stop, was erased or had their contact details removed, or the yes to an answer was taken back. Restore the later backup alone, without --journal: rer import --input ${relative(root, journal)}`, 4);
 return portability.import(context);
} });
