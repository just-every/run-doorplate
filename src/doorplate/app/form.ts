import type { JsonSchema } from '../../modules/agent-door/index.ts'
import { validateSchema } from '../../modules/agent-door/json-schema.ts'
import { schemas } from '../agent/schemas.ts'
import type { CommandName } from '../commands.ts'
import { type Field, fields, labels, weekdays } from '../facts.ts'
import { type Input, Invalid } from '../model.ts'

/** Turn a posted form into the input the same command takes from an agent. */
export function readForm(name: CommandName, form: URLSearchParams, person: string, now: string): Input {
  const schema = schemas[name], input: Input = {}
  const properties = { ...schema.properties, ...(name === 'review.record' ? reviewParts : {}) } as Record<string, JsonSchema>
  for (const [key, rule] of Object.entries(properties)) {
    const raw = form.getAll(key).map(value => value.replaceAll('\r\n', '\n').trim()).filter(Boolean)
    if (!raw.length || typeof rule === 'boolean') continue
    const { type } = rule as { type?: string }
    if (type === 'array') input[key] = raw.flatMap(value => value.split('\n')).map(value => value.trim()).filter(Boolean)
    else if (type === 'integer' || type === 'number') input[key] = Number(raw[0]!.replace(',', '.'))
    else if ('const' in rule) input[key] = true
    else input[key] = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw[0]!) ? raw[0] + ':00Z' : raw[0]
  }
  const hours = Object.fromEntries(weekdays.flatMap(day => {
    const value = form.get('hours.' + day)?.trim().toLowerCase()
    return value ? [[day, value === 'closed' ? [] : value.split(/[,;&]| and /).map(span => span.trim().replace(/\s*[-–—]\s*/, '-').replace(/\b(\d):/g, '0$1:'))]] : []
  }))
  if (Object.keys(hours).length) input.hours = hours
  if (name === 'fact.save' && form.get('confirm')) Object.assign(input, { confirmed_by: person, confirmed_at: now })
  if (name === 'review.record') {
    const review = Object.fromEntries(Object.keys(reviewParts).filter(key => input[key] !== undefined).map(key => [key.slice(7), input[key]]))
    for (const key of Object.keys(reviewParts)) delete input[key]
    input.reviews = [review]
  }
  if (!validateSchema(schema, input)) throw new Invalid(explain(schema.properties as Record<string, JsonSchema>, (schema.required ?? []) as string[], input))
  return input
}

const reviewParts: Record<string, JsonSchema> = { review_reviewer: { type: 'string' }, review_rating: { type: 'number' }, review_text: { type: 'string' }, review_posted_at: { type: 'string' }, review_owner_reply: { type: 'string' } }

/** Name the part of the form to change. */
function explain(properties: Record<string, JsonSchema>, required: string[], input: Input) {
  const lacking = required.find(key => input[key] === undefined)
  const label = (key: string) => fields.includes(key as Field) ? labels[key as Field] : key.replaceAll('_', ' ')
  if (lacking) return `Fill in ${label(lacking)}.`
  const wrong = Object.keys(input).find(key => !validateSchema(properties[key]!, input[key]))
  if (wrong === 'hours') return 'Write hours as 08:00-17:30, or closed. Leave a day empty if nobody knows it.'
  return wrong ? `Check ${label(wrong)}.` : 'Check the form.'
}
