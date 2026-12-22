// Which day it was for the company. Instants are stored in UTC, and east or west of it the day can differ.
import { Invalid } from './model.ts'

// The company's saved zone lives in the local business settings, beside the other settings of this installation.
const field = 'timezone'

const format = (zone: string, options: Intl.DateTimeFormatOptions, at: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options }).format(new Date(at))

/** A named zone such as Australia/Melbourne. An offset such as +10:00 is refused, because it ignores summer time. */
export function checkZone(value: string) {
  const zone = value.trim()
  try {
    // Etc/GMT+10 is such an offset too, with the sign the other way round.
    if (/^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/i.test(zone) && !/^etc\/(?!utc$)/i.test(zone)) {
      const known = new Intl.DateTimeFormat('en-GB', { timeZone: zone }).resolvedOptions().timeZone
      return known.toLowerCase() === zone.toLowerCase() ? known : zone
    }
  } catch { /* refused below */ }
  throw new Invalid(`time_zone: "${value}" is not a time zone Doorplate knows. Give the IANA name of the place where the company works, such as Australia/Melbourne or America/New_York.`)
}

/** Null when nobody saved one, or this installation does not know the saved name. Never guessed. */
export async function companyZone(db: D1Database) {
  const saved = await db.prepare('SELECT value FROM bs_overrides WHERE field=?').bind(field).first<string>('value')
  try { return saved ? checkZone(JSON.parse(saved) as string) : null } catch { return null }
}

export const saveZone = (db: D1Database, zone: string, actor: string, now: string) => [
  db.prepare('INSERT INTO bs_overrides (field, value, actor, changed_at) VALUES (?,?,?,?) ON CONFLICT (field) DO UPDATE SET value=excluded.value, actor=excluded.actor, changed_at=excluded.changed_at')
    .bind(field, JSON.stringify(zone), actor, now),
  db.prepare("INSERT INTO bs_audit (actor, action, field, changed_at) VALUES (?,'override',?,?)").bind(actor, field, now),
]

export const noZone = 'The time zone of the company is not on record. Ask the owner where the company works and save it with doorplate.fact.save, for example {"time_zone":"Australia/Melbourne","source":"Owner"}.'

/** The day as YYYY-MM-DD. A day without a time was typed as a day and stays. Without a zone, the UTC day. */
export function dayOf(zone: string | null, at: string) {
  if (at.length <= 10) return at
  const [day, month, year] = format(zone ?? 'UTC', { day: '2-digit', month: '2-digit', year: 'numeric' }, at).split('/')
  return `${year}-${month}-${day}`
}
/** 3 June 2027, the way a person reads it. */
export const spokenDay = (zone: string, at: string) => format(zone, { day: 'numeric', month: 'long', year: 'numeric' }, at)
/** For a message to the owner or an agent. Without a zone it says that the day is the UTC day. */
export const dayText = (zone: string | null, at: string) => zone ? spokenDay(zone, at) : `${spokenDay('UTC', at)} (UTC)`
