// What `rer setup --answers` was told about the company becomes its first business facts.
import { checked, type Field } from './facts.ts'
import { checkZone } from './zone.ts'

export interface Answers {
  opens?: string
  /** What set-up wrote into src/first-run.json. Absent until it was told about a company. */
  content?: Record<string, unknown>
  /** Set-up was given no company name and filled in the product's own. */
  contentNameAssumed?: boolean
}

const words = (value: unknown, most: number) => typeof value === 'string' && value.trim() && value.length <= most ? value : null
const names = (value: unknown) => {
  if (!Array.isArray(value)) return null
  const kept = [...new Set(value.map(item => words(item?.name, 200)?.trim()).filter(Boolean))]
  return kept.length && kept.length <= 60 ? kept : null
}

/** The answers that are facts. The address is left out: it may be someone's home, so the owner decides. */
const given: Array<[Field, (answers: Record<string, unknown>) => unknown]> = [
  ['name', answers => words(answers.name, 200)],
  ['phone', answers => words(answers.phone, 60)],
  ['website', answers => words(answers.website, 2048)],
  ['hours', answers => answers.hours && Object.keys(answers.hours).length ? answers.hours : null],
  ['category', answers => words(answers.category, 200)],
  ['services', answers => names(answers.offers)],
  ['service_area', answers => words(answers.serviceArea, 500)],
]

/**
 * Runs once before the first request. A field that already has a record keeps it. Nobody has confirmed
 * these answers, and an answer Doorplate would refuse stays unknown, because it must not stop the start.
 */
export const applyAnswers = ({ contentNameAssumed }: Answers) => async ({ DB }: { DB: D1Database }, content: Record<string, unknown>) => {
  const now = new Date().toISOString()
  const rows = given.flatMap(([field, read]) => {
    const value = field === 'name' && contentNameAssumed ? null : read(content)
    if (value === null || value === undefined) return []
    try {
      return [DB.prepare(`INSERT INTO doorplate_facts (field, value, source, recorded_by, recorded_at)
        SELECT ?1, ?2, 'Set-up answers', 'Set-up', ?3 WHERE NOT EXISTS (SELECT 1 FROM doorplate_facts WHERE field=?1)`)
        .bind(field, JSON.stringify(checked(field, value)), now)]
    } catch { return [] }
  })
  if (rows.length) await DB.batch(rows)
}

/** What set-up knows but cannot vouch for, so the owner is asked. Its time zone may only be the computer's. */
export function setupHints(branding: { name: string; timeZone?: unknown; contact?: { address?: unknown } }) {
  let zone: string | null = null
  try { zone = typeof branding.timeZone === 'string' ? checkZone(branding.timeZone) : null } catch { /* not a zone to suggest */ }
  return { zone, address: Boolean(words(branding.contact?.address, 300)) }
}
