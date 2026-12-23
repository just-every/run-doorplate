// What an opt-out keeps beside its one-way mark: how the person said it, and whether they told the company
// to write no more letters at all. Only that is handed on to the company's other tools.
import { erased } from '../model.ts'
import type { Optout } from '../people.ts'

export interface Note {
  text: string
  /** Where they told the company not to write to them. Null when they only want no messages about reviews. */
  said_to: string | null
  at: string
  /** When this installation heard of it again. The address is kept from then on. */
  heard?: string
  /** The address in its one spelling, on the mark of that address. Kept as long as the contact of a job. */
  email?: string
  /** On the mark of a number: the address of the same person is on record beside it. */
  with_email?: true
  /** The mail relay this stop came from ("relay") or was told to. */
  told?: string
}

/** The first button behind the link in a message asks about messages like it, and nothing else. */
export const linkUsed = 'The customer used the link in the message'
/** The second button says no to every letter of the company. */
export const allLetters = `${linkUsed} and wants no letters at all`
export const erasedEarlier = 'This person was erased earlier.'
export const jobToolSaid = 'The job tool reported that this customer wants no messages.'
/** Texts that are no stop for the company's other tools. */
const own = [linkUsed, erasedEarlier, erased]
export const apart = own.map(text => `'${text}'`).join()
export const ways = {
  company: 'Doorplate, told to the company', job_tool: 'Doorplate, reported by the company’s job tool',
  link: 'Doorplate, the stop link in a review request', relay: 'The company’s mail relay',
}
export const saidHere = [ways.company, ways.job_tool, ways.link]

/** Read what is stored. Rows from before stops were handed on hold the text alone. */
export function noteOf(row: Optout): Note {
  let kept: Partial<Note> = {}
  try {
    const value: unknown = JSON.parse(row.evidence)
    if (value && typeof value === 'object' && !Array.isArray(value)) kept = value
  } catch { /* the text alone */ }
  const text = kept.text ?? row.evidence
  const said_to = kept.said_to ?? (row.reason === 'erased' || own.includes(text) ? null : text === jobToolSaid ? ways.job_tool : ways.company)
  return { ...kept, text, said_to, at: kept.at ?? row.said_at }
}
/** Where they said it, for a person who reads why nothing may be sent. */
export function whereSaid(row: Optout) {
  const { text, said_to } = noteOf(row)
  return text === linkUsed ? 'the link in a review request, with “Stop the messages”' : said_to === ways.link ? 'the link in a review request, with “Stop all letters”' : said_to
}

/** One part of the note of row `o`, in SQL. Null in a row that holds the text alone. */
export const part = (name: string) => `CASE WHEN json_valid(o.evidence) THEN CASE json_type(o.evidence) WHEN 'object' THEN json_extract(o.evidence,'$.${name}') END END`
/** The evidence of row `o` as a note, also where it was the text alone. */
export const asNote = `CASE WHEN ${part('text')} IS NULL THEN json_object('text',o.evidence) ELSE o.evidence END`
/** The last number in the order this installation learned of its stops. It is part of the note, so a restored copy keeps the order. */
export const lastNumber = `(SELECT COALESCE(MAX(${part('n')}),0) FROM doorplate_optouts o)`
