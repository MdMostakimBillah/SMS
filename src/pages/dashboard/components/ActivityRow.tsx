import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useNavPath } from '@/hooks/useNavPath'
import {
  CheckCircle2,
  Clock,
  UserX,
  ClipboardList,
  Users,
  FlaskConical,
  Award,
} from 'lucide-react'
import type { StudentAdmission } from '@/pages/students/admission/types'

interface Props {
  isBn: boolean
  recentStudents: StudentAdmission[]
  cardStyle: React.CSSProperties
  sectionHead?: (color: string) => React.ReactNode
  col2: string
  gap: string
}

export const ActivityRow: React.FC<Props> = ({
  isBn,
  recentStudents,
  cardStyle,
  col2,
  gap,
}) => {
  const navigate = useNavigate()
  const nav = useNavPath()

  return (
    <div className="gsap-fade-up" style={{ display: 'grid', gridTemplateColumns: col2, gap }}>
      {/* Recent Admissions */}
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
            {isBn ? 'সাম্প্রতিক ভর্তি' : 'Recent Admissions'}
          </span>
          <button
            type="button"
            className="dash-focus"
            onClick={() => navigate(nav('/students/all'))}
            style={{
              background: 'transparent',
              border: 'none',
              fontSize: '0.75rem',
              color: 'var(--brand)',
              cursor: 'pointer',
              fontWeight: 500,
              padding: '0.125rem 0.25rem',
              borderRadius: '0.25rem',
            }}
          >
            {isBn ? 'সব →' : 'All →'}
          </button>
        </div>

        {recentStudents.length === 0 ? (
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {recentStudents.map((s) => (
              <button
                key={s.id}
                type="button"
                className="dash-row dash-focus"
                onClick={() => navigate(nav('/students/all'), { state: { studentId: s.id } })}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.5rem 0.75rem',
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    width: '1.5rem',
                    height: '1.5rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color:
                      s.status === 'approved'
                        ? 'var(--green)'
                        : s.status === 'pending'
                          ? 'var(--amber)'
                          : 'var(--red)',
                    flexShrink: 0,
                  }}
                >
                  {s.status === 'approved' ? (
                    <CheckCircle2 size={15} strokeWidth={1.5} />
                  ) : s.status === 'pending' ? (
                    <Clock size={15} strokeWidth={1.5} />
                  ) : (
                    <UserX size={15} strokeWidth={1.5} />
                  )}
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
                    {s.nameEn}
                  </div>
                  <div
                    className="font-mono"
                    style={{
                      fontSize: '0.6875rem',
                      color: 'var(--dash-muted, var(--text-muted))',
                      marginTop: '0.125rem',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {isBn ? `শ্রেণি ${s.class} ${s.section}` : `Class ${s.class} ${s.section}`}
                    {' · '}
                    {s.status === 'approved'
                      ? isBn
                        ? 'ভর্তি নিশ্চিত'
                        : 'Enrolled'
                      : s.status === 'pending'
                        ? isBn
                          ? 'অপেক্ষমান'
                          : 'Pending'
                        : isBn
                          ? 'বাতিল'
                          : 'Rejected'}
                  </div>
                </div>
                <span
                  className="font-mono"
                  style={{
                    fontSize: '0.6875rem',
                    color: 'var(--dash-muted, var(--text-muted))',
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {s.createdAt}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Events */}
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
            {isBn ? 'আসন্ন ইভেন্ট' : 'Upcoming Events'}
          </span>
          <button
            type="button"
            className="dash-focus"
            onClick={() => navigate(nav('/notice'))}
            style={{
              background: 'transparent',
              border: 'none',
              fontSize: '0.75rem',
              color: 'var(--brand)',
              cursor: 'pointer',
              fontWeight: 500,
              padding: '0.125rem 0.25rem',
              borderRadius: '0.25rem',
            }}
          >
            {isBn ? 'ক্যালেন্ডার →' : 'Calendar →'}
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {[
            {
              bn: 'বার্ষিক পরীক্ষা শুরু',
              en: 'Annual Exam begins',
              dbn: '২০ মে',
              den: 'May 20',
              icon: <ClipboardList size={15} strokeWidth={1.5} />,
              path: '/exams',
            },
            {
              bn: 'অভিভাবক-শিক্ষক সভা',
              en: 'Parent-Teacher Meeting',
              dbn: '২৪ মে',
              den: 'May 24',
              icon: <Users size={15} strokeWidth={1.5} />,
              path: '/notice',
            },
            {
              bn: 'বিজ্ঞান মেলা ২০২৬',
              en: 'Science Fair 2026',
              dbn: '২ জুন',
              den: 'Jun 2',
              icon: <FlaskConical size={15} strokeWidth={1.5} />,
              path: '/notice',
            },
            {
              bn: 'টার্ম ২ ফলাফল',
              en: 'Term 2 Result',
              dbn: '১৫ জুন',
              den: 'Jun 15',
              icon: <Award size={15} strokeWidth={1.5} />,
              path: '/exams/results',
            },
          ].map((ev, i) => (
            <button
              key={i}
              type="button"
              className="dash-row dash-focus"
              onClick={() => navigate(nav(ev.path))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.5rem 0.75rem',
                width: '100%',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  width: '1.5rem',
                  height: '1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--dash-muted, var(--text-secondary))',
                  flexShrink: 0,
                }}
              >
                {ev.icon}
              </div>
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {isBn ? ev.bn : ev.en}
              </div>
              <span
                className="font-mono"
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 500,
                  color: 'var(--text-secondary)',
                  fontVariantNumeric: 'tabular-nums',
                  flexShrink: 0,
                }}
              >
                {isBn ? ev.dbn : ev.den}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
