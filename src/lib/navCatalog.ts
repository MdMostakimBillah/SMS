import { SUPER_ADMIN_ROUTES } from './superAdminRoutes'

export interface CatalogPageItem {
  key: string
  /** Relative segment under navBase (e.g. 'dashboard', 'students/admission', 'finance?view=dues') or absolute '/super-admin/...' when absolute=true. */
  path: string
  icon: string
  title: string
  titleBn: string
  permKey?: string
  tabPerm?: string
  adminOnly?: boolean
  isSub?: boolean
  parentKey?: string
  absolute?: boolean
}

export const ALL_INSTITUTION_PAGES: CatalogPageItem[] = [
  { key: 'dashboard', path: 'dashboard', icon: 'layout-dashboard', title: 'Dashboard', titleBn: 'ড্যাশবোর্ড', permKey: 'dashboard' },

  { key: 'classes', path: 'classes', icon: 'school', title: 'Classes & Sections', titleBn: 'শ্রেণি ও বিভাগ', permKey: 'classes' },
  { key: 'classes-institution', path: 'classes?view=institution', icon: 'building-2', title: 'Institution Setup', titleBn: 'প্রতিষ্ঠান তথ্য', permKey: 'classes', isSub: true, parentKey: 'classes' },
  { key: 'classes-manage', path: 'classes?view=classes', icon: 'school', title: 'Classes & Sections List', titleBn: 'শ্রেণি ও শাখা তালিকা', permKey: 'classes', isSub: true, parentKey: 'classes' },
  { key: 'classes-routine', path: 'classes?view=routine', icon: 'calendar', title: 'Class Routine', titleBn: 'ক্লাস রুটিন', permKey: 'classes', isSub: true, parentKey: 'classes' },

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
  { key: 'hr-overview', path: 'hr?view=overview', icon: 'layout-dashboard', title: 'HR Overview', titleBn: 'এইচআর সারসংক্ষেপ', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-decisions', path: 'hr?view=decisions', icon: 'clipboard-list', title: 'HR Decisions', titleBn: 'এইচআর সিদ্ধান্ত', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-increment', path: 'hr?view=increment', icon: 'arrow-up-circle', title: 'Salary Increment', titleBn: 'বেতন বৃদ্ধি', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-bonus', path: 'hr?view=bonus', icon: 'award', title: 'Bonus', titleBn: 'বোনাস', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-promotion', path: 'hr?view=promotion', icon: 'graduation-cap', title: 'Staff Promotion', titleBn: 'পদোন্নতি', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-facilities', path: 'hr?view=facilities', icon: 'layers', title: 'HR Facilities', titleBn: 'সুবিধাসমূহ', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-salary-setup', path: 'hr?view=salary-setup', icon: 'wallet', title: 'Salary Setup', titleBn: 'বেতন কাঠামো', permKey: 'hr', isSub: true, parentKey: 'hr' },
  { key: 'hr-fund', path: 'hr?view=fund', icon: 'landmark', title: 'PF & Fund', titleBn: 'ফান্ড ও সঞ্চয়', permKey: 'hr', isSub: true, parentKey: 'hr' },

  { key: 'attendance', path: 'attendance', icon: 'calendar-check', title: 'Attendance', titleBn: 'উপস্থিতি', permKey: 'attendance' },
  { key: 'attendance-today', path: 'attendance?view=today', icon: 'calendar-check', title: 'Today Attendance', titleBn: 'আজকের উপস্থিতি', permKey: 'attendance', isSub: true, parentKey: 'attendance' },
  { key: 'attendance-student', path: 'attendance?view=student', icon: 'users', title: 'Student Attendance', titleBn: 'ছাত্র উপস্থিতি', permKey: 'attendance', isSub: true, parentKey: 'attendance' },
  { key: 'attendance-employee', path: 'attendance?view=employee', icon: 'briefcase', title: 'Employee Attendance', titleBn: 'কর্মচারী উপস্থিতি', permKey: 'attendance', isSub: true, parentKey: 'attendance' },
  { key: 'attendance-device', path: 'attendance?view=device', icon: 'settings', title: 'Attendance Devices', titleBn: 'উপস্থিতি ডিভাইস', permKey: 'attendance', isSub: true, parentKey: 'attendance' },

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
  { key: 'store-categories', path: 'store?view=categories', icon: 'layers', title: 'Store Categories', titleBn: 'স্টোর ক্যাটাগরি', permKey: 'store', tabPerm: 'categories', isSub: true, parentKey: 'store' },
  { key: 'store-products', path: 'store?view=products', icon: 'shopping-bag', title: 'Store Products', titleBn: 'স্টোর পণ্য', permKey: 'store', tabPerm: 'products', isSub: true, parentKey: 'store' },
  { key: 'store-sales', path: 'store?view=sales', icon: 'wallet', title: 'Store Sales', titleBn: 'স্টোর বিক্রয়', permKey: 'store', tabPerm: 'sales', isSub: true, parentKey: 'store' },
  { key: 'store-reports', path: 'store?view=reports', icon: 'bar-chart-2', title: 'Store Reports', titleBn: 'স্টোর রিপোর্ট', permKey: 'store', tabPerm: 'reports', isSub: true, parentKey: 'store' },

  { key: 'expenses', path: 'expenses', icon: 'receipt', title: 'Expenses', titleBn: 'খরচ', permKey: 'finance.expenses' },
  { key: 'expenses-categories', path: 'expenses?view=categories', icon: 'layers', title: 'Expense Categories', titleBn: 'খরচের ক্যাটাগরি', permKey: 'finance.expenses', tabPerm: 'categories', isSub: true, parentKey: 'expenses' },
  { key: 'expenses-list', path: 'expenses?view=expenses', icon: 'receipt', title: 'Expense Entries', titleBn: 'খরচের তালিকা', permKey: 'finance.expenses', tabPerm: 'expenses', isSub: true, parentKey: 'expenses' },
  { key: 'expenses-recurring', path: 'expenses?view=recurring', icon: 'calendar', title: 'Recurring Expenses', titleBn: 'নিয়মিত খরচ', permKey: 'finance.expenses', tabPerm: 'recurring', isSub: true, parentKey: 'expenses' },

  { key: 'accounting-report', path: 'accounting-report', icon: 'bar-chart-2', title: 'Accounting Report', titleBn: 'হিসাব রিপোর্ট', permKey: 'accounting' },

  { key: 'library', path: 'library', icon: 'library', title: 'Library', titleBn: 'লাইব্রেরি', permKey: 'library' },
  { key: 'library-dashboard', path: 'library?view=dashboard', icon: 'layout-dashboard', title: 'Library Overview', titleBn: 'লাইব্রেরি ড্যাশবোর্ড', permKey: 'library', tabPerm: 'dashboard', isSub: true, parentKey: 'library' },
  { key: 'library-books', path: 'library?view=books', icon: 'book-open', title: 'Books Catalog', titleBn: 'বই তালিকা', permKey: 'library', tabPerm: 'books', isSub: true, parentKey: 'library' },
  { key: 'library-categories', path: 'library?view=categories', icon: 'layers', title: 'Book Categories', titleBn: 'বই ক্যাটাগরি', permKey: 'library', tabPerm: 'categories', isSub: true, parentKey: 'library' },
  { key: 'library-issue', path: 'library?view=issue', icon: 'hand-coins', title: 'Issue Book', titleBn: 'বই ইস্যু', permKey: 'library', tabPerm: 'issue', isSub: true, parentKey: 'library' },
  { key: 'library-return', path: 'library?view=return', icon: 'edit', title: 'Return Book', titleBn: 'বই ফেরত', permKey: 'library', tabPerm: 'return', isSub: true, parentKey: 'library' },
  { key: 'library-borrowed', path: 'library?view=borrowed', icon: 'clipboard-list', title: 'Borrowed Books', titleBn: 'ধার দেওয়া বই', permKey: 'library', tabPerm: 'borrowed', isSub: true, parentKey: 'library' },
  { key: 'library-overdue', path: 'library?view=overdue', icon: 'bell', title: 'Overdue Books', titleBn: 'বিলম্বিত বই', permKey: 'library', tabPerm: 'overdue', isSub: true, parentKey: 'library' },
  { key: 'library-digital', path: 'library?view=digital', icon: 'globe', title: 'Digital Library', titleBn: 'ডিজিটাল লাইব্রেরি', permKey: 'library', tabPerm: 'digital', isSub: true, parentKey: 'library' },
  { key: 'library-reading', path: 'library?view=reading', icon: 'book-open', title: 'Reading Room', titleBn: 'পড়ার কক্ষ', permKey: 'library', tabPerm: 'reading', isSub: true, parentKey: 'library' },
  { key: 'library-profiles', path: 'library?view=profiles', icon: 'users', title: 'Member Profiles', titleBn: 'সদস্য প্রোফাইল', permKey: 'library', tabPerm: 'profiles', isSub: true, parentKey: 'library' },
  { key: 'library-history', path: 'library?view=history', icon: 'file-text', title: 'Borrow History', titleBn: 'ধার ইতিহাস', permKey: 'library', tabPerm: 'history', isSub: true, parentKey: 'library' },
  { key: 'library-transactions', path: 'library?view=transactions', icon: 'wallet', title: 'Library Transactions', titleBn: 'লাইব্রেরি লেনদেন', permKey: 'library', tabPerm: 'transactions', isSub: true, parentKey: 'library' },
  { key: 'library-reports', path: 'library?view=reports', icon: 'bar-chart-2', title: 'Library Reports', titleBn: 'লাইব্রেরি রিপোর্ট', permKey: 'library', tabPerm: 'reports', isSub: true, parentKey: 'library' },
  { key: 'library-settings', path: 'library?view=settings', icon: 'settings', title: 'Library Settings', titleBn: 'লাইব্রেরি সেটিংস', permKey: 'library', tabPerm: 'settings', isSub: true, parentKey: 'library' },

  { key: 'transport', path: 'transport', icon: 'bus', title: 'Transport', titleBn: 'পরিবহন', permKey: 'transport' },
  { key: 'transport-vehicles', path: 'transport?view=vehicles', icon: 'bus', title: 'Vehicles', titleBn: 'যানবাহন', permKey: 'transport', tabPerm: 'vehicles', isSub: true, parentKey: 'transport' },
  { key: 'transport-routes', path: 'transport?view=routes', icon: 'globe', title: 'Transport Routes', titleBn: 'রুট তালিকা', permKey: 'transport', tabPerm: 'routes', isSub: true, parentKey: 'transport' },
  { key: 'transport-students', path: 'transport?view=students', icon: 'users', title: 'Transport Students', titleBn: 'পরিবহন ছাত্র', permKey: 'transport', tabPerm: 'students', isSub: true, parentKey: 'transport' },

  { key: 'hostel', path: 'hostel', icon: 'building-2', title: 'Hostel', titleBn: 'হোস্টেল', permKey: 'hostel' },
  { key: 'hostel-rooms', path: 'hostel?view=rooms', icon: 'home', title: 'Hostel Rooms', titleBn: 'হোস্টেল রুম', permKey: 'hostel', tabPerm: 'rooms', isSub: true, parentKey: 'hostel' },
  { key: 'hostel-students', path: 'hostel?view=students', icon: 'users', title: 'Hostel Students', titleBn: 'হোস্টেল ছাত্র', permKey: 'hostel', tabPerm: 'students', isSub: true, parentKey: 'hostel' },

  { key: 'others-income', path: 'others-income', icon: 'hand-coins', title: 'Others Income', titleBn: 'অন্যান্য আয়', permKey: 'finance.others_income' },
  { key: 'others-income-types', path: 'others-income?view=types', icon: 'layers', title: 'Income Categories', titleBn: 'আয়ের ক্যাটাগরি', permKey: 'finance.others_income', isSub: true, parentKey: 'others-income' },
  { key: 'others-income-assignments', path: 'others-income?view=assignments', icon: 'users', title: 'Income Assignments', titleBn: 'ছাত্র অ্যাসাইনমেন্ট', permKey: 'finance.others_income', isSub: true, parentKey: 'others-income' },

  { key: 'messages', path: 'messages', icon: 'message-circle', title: 'Messages', titleBn: 'বার্তা', permKey: 'messages' },
  { key: 'notice', path: 'notice', icon: 'megaphone', title: 'Notice Board', titleBn: 'নোটিশ বোর্ড', permKey: 'notice' },
  { key: 'notifications', path: 'notifications', icon: 'bell', title: 'Notifications', titleBn: 'বিজ্ঞপ্তি', permKey: 'notifications' },
  { key: 'parent-portal', path: 'parent-portal', icon: 'home', title: 'Parent Portal', titleBn: 'অভিভাবক পোর্টাল' },
  { key: 'student-portal', path: 'student-portal', icon: 'user', title: 'Student Portal', titleBn: 'ছাত্র পোর্টাল' },
  { key: 'analytics', path: 'analytics', icon: 'bar-chart-2', title: 'Analytics', titleBn: 'বিশ্লেষণ' },
  { key: 'reports', path: 'reports', icon: 'file-bar-chart', title: 'Reports', titleBn: 'রিপোর্ট', permKey: 'reports' },

  { key: 'settings', path: 'settings', icon: 'settings', title: 'Settings', titleBn: 'সেটিংস', permKey: 'settings' },
  { key: 'settings-language-region', path: 'settings?panel=language-region', icon: 'globe', title: 'Language & Region', titleBn: 'ভাষা ও অঞ্চল', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-theme-display', path: 'settings?panel=theme-display', icon: 'edit', title: 'Theme & Display', titleBn: 'থিম ও প্রদর্শন', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-shortcuts-nav', path: 'settings?panel=shortcuts-nav', icon: 'layers', title: 'Shortcuts & Navigation', titleBn: 'শর্টকাট ও নেভিগেশন', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-default-home', path: 'settings?panel=default-home', icon: 'home', title: 'Default Home Page', titleBn: 'ডিফল্ট হোম পেজ', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-bookmarks', path: 'settings?panel=bookmarks', icon: 'star', title: 'Bookmark Settings', titleBn: 'বুকমার্ক সেটিংস', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-backup-email', path: 'settings?panel=backup-email', icon: 'message-square', title: 'Backup Email', titleBn: 'ব্যাকআপ ইমেইল', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-login-alerts', path: 'settings?panel=login-alerts', icon: 'bell', title: 'Login Alerts', titleBn: 'লগইন সতর্কতা', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-authenticator', path: 'settings?panel=authenticator', icon: 'lock', title: 'Authenticator App', titleBn: 'প্রমাণীকরণ অ্যাপ', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-login-method', path: 'settings?panel=login-method', icon: 'key-round', title: 'Change Login Method', titleBn: 'লগইন পদ্ধতি পরিবর্তন', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-access-modes', path: 'settings?panel=access-modes', icon: 'globe', title: 'Access Modes', titleBn: 'অ্যাক্সেস মোড', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-session-mgmt', path: 'settings?panel=session-mgmt', icon: 'calendar', title: 'Session Management', titleBn: 'সেশন ব্যবস্থাপনা', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-roles-permissions', path: 'settings?panel=roles-permissions', icon: 'lock', title: 'Roles & Permissions', titleBn: 'ভূমিকা ও অনুমতি', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-staff-permissions', path: 'settings?panel=staff-permissions', icon: 'users', title: 'Staff Access', titleBn: 'স্টাফ অ্যাক্সেস', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-subscription-payment', path: 'settings?panel=subscription-payment', icon: 'credit-card', title: 'Subscription & Payment', titleBn: 'সাবস্ক্রিপশন ও পেমেন্ট', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-license', path: 'settings?panel=license', icon: 'award', title: 'License Settings', titleBn: 'লাইসেন্স সেটিংস', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-storage', path: 'settings?panel=backup-storage', icon: 'database', title: 'Storage & Backup', titleBn: 'স্টোরেজ ও ব্যাকআপ', permKey: 'settings', adminOnly: true, isSub: true, parentKey: 'settings' },
  { key: 'settings-active-sessions', path: 'settings?panel=active-sessions', icon: 'globe', title: 'Active Sessions', titleBn: 'সক্রিয় সেশন', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-api-keys', path: 'settings?panel=api-keys', icon: 'key-round', title: 'API Keys', titleBn: 'API কী', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-notification-prefs', path: 'settings?panel=notification-prefs', icon: 'bell', title: 'Notification Preferences', titleBn: 'নোটিফিকেশন পছন্দ', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-activity-log', path: 'settings?panel=activity-log', icon: 'clipboard-list', title: 'Activity Log', titleBn: 'কার্যক্রম লগ', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-email-password', path: 'settings?panel=email-password', icon: 'lock', title: 'Email & Password', titleBn: 'ইমেইল ও পাসওয়ার্ড', permKey: 'settings', isSub: true, parentKey: 'settings' },
  { key: 'settings-danger-zone', path: 'settings?panel=danger-zone', icon: 'settings', title: 'Danger Zone', titleBn: 'বিপজ্জনক অঞ্চল', permKey: 'settings', isSub: true, parentKey: 'settings' },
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
  const rawRel = cleanBase && normalized.startsWith(`${cleanBase}/`)
    ? normalized.slice(cleanBase.length + 1)
    : normalized.replace(/^\/(i\/[^/]+\/[^/]+|super-admin\/admin|super-admin\/viewing\/[^/]+)\/?/, '')
  const rel = rawRel.replace(/^\/+/, '')

  const exactItem = ALL_INSTITUTION_PAGES.find((p) => p.path === rel)
  if (exactItem) {
    return { label: isBn ? exactItem.titleBn : exactItem.title, icon: exactItem.icon }
  }

  const relPathOnly = rel.split('?')[0]
  if (rel.includes('?')) {
    const params = new URLSearchParams(rel.split('?')[1])
    const subKey = params.get('panel') || params.get('view') || params.get('tab')
    const normalizedSubKey = subKey === 'backup' || subKey === 'storage' ? 'backup-storage' : subKey
    if (normalizedSubKey) {
      const paramMatch = ALL_INSTITUTION_PAGES.find(
        (p) => p.path === `${relPathOnly}?view=${normalizedSubKey}` || p.path === `${relPathOnly}?panel=${normalizedSubKey}`
      )
      if (paramMatch) {
        return { label: isBn ? paramMatch.titleBn : paramMatch.title, icon: paramMatch.icon }
      }
    }
  }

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
