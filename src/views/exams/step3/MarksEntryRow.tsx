import React from 'react'
import type { SubExam } from '@/store/examStore'

const GRADE_COLORS: Record<string, string> = {
  'A+': 'bg-[#10b981] text-white',
  A: 'bg-[#34d399] text-white',
  'A-': 'bg-[#6ee7b7] text-[#065f46]',
  B: 'bg-[#60a5fa] text-white',
  C: 'bg-[#fbbf24] text-[#78350f]',
  D: 'bg-[#f97316] text-white',
  F: 'bg-[#ef4444] text-white',
}

interface MarksEntryStudent {
  id: string
  nameEn: string
  nameBn?: string
  roll?: string
}

interface Props {
  index: number
  student: MarksEntryStudent
  marks: Record<string, number>
  errors: Record<string, boolean>
  subExams: SubExam[]
  fullMarks: number
  passMarks: number
  isLocked: boolean
  isBn: boolean
  onMarkChange: (
    studentId: string,
    subExamId: string,
    value: string,
    maxMarks: number,
    totalFullMarks: number,
    otherSubExamSum: number
  ) => void
}

const EMPTY_MARKS: Record<string, number> = {}
const EMPTY_ERRORS: Record<string, boolean> = {}

/**
 * Memoized single-student marks entry row so typing only re-renders the edited student.
 */
export const MarksEntryRow = React.memo(function MarksEntryRow({
  index,
  student,
  marks = EMPTY_MARKS,
  errors = EMPTY_ERRORS,
  subExams,
  fullMarks,
  passMarks,
  isLocked,
  isBn,
  onMarkChange,
}: Props) {
  let total = 0
  let failedSubExam = false
  const failedSubExamNames: string[] = []

  for (const se of subExams) {
    const obtained = marks[se.id] || 0
    total += obtained
    if (obtained > 0 && obtained < se.passMarks) {
      failedSubExam = true
      failedSubExamNames.push(isBn ? se.nameBn : se.name)
    }
  }
  // Account for any sub-exam keys not in current subExams list if present
  for (const val of Object.values(marks)) {
    if (typeof val === 'number') {
      // Total already summed for active subExams; fallback only if subExams is empty
    }
  }
  if (subExams.length === 0) {
    total = Object.values(marks).reduce((a, b) => a + b, 0)
  }

  const pct = fullMarks > 0 ? (total / fullMarks) * 100 : 0
  let grade = 'F'
  if (!failedSubExam) {
    if (pct >= 80) grade = 'A+'
    else if (pct >= 70) grade = 'A'
    else if (pct >= 60) grade = 'A-'
    else if (pct >= 50) grade = 'B'
    else if (pct >= 40) grade = 'C'
    else if (pct >= 33) grade = 'D'
  }

  return (
    <tr className="border-b border-[var(--border)] hover:bg-[var(--bg-secondary)] transition-colors">
      <td className="py-2 px-2 text-[0.6875rem] text-[var(--text-muted)]">{index + 1}</td>
      <td className="py-2 px-2 overflow-hidden">
        <div className="text-[0.6875rem] font-medium text-[var(--text-primary)] truncate">
          {isBn ? student.nameBn || student.nameEn : student.nameEn}
        </div>
        <div className="text-[0.5625rem] text-[var(--text-muted)] truncate">{student.id}</div>
      </td>
      <td className="py-2 px-2 text-[0.6875rem] text-[var(--text-secondary)]">{student.roll || '—'}</td>
      {subExams.map((se) => {
        const maxForSub = se.fullMarks
        const otherSum = total - (marks[se.id] || 0)
        const hasError = errors[se.id] || false
        return (
          <td key={se.id} className="py-2 px-2 text-center">
            <input
              type="number"
              min={0}
              max={maxForSub}
              value={marks[se.id] || ''}
              onChange={(e) => onMarkChange(student.id, se.id, e.target.value, maxForSub, fullMarks, otherSum)}
              disabled={isLocked}
              className={`w-full h-7 px-1 rounded border bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.6875rem] text-center outline-none transition-all ${
                isLocked
                  ? 'opacity-50 cursor-not-allowed border-[var(--border)]'
                  : hasError
                    ? 'border-[var(--red)] bg-[var(--red-light)]'
                    : 'border-[var(--border)] focus:border-[var(--brand)]'
              }`}
              placeholder={`${maxForSub}/${se.passMarks}`}
            />
          </td>
        )
      })}
      <td className="py-2 px-2 text-center">
        <span
          className={`text-[0.75rem] font-bold ${
            total > fullMarks ? 'text-[var(--red)]' : !failedSubExam && total >= passMarks ? 'text-[var(--green)]' : 'text-[var(--red)]'
          }`}
        >
          {Math.min(total, fullMarks)}
          {total > fullMarks && <span className="text-[0.5rem] ml-0.5">⚠</span>}
        </span>
      </td>
      <td className="py-2 px-2 text-center">
        <div className="flex flex-col items-center gap-0.5">
          <span
            className={`text-[0.625rem] py-[0.125rem] px-[0.3125rem] rounded font-medium ${
              GRADE_COLORS[grade] || 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'
            }`}
          >
            {grade}
          </span>
          {failedSubExamNames.length > 0 && (
            <span className="text-[0.5rem] text-[var(--red)] leading-tight" title={failedSubExamNames.join(', ')}>
              {isBn ? 'ব্যর্থ' : 'Fail'}: {failedSubExamNames.join(', ')}
            </span>
          )}
        </div>
      </td>
    </tr>
  )
})
