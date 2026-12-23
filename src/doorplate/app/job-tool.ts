import { askFromOnePlace } from '../connections.ts'
import { connectJobTool, disconnectJobTool, type JobTool } from '../job-tool.ts'
import { type Context, Invalid } from '../model.ts'
import { e, form, outcome, type View, whenIn } from './shell.ts'

/** The owner's part of the requests page: finished jobs that arrive by themselves. */
export function jobToolCard(view: View, tool: JobTool | null) {
  if (!view.owner) return ''
  const when = whenIn(view.zone)
  return `<section class="card"><h2>Jobs from your job tool</h2>${tool ? `<p class="soft">Connected ${when(tool.connected_at)} by ${e(tool.connected_by)}. ${tool.last_event_at ? `Last heard from ${when(tool.last_event_at, true)}.` : 'Nothing has arrived yet.'}</p>
<details><summary>Change the connection</summary><p class="soft">A new secret replaces the present one at once. Jobs already on record stay.</p>${form('tool.connect', '/app/requests', '', 'Make a new secret', 'plain')}${form('tool.disconnect', '/app/requests', '', 'Disconnect', 'danger')}</details>`
    : `<p class="soft">Each job finished there is recorded here by itself and gets its one request, in the same words for everyone. A person or agent still sends it.</p>${form('tool.connect', '/app/requests', '', 'Connect the job tool')}`}</section>`
}

/** Only the owner connects or disconnects. The answer to connecting is the one time the secret is shown. */
export async function changeJobTool(ctx: Context, name: string, brand: string, owner: boolean, root: string) {
  if (!owner) throw new Invalid('Only the owner can connect a tool.', 'forbidden')
  if (name === 'tool.disconnect') {
    await disconnectJobTool(ctx)
    return outcome(brand, 'Disconnected', '<p role="status">Finished jobs no longer arrive by themselves. What is on record stays.</p><p><a href="/app/requests">Back to requests</a></p>')
  }
  const { address, secret } = await connectJobTool(ctx, root)
  return outcome(brand, 'Connect your job tool', `<p role="status">Enter both in your job tool, where it asks for your review tool.</p>
<h2>Address</h2><pre id="address">${e(address)}</pre><h2>Signing secret</h2><pre id="secret">${e(secret)}</pre>
<p class="soft">The secret is shown only now. If you lose it, make a new one.</p><p>${e(askFromOnePlace)} Doorplate cannot see what it sends.</p><p><a href="/app/requests">Back to requests</a></p>`)
}
