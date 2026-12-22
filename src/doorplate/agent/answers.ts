import type { AnswerEntry } from '../../modules/agent-door/index.ts'
import type { Reason } from '../model.ts'

/** The door's own codes where one fits, and Doorplate's where the reason needs its own words. */
export const codes: Record<Reason, string> = {
  invalid: 'invalid_arguments', forbidden: 'forbidden', missing: 'not_found', conflict: 'conflict',
  rule_refused: 'rule_refused', opted_out: 'opted_out', already_done: 'already_done', too_early: 'too_early', evidence_missing: 'evidence_missing',
}

export const answers: Record<string, AnswerEntry> = {
  rule_refused: { message: 'A rule of this product or of the site does not allow this.', next: 'Read doorplate.rules.read. Do not look for another way to do the same thing.' },
  opted_out: { message: 'This person must not be asked.', next: 'Do not contact this person about reviews in any way. Carry on with other jobs.' },
  already_done: { message: 'This was done before.', next: 'Read the record with doorplate.request.list or doorplate.review.read. Do not do it again.' },
  too_early: { message: 'It is too early for this.', next: 'Come back at the time given.' },
  evidence_missing: { message: 'The evidence for this is missing.', next: 'Record it when you have the evidence. Leave it unknown until then.' },
}

export const nextStep: Partial<Record<Reason, string>> = {
  invalid: 'Correct what the message names and call again. tools/list shows the inputSchema.',
  missing: 'Find the current id with doorplate.workspace.read or the read tool of this area.',
  conflict: 'Read the current record, then decide whether the change is still needed.',
}
