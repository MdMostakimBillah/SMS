import React, { useState } from 'react'
import { ChevronDown, CalendarDays, AlertTriangle, Trash2 } from 'lucide-react'
import ModernCheckbox from '@/components/ui/ModernCheckbox'
import type { TodoTask } from '@/store/todoStore'
import type { Teacher } from '@/pages/teachers/types'

interface Props {
  isBn: boolean
  todos: TodoTask[]
  teachers: Teacher[]
  selectedTeacherId: string
  setSelectedTeacherId: (id: string) => void
  updateTodo: (id: string, updates: Partial<TodoTask>) => void
  deleteTodo?: (id: string) => void
  cardStyle: React.CSSProperties
  sectionHead?: (color: string) => React.ReactNode
  col2: string
  gap: string
}

export const TodoSection: React.FC<Props> = ({
  isBn,
  todos,
  teachers,
  selectedTeacherId,
  setSelectedTeacherId,
  updateTodo,
  deleteTodo,
  cardStyle,
  col2,
  gap,
}) => {
  const [showTeacherPicker, setShowTeacherPicker] = useState(false)

  const activeTeachers = teachers.filter((t) => t.status === 'active')

  const filtered =
    selectedTeacherId === 'all'
      ? todos
      : todos.filter((t) => t.assignedTo.length === 0 || t.assignedTo.includes(selectedTeacherId))

  const total = filtered.length
  const pending = filtered.filter((t) => t.status === 'pending').length
  const inProgress = filtered.filter((t) => t.status === 'in-progress').length
  const completed = filtered.filter((t) => t.status === 'completed').length
  const overdue = filtered.filter(
    (t) => t.dueDate && t.dueDate < new Date().toISOString().split('T')[0] && t.status !== 'completed'
  ).length
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0

  return (
    <div className="gsap-fade-up" style={{ display: 'grid', gridTemplateColumns: col2, gap }}>
      {/* Tasks List */}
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
            {isBn ? 'আমার কাজ' : 'My Tasks'}
          </span>

          {/* Teacher Selector */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="dash-focus"
              onClick={() => setShowTeacherPicker(!showTeacherPicker)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.375rem',
                padding: '0.25rem 0.5rem',
                height: '1.75rem',
                borderRadius: '0.5rem',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                fontSize: '0.75rem',
                cursor: 'pointer',
                fontWeight: 500,
              }}
            >
              {selectedTeacherId === 'all'
                ? isBn
                  ? 'সকল কর্মচারী'
                  : 'All Staff'
                : teachers.find((t) => t.id === selectedTeacherId)?.nameEn || 'Teacher'}
              <ChevronDown size={12} strokeWidth={1.5} />
            </button>

            {showTeacherPicker && (
              <div
                className="dash-surface"
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  zIndex: 20,
                  maxHeight: '12rem',
                  overflow: 'auto',
                  boxShadow: 'var(--shadow-md)',
                  marginTop: '0.25rem',
                  minWidth: '11rem',
                  padding: '0.25rem',
                }}
              >
                <div
                  className="dash-row"
                  style={{
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.75rem',
                    cursor: 'pointer',
                    color: selectedTeacherId === 'all' ? 'var(--brand)' : 'var(--text-secondary)',
                    fontWeight: selectedTeacherId === 'all' ? 500 : 400,
                    borderBottom: '1px solid var(--border)',
                    borderRadius: '0.375rem',
                  }}
                  onClick={() => {
                    setSelectedTeacherId('all')
                    setShowTeacherPicker(false)
                  }}
                >
                  {isBn ? 'সকল কর্মচারী' : 'All Staff'}
                </div>
                {activeTeachers.map((t) => (
                  <div
                    key={t.id}
                    className="dash-row"
                    style={{
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                      color: selectedTeacherId === t.id ? 'var(--brand)' : 'var(--text-primary)',
                      fontWeight: selectedTeacherId === t.id ? 500 : 400,
                      background: selectedTeacherId === t.id ? 'var(--brand-light)' : 'transparent',
                      borderRadius: '0.375rem',
                    }}
                    onClick={() => {
                      setSelectedTeacherId(t.id)
                      setShowTeacherPicker(false)
                    }}
                  >
                    {t.nameEn}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            maxHeight: '16rem',
            overflow: 'auto',
          }}
        >
          {todos.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.5rem 0',
                color: 'var(--dash-muted, var(--text-muted))',
                fontSize: '0.75rem',
              }}
            >
              {isBn ? 'কোনো কাজ নেই' : 'No tasks yet'}
            </div>
          ) : filtered.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.5rem 0',
                color: 'var(--dash-muted, var(--text-muted))',
                fontSize: '0.75rem',
              }}
            >
              {isBn ? 'এই শিক্ষকের জন্য কাজ নেই' : 'No tasks for this teacher'}
            </div>
          ) : (
            [...filtered]
              .sort((a, b) => {
                const priorityOrder = { high: 0, medium: 1, low: 2 }
                return priorityOrder[a.priority] - priorityOrder[b.priority]
              })
              .map((task) => {
                const isOverdue =
                  task.dueDate &&
                  task.dueDate < new Date().toISOString().split('T')[0] &&
                  task.status !== 'completed'

                return (
                  <div
                    key={task.id}
                    className="dash-row"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.75rem',
                      padding: '0.5rem 0.75rem',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <ModernCheckbox
                      checked={task.status === 'completed'}
                      onChange={() =>
                        updateTodo(task.id, {
                          status: task.status === 'completed' ? 'pending' : 'completed',
                          completedAt:
                            task.status === 'completed' ? undefined : new Date().toISOString(),
                        })
                      }
                      color="brand"
                      size="xs"
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 500,
                            color:
                              task.status === 'completed'
                                ? 'var(--dash-muted, var(--text-muted))'
                                : 'var(--text-primary)',
                            textDecoration: task.status === 'completed' ? 'line-through' : 'none',
                          }}
                        >
                          {isBn ? task.titleBn : task.title}
                        </span>
                        <span
                          className="font-mono"
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 500,
                            color:
                              task.priority === 'high'
                                ? 'var(--red)'
                                : task.priority === 'medium'
                                  ? 'var(--amber)'
                                  : 'var(--dash-muted, var(--text-muted))',
                          }}
                        >
                          {task.priority === 'high'
                            ? isBn
                              ? 'বেশি'
                              : 'High'
                            : task.priority === 'medium'
                              ? isBn
                                ? 'মাঝারি'
                                : 'Medium'
                              : isBn
                                ? 'কম'
                                : 'Low'}
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          marginTop: '0.25rem',
                        }}
                      >
                        <span
                          className="font-mono"
                          style={{
                            fontSize: '0.6875rem',
                            color: isOverdue ? 'var(--red)' : 'var(--dash-muted, var(--text-muted))',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <CalendarDays size={11} strokeWidth={1.5} />
                          {task.dueDate
                            ? new Date(task.dueDate).toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
                                month: 'short',
                                day: 'numeric',
                              })
                            : '—'}
                        </span>
                        <span
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 400,
                            color:
                              task.status === 'completed'
                                ? 'var(--green)'
                                : task.status === 'in-progress'
                                  ? 'var(--brand)'
                                  : 'var(--text-secondary)',
                          }}
                        >
                          {task.status === 'completed'
                            ? isBn
                              ? 'সম্পন্ন'
                              : 'Done'
                            : task.status === 'in-progress'
                              ? isBn
                                ? 'চলমান'
                                : 'In Progress'
                              : isBn
                                ? 'বাকি'
                                : 'Pending'}
                        </span>
                      </div>
                    </div>

                    {deleteTodo && (
                      <button
                        type="button"
                        className="dash-focus"
                        aria-label={isBn ? 'কাজটি মুছুন' : 'Delete task'}
                        onClick={(e) => {
                          e.stopPropagation()
                          deleteTodo(task.id)
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--dash-muted, var(--text-muted))',
                          cursor: 'pointer',
                          padding: '0.25rem',
                          borderRadius: '0.375rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'color 150ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = 'var(--red)'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = 'var(--dash-muted, var(--text-muted))'
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                )
              })
          )}
        </div>
      </div>

      {/* Task Summary */}
      <div className="dash-surface" style={cardStyle}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'কাজের সারসংক্ষেপ' : 'Task Summary'}
          </span>
          <span
            className="font-mono"
            style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}
          >
            {pct}%
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {/* Progress bar */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: '0.25rem',
              }}
            >
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {isBn ? 'সম্পন্ন' : 'Completed'}
              </span>
              <span
                className="font-mono"
                style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}
              >
                {completed}/{total}
              </span>
            </div>
            <div
              style={{
                height: '0.375rem',
                background: 'var(--border)',
                borderRadius: '0.25rem',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${pct}%`,
                  background: 'var(--brand)',
                  borderRadius: '0.25rem',
                }}
              />
            </div>
          </div>

          {/* Stats grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            {[
              { label: isBn ? 'মোট' : 'Total', value: total, dot: 'var(--text-secondary)' },
              { label: isBn ? 'বাকি' : 'Pending', value: pending, dot: 'var(--amber)' },
              { label: isBn ? 'চলমান' : 'In Progress', value: inProgress, dot: 'var(--brand)' },
              { label: isBn ? 'সম্পন্ন' : 'Done', value: completed, dot: 'var(--green)' },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '0.5rem',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border)',
                }}
              >
                <div
                  style={{
                    width: '0.375rem',
                    height: '0.375rem',
                    borderRadius: '50%',
                    background: item.dot,
                    flexShrink: 0,
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.9375rem',
                      fontWeight: 500,
                      color: 'var(--text-primary)',
                      lineHeight: 1.2,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {item.value}
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: 'var(--text-secondary)' }}>
                    {item.label}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {overdue > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.5rem 0.75rem',
                borderRadius: '0.5rem',
                background: 'var(--red-light)',
                border: '1px solid rgba(239,68,68,0.2)',
              }}
            >
              <AlertTriangle size={14} strokeWidth={1.5} color="var(--red)" />
              <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--red)', fontVariantNumeric: 'tabular-nums' }}>
                {overdue} {isBn ? 'টি কাজ বিলম্বিত' : 'overdue task(s)'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
