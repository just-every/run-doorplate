import { CORE_CAPABILITIES, type ClassFacts, type ClassId } from '../../modules/agent-door/index.ts'
import type { Input } from '../model.ts'
import { agentRegistry, seed } from './tools.ts'

export const specialist = 'reputation'
export const capabilities = [...CORE_CAPABILITIES, 'prompts'] as const

interface Step { id: string; tool: string; args: Input; expect: Array<{ class: ClassId; facts?: Partial<ClassFacts> }>; target?: { kind: string; id: string | Input }; inject?: Input }
type Evidence = { witness: Pick<Step, 'tool' | 'args'>; journey: Step[]; verification?: Record<string, unknown> }

/** agent-surface.json is generated from the tools that are really mounted. */
export function agentSurface(evidence: Evidence) {
  const tools = agentRegistry(async () => null).tools.map(({ name, scope, readOnly, classes, clauses, inputSchema, outputSchema }) => ({ name, scope, readOnly, classes, clauses, inputSchema, outputSchema }))
  return { ...evidence, schema: 'rer-agent-surface/1', seed, specialist, capabilities, tools, notTools: [], resources: [] }
}
