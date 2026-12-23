export async function storageReady(db: D1Database) {
  try {
    // Compile against the working schema even before this installation has data.
    await db.prepare(`SELECT f.field, n.asking, l.review_url, r.copy, c.entered, j.email_mark, q.stop_token, o.mark, s.salt, v.fingerprint, w.text, p.approved_at, e.number, t.secret, x.undone,
        portability.epoch, receipts.state
      FROM doorplate_facts f, doorplate_site_notes n, doorplate_listings l, doorplate_readings r, doorplate_corrections c, doorplate_jobs j, doorplate_requests q, doorplate_optouts o, doorplate_salt s,
        doorplate_reviews v, doorplate_review_versions w, doorplate_replies p, doorplate_enquiries e, doorplate_job_tool t, doorplate_job_events x, rer_portability_state portability, rer_command_receipts receipts
      LIMIT 0`).all()
    return true
  } catch {
    return false
  }
}
