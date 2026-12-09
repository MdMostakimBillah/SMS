import { describe, it, expect, vi } from 'vitest'
import { ensureDatabaseSchema } from './ensure-schema.js'

function countTopLevelStatements(sql: string): number {
  const trimmed = sql.trim()
  if (/^DO\s+\$\$/i.test(trimmed)) {
    return 1
  }
  const withoutTrailingSemicolon = trimmed.replace(/;\s*$/, '')
  if (!withoutTrailingSemicolon) return 0

  let inSingleQuote = false
  let inDoubleQuote = false
  let statements = 1
  for (let i = 0; i < withoutTrailingSemicolon.length; i++) {
    const ch = withoutTrailingSemicolon[i]
    const prev = i > 0 ? withoutTrailingSemicolon[i - 1] : ''
    if (ch === "'" && !inDoubleQuote && prev !== '\\') {
      inSingleQuote = !inSingleQuote
    } else if (ch === '"' && !inSingleQuote && prev !== '\\') {
      inDoubleQuote = !inDoubleQuote
    } else if (ch === ';' && !inSingleQuote && !inDoubleQuote) {
      statements++
    }
  }
  return statements
}

describe('ensureDatabaseSchema', () => {
  it('executes single SQL command per $executeRawUnsafe call and creates storage_switch_requests and SMS tables', async () => {
    const executedSql: string[] = []
    const mockPrisma = {
      $executeRawUnsafe: vi.fn(async (sql: string) => {
        executedSql.push(sql)
        return 0
      }),
    } as any

    await ensureDatabaseSchema(mockPrisma)

    expect(executedSql.length).toBeGreaterThan(5)
    for (const sql of executedSql) {
      expect(countTopLevelStatements(sql)).toBe(1)
    }

    const joined = executedSql.join('\n')
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "storage_switch_requests"')
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS "storage_switch_requests_school_id_status_idx"')
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS "storage_switch_requests_status_created_at_idx"')
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "sms_purchases"')
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "sms_allocations"')
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "sms_dispatch_logs"')
  })
})
