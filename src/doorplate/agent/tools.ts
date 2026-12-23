import { outsideTool, ToolRefusal, type AgentDoorOptions, type Person, type ToolContext, type ToolDefinition } from '../../modules/agent-door/index.ts'
import { validateSchema } from '../../modules/agent-door/json-schema.ts'
import { workspaceRole } from '../access.ts'
import { commands, type CommandName } from '../commands.ts'
import { type Command, type Context, type Input, Invalid } from '../model.ts'
import { outsideStops } from '../outside.ts'
import { reach } from '../people.ts'
import type { RelayStops } from '../stops/company-stops.ts'
import { codes, nextStep } from './answers.ts'
import { catalogue, type Role } from './catalogue.ts'
import { schemas } from './schemas.ts'
import { agentWriter } from './write.ts'

export const seed = 'doorplate'
const rank: Record<Role, number> = { editor: 1, owner: 2 }
const allows = (role: Role | null, needed: Role) => role !== null && rank[role] >= rank[needed]

function refuse(error: unknown): never {
  if (error instanceof Invalid) {
    const next = error.next ?? nextStep[error.reason]
    throw new ToolRefusal(codes[error.reason], error.message, next ? { next } : {})
  }
  throw error
}

/** What an approver sees when company policy holds a call. Contact details stay out of it. */
function summary(name: CommandName, input: Input) {
  const target = [input.request_id, input.review_id, input.listing_id, input.job_id, input.ref].find(value => typeof value === 'string') as string | undefined
  const say = (key: string, label: string) => input[key] === undefined ? [] : [`${label}: ${String(typeof input[key] === 'object' ? JSON.stringify(input[key]) : input[key]).slice(0, 300)}`]
  return { ...(target ? { target: { id: target } } : {}), items: [catalogue[name].title,
    ...(name === 'fact.save' ? [...say('name', 'Name'), ...say('phone', 'Phone'), ...say('website', 'Website'), ...say('address', 'Address'), ...say('hours', 'Hours'), ...say('time_zone', 'Time zone'), ...say('confirmed_by', 'Confirmed by')] : []),
    ...say('site', 'Site'), ...say('url', 'Address'), ...say('field', 'Field'), ...say('entered', 'Entered'), ...say('outcome', 'Outcome'), ...say('reason', 'Reason'), ...say('month', 'Month'), ...say('number', 'Number'),
    ...say('personal_line', 'Line about the work'), ...say('asking', 'Asking for reviews'), ...say('quote', 'Quote'), ...say('source_url', 'Source'), ...say('review_url', 'Review link'),
    ...(name === 'reply.draft' ? say('text', 'Text') : []),
    ...(name === 'person.erase' ? ['Removes this person\'s name, contact, reviews and their part of saved copies. Cannot be undone.'] : []),
    ...(name === 'stops.take' ? [`People who said stop: ${(input.stops as unknown[]).length}. They get no review requests from here on. Cannot be undone.`] : []),
    ...(name === 'optout.record' ? ['This person is never asked again. Cannot be undone.'] : [])] }
}

export function agentRegistry(readPerson: (id: string) => Promise<Person | null>, relay?: RelayStops): Pick<AgentDoorOptions, 'tools' | 'filterTools'> {
  const roles = new Map<string, Role>()
  // The door resolved this person already. Ask again, because a role can end while a call waits for approval.
  async function entitled(name: string, role: Role, ctx: ToolContext) {
    const person = await readPerson(ctx.person.id)
    if (!person?.active || person.id !== ctx.person.id) {
      throw new ToolRefusal('forbidden', 'The person this agent acts for is no longer active here.', { next: 'Stop calling tools for this person and report it.' })
    }
    if (!allows(workspaceRole(person), role)) {
      throw new ToolRefusal('forbidden', `${name} needs the ${role} role, which the person this agent acts for does not have.`, { role, next: 'Leave this step to the owner and carry on with the rest.' })
    }
  }
  const tools = (Object.keys(catalogue) as CommandName[]).map((key): ToolDefinition => {
    const { title, area, reads, imports, role = 'editor', classes, clauses, description, output = { type: 'object' }, scope = `${seed}:${area}:${reads ? 'read' : role === 'owner' ? 'manage' : 'write'}` } = catalogue[key]
    const name = `${seed}.${key}`, inputSchema = schemas[key], command = commands[key] as Command
    roles.set(name, role)
    async function guard(input: Input, ctx: ToolContext) {
      if (!validateSchema(inputSchema, input)) throw new ToolRefusal('invalid_arguments', `The arguments do not match the inputSchema of ${name}.`)
      await entitled(name, role, ctx)
    }
    return {
      name, title, description, inputSchema, outputSchema: output, readOnly: reads === true, untrusted: true, clauses: ['DOORPLATE-AGENT-001', ...clauses.filter(clause => clause !== 'DOORPLATE-AGENT-001')],
      scope, classes: classes.map(item => item.class), ...(imports ? { imports } : {}),
      async classify(input, ctx) { await guard(input, ctx); return structuredClone(classes) },
      ...(reads ? {} : { async summary(input: Input, ctx: ToolContext) {
        await guard(input, ctx)
        const shown = summary(key, input)
        if (key === 'person.erase' || key === 'optout.record') shown.items.push(await reach({ db: ctx.db, origin: ctx.origin, actor: ctx.actor.label, now: new Date(ctx.now()).toISOString() }, input).catch(refuse))
        return shown
      } }),
      async run(input, ctx) {
        await guard(input, ctx)
        const context: Context = { ...(reads ? {} : { agentWrite: agentWriter(ctx) }), ...(relay ? { relay } : {}), db: ctx.db, origin: ctx.origin, actor: ctx.actor.label, now: new Date(ctx.now()).toISOString() }
        try { return { result: await command(context, input) } } catch (error) { refuse(error) }
      },
    }
  })
  const outside = outsideTool(seed, ['DOORPLATE-AGENT-001', 'ASK-002'], async (query, ctx) => {
    await entitled(outside.name, 'editor', ctx)
    return outsideStops(ctx, query)
  })
  roles.set(outside.name, 'editor')
  tools.push(outside)
  return { tools: tools.sort((a, b) => a.name.localeCompare(b.name)),
    filterTools: ({ person }, names) => names.filter(name => !roles.has(name) || allows(workspaceRole(person), roles.get(name)!)) }
}
