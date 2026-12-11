import React from 'react'
import type { TopStudentItem } from '../types'

interface Props {
  isBn: boolean
  topStudentsList: TopStudentItem[]
  totalStudents: number
  approvedStudents: number
  totalTeachers: number
  activeTeachers: number
  cardStyle: React.CSSProperties
  sectionHead?: (color: string) => React.ReactNode
  col2: string
  gap: string
}

export const AcademicRow: React.FC<Props> = ({
  isBn,
  topStudentsList,
  totalStudents,
  approvedStudents,
  totalTeachers,
  activeTeachers,
  cardStyle,
  col2,
  gap,
}) => {
  return (
    <div className="gsap-fade-up" style={{ display: 'grid', gridTemplateColumns: col2, gap }}>
      {/* Top Students */}
      <div className="dash-surface" style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'শীর্ষ ছাত্র' : 'Top Students'}
          </span>
          <span
            className="font-mono"
            style={{
              fontSize: '0.6875rem',
              fontWeight: 400,
              color: 'var(--dash-muted, var(--text-muted))',
            }}
          >
            {isBn ? 'এই টার্ম' : 'This Term'}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {topStudentsList.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.5rem 0',
                color: 'var(--dash-muted, var(--text-muted))',
                fontSize: '0.75rem',
              }}
            >
              {isBn ? 'কোনো শিক্ষার্থী নেই' : 'No students found'}
            </div>
          ) : (
            topStudentsList.map((s, i) => (
              <div
                key={s.name}
                className="dash-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.5rem 0.75rem',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border)',
                }}
              >
                <span
                  className="font-mono"
                  style={{
                    width: '1.25rem',
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    color: i === 0 ? 'var(--brand)' : 'var(--dash-muted, var(--text-muted))',
                    textAlign: 'right',
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {i + 1}
                </span>
                <div
                  style={{
                    width: '1.75rem',
                    height: '1.75rem',
                    borderRadius: '0.375rem',
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.6875rem',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    flexShrink: 0,
                  }}
                >
                  {s.initials}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 500,
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {s.name}
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: 'var(--dash-muted, var(--text-muted))' }}>
                    {s.cls}
                  </div>
                </div>
                <span
                  className="font-mono"
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {s.score}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Academic Overview */}
      <div className="dash-surface" style={cardStyle}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'একাডেমিক ওভারভিউ' : 'Academic Overview'}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {[
            {
              bn: 'উপস্থিতির হার',
              en: 'Attendance Rate',
              val: `${totalStudents > 0 ? Math.round((approvedStudents / totalStudents) * 90) : 0}%`,
              bar: totalStudents > 0 ? Math.round((approvedStudents / totalStudents) * 90) : 0,
              color: 'var(--brand)',
            },
            {
              bn: 'ভর্তির হার',
              en: 'Admission Rate',
              val: `${totalStudents > 0 ? Math.round((approvedStudents / totalStudents) * 100) : 0}%`,
              bar: totalStudents > 0 ? Math.round((approvedStudents / totalStudents) * 100) : 0,
              color: 'var(--brand)',
            },
            {
              bn: 'শিক্ষক-ছাত্র অনুপাত',
              en: 'Teacher-Student Ratio',
              val: totalTeachers > 0 ? `${(totalStudents / totalTeachers).toFixed(1)}:1` : '0',
              bar: totalTeachers > 0 ? Math.min(Math.round((totalStudents / totalTeachers) * 10), 100) : 0,
              color: 'var(--dash-muted, var(--text-secondary))',
            },
            {
              bn: 'সক্রিয় শিক্ষক',
              en: 'Active Teachers',
              val: `${activeTeachers}/${totalTeachers}`,
              bar: totalTeachers > 0 ? Math.round((activeTeachers / totalTeachers) * 100) : 0,
              color: 'var(--green)',
            },
          ].map((item) => (
            <div key={item.en}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.25rem',
                }}
              >
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {isBn ? item.bn : item.en}
                </span>
                <span
                  className="font-mono"
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {item.val}
                </span>
              </div>
              <div
                style={{
                  height: '0.25rem',
                  background: 'var(--border)',
                  borderRadius: '0.125rem',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${item.bar}%`,
                    background: item.color,
                    borderRadius: '0.125rem',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
