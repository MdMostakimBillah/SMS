import React from 'react'
import { Search } from 'lucide-react'
import { inputCls, selectCls } from '@/lib/styles'
import type { ClassInfo } from '@/store/classStore'
import type { ExamConfig } from '@/store/examStore'
import type { ReportCategory, ReportFilterState } from '../types'

interface ReportFilterBarProps {
  isBn: boolean
  category: ReportCategory
  filters: ReportFilterState
  onChange: (patch: Partial<ReportFilterState>) => void
  classes: ClassInfo[]
  exams: ExamConfig[]
}

export const ReportFilterBar = React.memo(function ReportFilterBar({
  isBn,
  category,
  filters,
  onChange,
  classes,
  exams,
}: ReportFilterBarProps) {
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5 shadow-2xs flex flex-wrap items-center gap-2.5">
      {/* Search input */}
      <div className="relative flex-1 min-w-[12rem]">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
        <input
          type="text"
          value={filters.search}
          onChange={(e) => onChange({ search: e.target.value })}
          placeholder={isBn ? 'নাম, আইডি বা বিবরণ দিয়ে খুঁজুন...' : 'Search by name, ID or details...'}
          className={`${inputCls} w-full pl-8`}
        />
      </div>

      {/* Category-specific filters */}
      {category === 'attendance' && (
        <select
          value={filters.personType}
          onChange={(e) => onChange({ personType: e.target.value as 'students' | 'teachers' })}
          aria-label={isBn ? 'ধরন নির্বাচন' : 'Person Type'}
          className={selectCls}
        >
          <option value="students">{isBn ? 'শিক্ষার্থী' : 'Students'}</option>
          <option value="teachers">{isBn ? 'শিক্ষক ও স্টাফ' : 'Teachers & Staff'}</option>
        </select>
      )}

      {(category === 'students' ||
        category === 'exams' ||
        (category === 'attendance' && filters.personType === 'students')) && (
        <select
          value={filters.classFilter}
          onChange={(e) => onChange({ classFilter: e.target.value })}
          aria-label={isBn ? 'শ্রেণি নির্বাচন' : 'Select Class'}
          className={selectCls}
        >
          <option value="all">{isBn ? 'সকল শ্রেণি' : 'All Classes'}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.name}>
              {isBn ? c.nameBn || c.name : c.name}
            </option>
          ))}
        </select>
      )}

      {category === 'exams' && (
        <select
          value={filters.examId}
          onChange={(e) => onChange({ examId: e.target.value })}
          aria-label={isBn ? 'পরীক্ষা নির্বাচন' : 'Select Exam'}
          className={selectCls}
        >
          <option value="all">{isBn ? 'সকল পরীক্ষা' : 'All Exams'}</option>
          {exams.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {isBn ? ex.nameBn || ex.name : ex.name}
            </option>
          ))}
        </select>
      )}

      {category === 'finance' && (
        <select
          value={filters.financeType}
          onChange={(e) =>
            onChange({ financeType: e.target.value as ReportFilterState['financeType'] })
          }
          aria-label={isBn ? 'লেনদেনের ধরন' : 'Transaction Type'}
          className={selectCls}
        >
          <option value="all">{isBn ? 'সকল লেনদেন' : 'All Transactions'}</option>
          <option value="fee">{isBn ? 'শিক্ষার্থী ফি' : 'Fee Payments'}</option>
          <option value="expense">{isBn ? 'খরচ' : 'Expenses'}</option>
          <option value="other">{isBn ? 'অন্যান্য আয়' : 'Other Income'}</option>
          <option value="store">{isBn ? 'স্টোর বিক্রয়' : 'Store Sales'}</option>
        </select>
      )}

      {(category === 'students' || category === 'teachers' || category === 'exams') && (
        <select
          value={filters.statusFilter}
          onChange={(e) => onChange({ statusFilter: e.target.value })}
          aria-label={isBn ? 'স্ট্যাটাস ফিল্টার' : 'Status Filter'}
          className={selectCls}
        >
          <option value="all">{isBn ? 'সকল অবস্থা' : 'All Status'}</option>
          {category === 'students' && (
            <>
              <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
              <option value="pending">{isBn ? 'অপেক্ষমাণ' : 'Pending'}</option>
              <option value="inactive">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
            </>
          )}
          {category === 'teachers' && (
            <>
              <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
              <option value="on-leave">{isBn ? 'ছুটিতে' : 'On Leave'}</option>
              <option value="inactive">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
            </>
          )}
          {category === 'exams' && (
            <>
              <option value="passed">{isBn ? 'উত্তীর্ণ' : 'Passed'}</option>
              <option value="failed">{isBn ? 'অনুত্তীর্ণ' : 'Failed'}</option>
            </>
          )}
        </select>
      )}

      {(category === 'attendance' || category === 'finance') && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <input
            type="date"
            value={filters.fromDate}
            onChange={(e) => onChange({ fromDate: e.target.value })}
            aria-label={isBn ? 'শুরুর তারিখ' : 'From Date'}
            className={inputCls}
          />
          <span className="text-xs text-[var(--text-muted)]">–</span>
          <input
            type="date"
            value={filters.toDate}
            onChange={(e) => onChange({ toDate: e.target.value })}
            aria-label={isBn ? 'শেষের তারিখ' : 'To Date'}
            className={inputCls}
          />
        </div>
      )}
    </div>
  )
})
