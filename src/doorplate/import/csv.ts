import { type Context, Invalid, dayOrInstant, webAddress } from '../model.ts'
import type { Given } from '../reviews.ts'

function table(source: string) {
  const text = source.replace(/^\uFEFF/, ''), heading = text.split('\n', 1)[0]!
  const mark = [',', ';', '\t'].sort((a, b) => heading.split(b).length - heading.split(a).length)[0]!
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[at + 1] === '"') { cell += '"'; at++ }
      else quoted = false
    } else if (char === '"' && !cell) quoted = true
    else if (char === mark) { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[at + 1] === '\n') at++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (quoted) throw new Invalid('The file ends inside a quoted cell. It may have been cut off.')
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(cells => cells.some(value => value.trim()))
}

const headings: Record<string, string[]> = {
  reviewer: ['reviewer', 'reviewer name', 'author', 'name', 'user', 'customer'],
  rating: ['rating', 'stars', 'star rating', 'score', 'overall rating'],
  text: ['text', 'review', 'review text', 'comment', 'body', 'content'],
  posted_at: ['posted_at', 'date', 'review date', 'posted', 'published', 'created', 'submitted'],
  site_ref: ['site_ref', 'id', 'review id', 'reference'],
  url: ['url', 'link', 'review url', 'permalink'],
  owner_reply: ['owner_reply', 'reply', 'response', 'owner response', 'vendor response'],
  owner_reply_at: ['owner_reply_at', 'reply date', 'response date'],
}

export function readCsv(ctx: Context, data: string, columns: Record<string, string>) {
  const [first, ...rows] = table(data)
  if (!first) throw new Invalid('The file is empty.')
  const names = first.map(name => name.trim().toLowerCase())
  const place: Record<string, number> = {}
  for (const [key, usual] of Object.entries(headings)) {
    const given = columns[key]?.trim().toLowerCase()
    if (given !== undefined && !names.includes(given)) throw new Invalid(`columns.${key} names "${columns[key]}", which is not a heading of this file. Its headings are: ${first.join(', ')}.`)
    place[key] = given !== undefined ? names.indexOf(given) : names.findIndex(name => usual.includes(name))
  }
  if (place.reviewer! < 0 && place.text! < 0) throw new Invalid(`No heading for the reviewer or the text was found. The headings are: ${first.join(', ')}. Name them in columns.`)
  const items: Given[] = [], refused: Array<{ row: number; problem: string }> = []
  rows.forEach((cells, at) => {
    const cell = (key: string) => place[key]! < 0 ? null : cells[place[key]!]?.trim() || null
    try {
      const score = cell('rating'), rating = score === null ? null : Number(score.replace(',', '.').match(/^\d+(\.\d+)?/)?.[0] ?? NaN)
      if (rating !== null && !Number.isFinite(rating)) throw new Invalid(`"${score}" is not a rating.`)
      const time = (key: string) => {
        const value = cell(key)
        if (value === null) return null
        if (!/^\d{4}-\d{2}-\d{2}/.test(value)) throw new Invalid(`The date "${value}" can be read in more than one way. Write it as YYYY-MM-DD.`)
        return dayOrInstant(ctx, value.length > 10 ? value.replace(' ', 'T').replace(/(\d{2}:\d{2}(:\d{2})?)$/, '$1Z') : value, 'date')
      }
      const reply = cell('owner_reply'), url = cell('url')
      if (!cell('reviewer') && !cell('text')) throw new Invalid('Neither a reviewer nor a text.')
      items.push({ reviewer: cell('reviewer'), rating, text: cell('text'), posted_at: time('posted_at'), site_ref: cell('site_ref'), url: url ? webAddress(url, 'url') : null,
        owner_reply: reply ? { text: reply, posted_at: time('owner_reply_at') } : null })
    } catch (error) {
      if (!(error instanceof Invalid)) throw error
      refused.push({ row: at + 2, problem: error.message })
    }
  })
  return { items, refused }
}
