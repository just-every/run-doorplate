// The connection to the tool that finishes the company's jobs. Both sides hold one secret.
// Each event is a JSON body with X-Orbit-Timestamp (Unix seconds) and X-Orbit-Signature,
// the hex HMAC-SHA256 of "<timestamp>.<exact body>".
import type { Context } from './model.ts'

export const jobToolPath = '/api/doorplate/jobs'
/** Seconds a signature stays valid, in both directions. */
const fresh = 300
const label = 'doorplate-job-tool-v1'
const utf8 = new TextEncoder()
const base64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const unbase64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0))

/** The stored secret is sealed under a key derived, for this purpose alone, from the installation's session secret. */
async function sealingKey(root: string) {
  const key = await crypto.subtle.importKey('raw', utf8.encode(root), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode('doorplate-at-rest-v1'), info: utf8.encode(label) }, key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function seal(root: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return JSON.stringify({ iv: base64(iv), ciphertext: base64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(label) }, await sealingKey(root), utf8.encode(secret))) })
}
/** Null when this installation's session secret no longer opens it. The owner then connects the tool again. */
async function unseal(root: string, stored: string): Promise<string | null> {
  try {
    const { iv, ciphertext } = JSON.parse(stored) as { iv: string; ciphertext: string }
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unbase64(iv), additionalData: utf8.encode(label) }, await sealingKey(root), unbase64(ciphertext)))
  } catch { return null }
}

/** Make the secret and show it once. Connecting again replaces it, and the earlier one stops working at once. */
export async function connectJobTool(ctx: Context, root: string) {
  const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
  await ctx.db.prepare(`INSERT INTO doorplate_job_tool (id, secret, connected_by, connected_at) VALUES (1,?,?,?)
    ON CONFLICT (id) DO UPDATE SET secret=excluded.secret, connected_by=excluded.connected_by, connected_at=excluded.connected_at`)
    .bind(await seal(root, secret), ctx.actor, ctx.now).run()
  return { address: ctx.origin + jobToolPath, secret }
}
export const disconnectJobTool = (ctx: Context) => ctx.db.prepare('DELETE FROM doorplate_job_tool').run()

export interface JobTool { address: string; connected_by: string; connected_at: string; events: number; last_event_at: string | null }
/** The connection as people and agents see it, or null. The secret is never part of it. */
export async function jobTool(ctx: Pick<Context, 'db' | 'origin'>): Promise<JobTool | null> {
  const row = await ctx.db.prepare(`SELECT connected_by, connected_at, (SELECT count(*) FROM doorplate_job_events) AS events, (SELECT max(received_at) FROM doorplate_job_events) AS last_event_at
    FROM doorplate_job_tool WHERE id=1`).first<Omit<JobTool, 'address'>>()
  return row && { address: ctx.origin + jobToolPath, ...row }
}

/** Whether the connected tool signed these exact bytes within the last five minutes. */
export async function signedByJobTool(db: D1Database, root: string, request: Request, body: Uint8Array) {
  const timestamp = request.headers.get('x-orbit-timestamp') ?? '', signature = request.headers.get('x-orbit-signature') ?? ''
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(signature) || Math.abs(Date.now() / 1000 - Number(timestamp)) > fresh) return false
  const stored = await db.prepare('SELECT secret FROM doorplate_job_tool WHERE id=1').first<string>('secret')
  const secret = stored && await unseal(root, stored)
  if (!secret) return false
  const head = utf8.encode(`${timestamp}.`), signed = new Uint8Array(head.length + body.length)
  signed.set(head)
  signed.set(body, head.length)
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16)), signed)
}
