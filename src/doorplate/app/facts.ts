import { type Fact, type Field, type Hours, fields, labels, weekdays } from '../facts.ts'
import { day, show } from '../compare.ts'
import { area, check, e, form, hidden, input, type View, page, pill, unknown, whenIn } from './shell.ts'

const proof = (fact: Fact, when: ReturnType<typeof whenIn>) => fact.confirmed_by ? `Confirmed by ${e(fact.confirmed_by)} on ${when(fact.confirmed_at)}. Source: ${e(fact.source)}`
  : `Source: ${e(fact.source)}, recorded ${when(fact.recorded_at)}${fact.said_to_be_confirmed ? `. ${e(fact.recorded_by)} says that ${e(fact.said_to_be_confirmed.by)} confirmed it on ${when(fact.said_to_be_confirmed.at)}` : ''}`

/** Confirm a fact exactly as this page shows it, with one click. */
function confirmation({ field, value, source }: Fact) {
  const now = value === null ? hidden('not_published', field)
    : field === 'hours' ? weekdays.flatMap(key => (value as Hours)[key] ? [hidden('hours.' + key, (value as Hours)[key]!.join(', ') || 'closed')] : []).join('')
    : hidden(field, Array.isArray(value) ? value.join('\n') : String(value))
  return form('fact.save', '/app/facts', `${now}${hidden('source', source)}${hidden('confirm', 'yes')}`, 'I speak for the company: this is right', 'plain')
}

export const hoursInputs = (hours?: Hours | null) => `<fieldset><legend>Hours</legend><small>Such as 08:00-17:30, or closed. Two spans: 08:00-12:00, 13:00-17:00. Leave a day empty if nobody knows it.</small><div class="days">${weekdays.map(key =>
  input('hours.' + key, day[key]!, { value: hours?.[key] ? hours[key]!.length ? hours[key]!.join(', ') : 'closed' : '', max: 60 })).join('')}</div></fieldset>`

export function factsPage(view: View, facts: Partial<Record<Field, Fact>>, history: Array<Fact>) {
  const when = whenIn(view.zone)
  const rows = `<dl class="facts">${fields.map(field => {
    const fact = facts[field], older = history.filter(row => row.field === field).slice(1)
    return `<dt>${labels[field]}</dt><dd>${!fact ? `${unknown()}<small>Nobody has recorded it.</small>` : `${fact.published ? e(show(field, fact.value!)) : pill('not published', 'quiet')}${fact.confirmed_by ? '' : ' ' + pill('not confirmed', 'warn')}<small>${proof(fact, when)}</small>${fact.confirmed_by ? '' : confirmation(fact)}`}
${older.length ? `<details><summary>${older.length} earlier</summary><ul class="list">${older.map(row => `<li>${row.published ? e(show(field, row.value!)) : 'Not published'}<small>${proof(row, when)}</small></li>`).join('')}</ul></details>` : ''}</dd>`
  }).join('')}</dl>`
  const value = (field: Field) => facts[field]?.published ? show(field, facts[field]!.value!) : ''
  const lines = (field: Field) => facts[field]?.published ? (facts[field]!.value as string[]).join('\n') : ''
  const edit = (title: string, body: string) => `<details><summary>${title}</summary>${form('fact.save', '/app/facts', `${body}${input('source', 'Where this comes from', { value: 'Entered in the app', required: true })}${check('confirm', `I speak for the company and confirm this (${e(view.person)})`, 'yes')}`, 'Save')}</details>`
  return page(view, 'Facts', 'Business facts', 'Every listing is compared with this record. Confirm each fact, because the corrections come from here.', `<div class="two"><section class="card">${rows}</section>
<section class="card stack"><h2>Change a fact</h2>
<p class="soft">Time zone: ${view.zone ? e(view.zone) : unknown('not on record')}. Dates for customers and for you are its days.</p>
${edit('Name and category', `${input('name', 'Name', { value: value('name'), max: 200 })}${input('category', 'Category', { value: value('category'), max: 200 })}`)}
${edit('Phone and website', `${input('phone', 'Phone', { value: value('phone'), type: 'tel', max: 60 })}${input('website', 'Website', { value: value('website'), type: 'url', max: 2048 })}`)}
${edit('Address', `${input('address', 'Address', { value: value('address') })}`)}
${edit('Service area', `${input('service_area', 'Towns or postcodes, separated by commas', { value: value('service_area') })}`)}
${edit('Hours', hoursInputs(facts.hours?.value as Hours | null))}
${edit('Services and links', `${area('services', 'Services, one on each line', { value: lines('services') })}${area('links', 'Public links, one on each line', { value: lines('links') })}`)}
${edit('Do not publish something', `<fieldset><legend>The company does not show</legend>${(['address', 'phone', 'hours', 'service_area', 'website'] as Field[]).map(field => check('not_published', labels[field], field)).join('')}</fieldset>`)}
${edit('Time zone', input('time_zone', 'Where the company works', { value: view.zone, required: true, max: 100, help: 'Such as Australia/Melbourne or America/New_York.' }))}
</section></div>`)
}
