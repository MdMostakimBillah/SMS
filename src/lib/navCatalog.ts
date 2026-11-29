import { SUPER_ADMIN_ROUTES } from './superAdminRoutes'

export interface CatalogPageItem {
  key: string
  /** Relative segment under navBase (e.g. 'dashboard', 'students/admission', 'finance?view=dues') or absolute '/super-admin/...' when absolute=true. */
  path: string
  icon: string
  title: string
  titleBn: string
  permKey?: string
  isSub?: boolean
  parentKey?: string
  absolute?: boolean
}

export const ALL_INSTITUTION_PAGES: CatalogPageItem[] = [
  { key: 'dashboard', path: 'dashboard', icon: 'layout-dashboard', title: 'Dashboard', titleBn: 'ড্যাশবোর্ড', permKey: 'dashboard' },

  { key: 'classes', path: 'classes', icon: 'school', title: 'Classes & Sections', titleBn: 'শ্রেণি ও বিভাগ', permKey: 'classes' },

  { key: 'teachers', path: 'teachers', icon: 'graduation-cap', title: 'Teacher Management', titleBn: 'শিক্ষক ব্যবস্থাপনা', permKey: 'teachers' },
  { key: 'teachers-add', path: 'teachers/add', icon: 'user-plus', title: 'Add Teacher', titleBn: 'নতুন শিক্ষক', permKey: 'teachers', isSub: true, parentKey: 'teachers' },
  { key: 'teachers-all', path: 'teachers/all', icon: 'users', title: 'All Teachers', titleBn: 'সকল শিক্ষক', permKey: 'teachers', isSub: true, parentKey: 'teachers' },
  { key: 'teachers-departments', path: 'teachers/departments', icon: 'building-2', title: 'Departments', titleBn: 'বিভাগ', permKey: 'teachers', isSub: true, parentKey: 'teachers' },
  { key: 'teachers-subjects', path: 'teachers/subjects', icon: 'book-open', title: 'Subjects', titleBn: 'বিষয়', permKey: 'teachers', isSub: true, parentKey: 'teachers' },
  { key: 'teachers-designations', path: 'teachers/designations', icon: 'briefcase', title: 'Designations', titleBn: 'পদবি', permKey: 'teachers', isSub: true, parentKey: 'teachers' },
  { key: 'teachers-bulk-update', path: 'teachers/bulk-update', icon: 'layers', title: 'Teacher Bulk Update', titleBn: 'শিক্ষক বাল্ক আপডেট', permKey: 'teachers', isSub: true, parentKey: 'teachers' },

  { key: 'students', path: 'students', icon: 'users', title: 'Student Management', titleBn: 'ছাত্র ব্যবস্থাপনা', permKey: 'students' },
  { key: 'students-admission', path: 'students/admission', icon: 'user-plus', title: 'New Admission', titleBn: 'নতুন ভর্তি', permKey: 'students', isSub: true, parentKey: 'students' },
  { key: 'students-all', path: 'students/all', icon: 'users', title: 'All Students', titleBn: 'সকল ছাত্র', permKey: 'students', isSub: true, parentKey: 'students' },
  { key: 'students-update', path: 'students/update', icon: 'user-pen', title: 'Update Student', titleBn: 'তথ্য আপডেট', permKey: 'students', isSub: true, parentKey: 'students' },
  { key: 'students-bulk-update', path: 'students/bulk-update', icon: 'table-properties', title: 'Student Bulk Update', titleBn: 'ছাত্র বাল্ক আপডেট', permKey: 'students', isSub: true, parentKey: 'students' },
  { key: 'students-id-cards', path: 'students/id-cards', icon: 'id-card', title: 'ID Cards', titleBn: 'ID কার্ড', permKey: 'students', isSub: true, parentKey: 'students' },
  { key: 'students-promotion', path: 'students/promotion', icon: 'arrow-up-circle', title: 'Promotion', titleBn: 'প্রমোশন', permKey: 'students', isSub: true, parentKey: 'students' },

  { key: 'hr', path: 'hr', icon: 'briefcase', title: 'HR Management', titleBn: 'এইচআর ব্যবস্থাপনা', permKey: 'hr' },
  { key: 'attendance', path: 'attendance', icon: 'calendar-check', title: 'Attendance', titleBn: 'উপস্থিতি', permKey: 'attendance' },

  { key: 'exams', path: 'exams', icon: 'clipboard-list', title: 'Exams', titleBn: 'পরীক্ষা', permKey: 'exams' },
  { key: 'exams-planning', path: 'exams/planning', icon: 'settings', title: 'Exam Planning', titleBn: 'পরীক্ষার পরিকল্পনা', permKey: 'exams', isSub: true, parentKey: 'exams' },
  { key: 'exams-scheduling', path: 'exams/scheduling', icon: 'calendar', title: 'Exam Scheduling', titleBn: 'সময়সূচী', permKey: 'exams', isSub: true, parentKey: 'exams' },
  { key: 'exams-evaluation', path: 'exams/evaluation', icon: 'edit', title: 'Exam Evaluation', titleBn: 'মূল্যায়ন', permKey: 'exams', isSub: true, parentKey: 'exams' },
  { key: 'exams-results', path: 'exams/results', icon: 'bar-chart-2', title: 'Exam Results', titleBn: 'ফলাফল', permKey: 'exams', isSub: true, parentKey: 'exams' },
  { key: 'exams-marksheet', path: 'exams/marksheet', icon: 'graduation-cap', title: 'Marksheet', titleBn: 'মার্কশিট', permKey: 'exams', isSub: true, parentKey: 'exams' },
  { key: 'exams-omr', path: 'exams/omr', icon: 'file-text', title: 'OMR Sheet', titleBn: 'OMR শিট', permKey: 'exams', isSub: true, parentKey: 'exams' },

  { key: 'syllabus', path: 'syllabus', icon: 'book-open', title: 'Syllabus', titleBn: 'পাঠ্যক্রম', permKey: 'syllabus' },
  { key: 'assignments', path: 'assignments', icon: 'file-text', title: 'Assignments', titleBn: 'অ্যাসাইনমেন্ট', permKey: 'assignments' },
  { key: 'online', path: 'online', icon: 'video', title: 'Online Classes', titleBn: 'অনলাইন ক্লাস', permKey: 'online' },

  { key: 'finance', path: 'finance', icon: 'landmark', title: 'Finance', titleBn: 'অর্থ', permKey: 'finance' },
  { key: 'finance-structures', path: 'finance?view=structures', icon: 'layers', title: 'Fee Structures', titleBn: 'ফি কাঠামো', permKey: 'finance', isSub: true, parentKey: 'finance' },
  { key: 'finance-dues', path: 'finance?view=dues', icon: 'calendar-check', title: 'Due Fees', titleBn: 'বকেয়া ফি', permKey: 'finance', isSub: true, parentKey: 'finance' },
  { key: 'finance-collect', path: 'finance?view=collect', icon: 'wallet', title: 'Fee Collect', titleBn: 'ফি আদায়', permKey: 'finance', isSub: true, parentKey: 'finance' },
  { key: 'finance-payments', path: 'finance?view=payments', icon: 'file-text', title: 'Payment History', titleBn: 'পেমেন্ট ইতিহাস', permKey: 'finance', isSub: true, parentKey: 'finance' },
  { key: 'finance-waivers', path: 'finance?view=waivers', icon: 'award', title: 'Waivers', titleBn: 'ছাড়', permKey: 'finance', isSub: true, parentKey: 'finance' },
  { key: 'finance-reports', path: 'finance?view=reports', icon: 'bar-chart-2', title: 'Finance Reports', titleBn: 'অর্থ রিপোর্ট', permKey: 'finance', isSub: true, parentKey: 'finance' },
  { key: 'finance-inactive', path: 'finance?view=inactive', icon: 'briefcase', title: 'Inactive Dues', titleBn: 'নিষ্ক্রিয় বকেয়া', permKey: 'finance', isSub: true, parentKey: 'finance' },

  { key: 'payroll', path: 'payroll', icon: 'wallet', title: 'Payroll', titleBn: 'বেতন', permKey: 'payroll' },

  { key: 'store', path: 'store', icon: 'shopping-bag', title: 'School Store', titleBn: 'স্কুল স্টোর', permKey: 'store' },
  { key: 'store-categories', path: 'store?view=categories', icon: 'layers', title: 'Store Categories', titleBn: 'স্টোর ক্যাটাগরি', permKey: 'store', isSub: true, parentKey: 'store' },
  { key: 'store-products', path: 'store?view=products', icon: 'shopping-bag', title: 'Store Products', titleBn: 'স্টোর পণ্য', permKey: 'store', isSub: true, parentKey: 'store' },
  { key: 'store-sales', path: 'store?view=sales', icon: 'wallet', title: 'Store Sales', titleBn: 'স্টোর বিক্রয়', permKey: 'store', isSub: true, parentKey: 'store' },

  { key: 'expenses', path: 'expenses', icon: 'receipt', title: 'Expenses', titleBn: 'খরচ', permKey: 'finance.expenses' },
  { key: 'accounting-report', path: 'accounting-report', icon: 'bar-chart-2', title: 'Accounting Report', titleBn: 'হিসাব রিপোর্ট', permKey: 'accounting' },
  { key: 'library', path: 'library', icon: 'library', title: 'Library', titleBn: 'লাইব্রেরি', permKey: 'library' },
  { key: 'transport', path: 'transport', icon: 'bus', title: 'Transport', titleBn: 'পরিবহন', permKey: 'transport' },
  { key: 'hostel', path: 'hostel', icon: 'building-2', title: 'Hostel', titleBn: 'হোস্টেল', permKey: 'hostel' },
  { key: 'others-income', path: 'others-income', icon: 'hand-coins', title: 'Others Income', titleBn: 'অন্যান্য আয়', permKey: 'finance.others_income' },
  { key: 'messages', path: 'messages', icon: 'message-circle', title: 'Messages', titleBn: 'বার্তা', permKey: 'messages' },
  { key: 'notice', path: 'notice', icon: 'megaphone', title: 'Notice Board', titleBn: 'নোটিশ বোর্ড', permKey: 'notice' },
  { key: 'notifications', path: 'notifications', icon: 'bell', title: 'Notifications', titleBn: 'বিজ্ঞপ্তি', permKey: 'notifications' },
  { key: 'parent-portal', path: 'parent-portal', icon: 'home', title: 'Parent Portal', titleBn: 'অভিভাবক পোর্টাল' },
  { key: 'student-portal', path: 'student-portal', icon: 'user', title: 'Student Portal', titleBn: 'ছাত্র পোর্টাল' },
  { key: 'analytics', path: 'analytics', icon: 'bar-chart-2', title: 'Analytics', titleBn: 'বিশ্লেষণ' },
  { key: 'reports', path: 'reports', icon: 'file-bar-chart', title: 'Reports', titleBn: 'রিপোর্ট', permKey: 'reports' },

  { key: 'settings', path: 'settings', icon: 'settings', title: 'Settings', titleBn: 'সেটিংস', permKey: 'settings' },
  { key: 'settings-bookmarks', path: 'settings?panel=bookmarks', icon: 'star', title: 'Bookmark Settings', titleBn: 'বুকমার্ক সেটিংস', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-storage', path: 'settings?panel=storage', icon: 'building-2', title: 'Storage Settings', titleBn: 'স্টোরেজ সেটিংস', permKey: 'settings', isSub: true, parentKey: 'settings' },
]

export const SUPER_ADMIN_CATALOG_PAGES: CatalogPageItem[] = [
  { key: 'super-admin-home', path: '/super-admin', icon: 'crown', title: 'Super Admin Home', titleBn: 'সুপার অ্যাডমিন হোম', absolute: true },
  ...SUPER_ADMIN_ROUTES.map((r) => ({
    key: `sa-${r.id}`,
    path: r.path,
    icon: r.icon,
    title: r.label,
    titleBn: r.labelBn,
    isSub: true,
    parentKey: 'super-admin-home',
    absolute: true,
  })),
]

/** Map parent nav page segments (e.g. 'teachers') to their catalog subpages. */
export function getChildPagesForModule(moduleKey: string): CatalogPageItem[] {
  return ALL_INSTITUTION_PAGES.filter((p) => p.isSub && p.parentKey === moduleKey)
}

/** Normalize a bookmark URL path (strip trailing slashes while keeping root and query strings intact). */
export function normalizeBookmarkPath(rawPath: string): string {
  const trimmed = (rawPath || '').trim()
  if (!trimmed) return ''
  const qIdx = trimmed.indexOf('?')
  if (qIdx >= 0) {
    const pathname = trimmed.slice(0, qIdx).replace(/\/+$/, '') || '/'
    const search = trimmed.slice(qIdx)
    return `${pathname}${search}`
  }
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, '') : trimmed
}

/** Resolve full destination path from navBase + catalog item path. */
export function resolveCatalogPath(navBase: string, item: CatalogPageItem): string {
  if (item.absolute || item.path.startsWith('/')) {
    return normalizeBookmarkPath(item.path)
  }
  const cleanBase = (navBase || '').replace(/\/+$/, '')
  return normalizeBookmarkPath(`${cleanBase}/${item.path}`)
}

/**
 * Resolve display title and icon for any bookmarked or active route path.
 */
export function resolveBookmarkDisplayMeta(
  fullPath: string,
  navBase: string,
  isBn: boolean,
  navItemsMap?: Record<string, { label: string; icon: string }>
): { label: string; icon: string } {
  const normalized = normalizeBookmarkPath(fullPath)
  if (navItemsMap?.[normalized]) {
    return navItemsMap[normalized]
  }

  for (const sa of SUPER_ADMIN_CATALOG_PAGES) {
    if (normalizeBookmarkPath(sa.path) === normalized) {
      return { label: isBn ? sa.titleBn : sa.title, icon: sa.icon }
    }
  }

  const cleanBase = (navBase || '').replace(/\/+$/, '')
  const rel = cleanBase && normalized.startsWith(`${cleanBase}/`)
    ? normalized.slice(cleanBase.length + 1)
    : normalized.replace(/^\/(i\/[^/]+\/[^/]+|super-admin\/admin|super-admin\/viewing\/[^/]+)\/?/, '')

  const exactItem = ALL_INSTITUTION_PAGES.find((p) => p.path === rel)
  if (exactItem) {
    return { label: isBn ? exactItem.titleBn : exactItem.title, icon: exactItem.icon }
  }

  const relPathOnly = rel.split('?')[0]
  const baseMatch = ALL_INSTITUTION_PAGES.find((p) => p.path === relPathOnly)
  if (baseMatch) {
    const suffix = rel.includes('?') ? ` (${new URLSearchParams(rel.split('?')[1]).get('view') || new URLSearchParams(rel.split('?')[1]).get('panel') || ''})` : ''
    return { label: `${isBn ? baseMatch.titleBn : baseMatch.title}${suffix}`, icon: baseMatch.icon }
  }

  // Fallback: turn trailing path segment into readable title
  const pathPart = normalized.split('?')[0]
  const lastSeg = pathPart.split('/').filter(Boolean).pop() || 'Page'
  const pretty = lastSeg
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
  return { label: pretty, icon: 'star' }
}
