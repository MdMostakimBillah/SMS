export type AuditOutcome = 'success' | 'denied' | 'failure' | 'not_found'

export interface AuditEvent {
  action: string
  actorId?: string | undefined
  actorRole?: string | undefined
  schoolId?: string | null | undefined
  resourceId?: string | undefined
  outcome: AuditOutcome
  detail?: Record<string, string | number | boolean | null> | undefined
}

export interface StoredAuditEvent extends AuditEvent {
  ts: string
}

const MAX_AUDIT_BUFFER = 500
const auditBuffer: StoredAuditEvent[] = []

export function audit(event: AuditEvent): void {
  try {
    const entry: StoredAuditEvent = {
      ts: new Date().toISOString(),
      ...event,
    }
    auditBuffer.unshift(entry)
    if (auditBuffer.length > MAX_AUDIT_BUFFER) {
      auditBuffer.length = MAX_AUDIT_BUFFER
    }
    console.log(JSON.stringify({ audit: true, ...entry }))
  } catch {
    /* auditing is best-effort — never break the request */
  }
}

export function getAuditHistory(opts: {
  userId?: string
  userRole?: string
  schoolId?: string | null
  limit?: number
}): StoredAuditEvent[] {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200)
  return auditBuffer
    .filter((e) => {
      if (opts.userRole === 'super_admin') {
        return opts.schoolId ? !e.schoolId || e.schoolId === opts.schoolId || e.actorId === opts.userId : true
      }
      if (opts.userRole === 'school_admin' || opts.userRole === 'hr_admin') {
        return (opts.schoolId && e.schoolId === opts.schoolId) || e.actorId === opts.userId
      }
      return Boolean(opts.userId && e.actorId === opts.userId)
    })
    .slice(0, limit)
}
