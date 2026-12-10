import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { TrendingUp, TrendingDown, DollarSign, MoreVertical, ChevronDown, FileSpreadsheet, FileText, ArrowUpRight, ArrowDownRight, RefreshCw } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { usePermission } from '@/hooks/usePermission'
import { useFeeStore } from '@/store/feeStore'
import { useOthersIncomeStore } from '@/store/othersIncomeStore'
import { useExpenseStore } from '@/store/expenseStore'
import { useStoreStore } from '@/store/storeStore'
import { useTabSlider } from '@/hooks/useTabSlider'
import { toBnNum } from '@/lib/i18n'
import { XLSX } from '@/lib/excelExport'
import { openPrintWindow } from '@/lib/pdf'
import { getPDFBranding, pdfLogoHTML } from '@/lib/pdfBranding'
import { GenericPDFOptionsModal } from '@/components/shared/GenericPDFOptionsModal'
import type { PDFColumnDef, GenericPDFOptionsResult } from '@/components/shared/GenericPDFOptionsModal'
import { getSlug } from '@/lib/storage'

type View = 'income' | 'expenses' | 'profit-loss'
type SourceType = 'monthly' | 'onetime' | 'other' | 'store'

function StatCards({ stats, bn }: { stats: { totalIncome: number; totalExpenses: number; netProfit: number; margin: number }; bn: boolean }) {
  const isProfit = stats.netProfit >= 0
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[
        { labelBn: 'মোট আয়', labelEn: 'Total Income', value: stats.totalIncome, icon: <TrendingUp size={14} />, color: 'var(--green)', prefix: '৳' },
        { labelBn: 'মোট খরচ', labelEn: 'Total Expenses', value: stats.totalExpenses, icon: <TrendingDown size={14} />, color: 'var(--red)', prefix: '৳' },
        { labelBn: isProfit ? 'নিট লাভ' : 'নিট ক্ষতি', labelEn: isProfit ? 'Net Profit' : 'Net Loss', value: Math.abs(stats.netProfit), icon: isProfit ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />, color: isProfit ? 'var(--green)' : 'var(--red)', prefix: isProfit ? '+' : '-' },
        { labelBn: 'লাভের হার', labelEn: 'Profit Margin', value: stats.margin, icon: <DollarSign size={14} />, color: 'var(--brand)', suffix: '%' },
      ].map((s) => (
        <div key={s.labelEn} className="flex items-center gap-3 p-3 rounded-[0.625rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-xs)]">
          <div className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: `${s.color}18`, color: s.color }}>
            {s.icon}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[1.125rem] text-[var(--text-primary)] leading-tight">
              {s.prefix || ''}{bn ? toBnNum(s.value) : s.value.toLocaleString()}{s.suffix || ''}
            </div>
            <div className="text-[0.6875rem] text-[var(--text-secondary)] whitespace-nowrap">{bn ? s.labelBn : s.labelEn}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function AccountingReportPage() {
  const bn = useBn()
  const { canRead, canExport } = usePermission()
  const feePayments = useFeeStore((s) => s.payments)
  const feeStructures = useFeeStore((s) => s.structures)
  const otherCategories = useOthersIncomeStore((s) => s.categories)
  const otherAssignments = useOthersIncomeStore((s) => s.assignments)
  const expenseCategories = useExpenseStore((s) => s.categories)
  const expenses = useExpenseStore((s) => s.expenses)
  const storeProducts = useStoreStore((s) => s.products)
  const storeSales = useStoreStore((s) => s.sales)

  const location = useLocation()
  const navigate = useNavigate()
  const basePath = location.pathname.replace(/accounting-report.*$/, 'finance')
  const [activeTab, setActiveTab] = useState<View>('income')
  const today = new Date().toISOString().split('T')[0]
  const monthStart = (() => { const d = new Date(); d.setDate(1); return d.toISOString().split('T')[0] })()
  const yearStart = (() => { const d = new Date(); d.setMonth(0, 1); return d.toISOString().split('T')[0] })()
  const [dateFrom, setDateFrom] = useState(monthStart)
  const [dateTo, setDateTo] = useState(today)
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [showActionMenu, setShowActionMenu] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const actionMenuRef = useRef<HTMLDivElement>(null)

  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)

  useTabSlider({ activeTab, tabRefs, sliderRef, getContainer: (slider) => slider?.parentElement ?? null })

  const syncAllData = useCallback(async () => {
    setRefreshing(true)
    const slug = getSlug() || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : undefined) || undefined
    try {
      await Promise.allSettled([
        useExpenseStore.getState().syncFromServer(slug),
        useFeeStore.getState().syncFromServer(slug),
        useOthersIncomeStore.getState().syncFromServer(slug),
        useStoreStore.getState().syncFromServer(slug),
      ])
    } finally {
      setRefreshing(false)
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void syncAllData()
  }, [syncAllData])

  useEffect(() => {
    if (!showActionMenu) return
    const h = (e: MouseEvent) => { if (actionMenuRef.current && !actionMenuRef.current.contains(e.target as Node)) setShowActionMenu(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [showActionMenu])

  const filterByDate = useCallback((dateStr: string) => {
    if (!dateFrom && !dateTo) return true
    if (dateFrom && dateStr < dateFrom) return false
    if (dateTo && dateStr > dateTo) return false
    return true
  }, [dateFrom, dateTo])

  const incomeByCategory = useMemo(() => {
    interface IncomeEntry {
      name: string
      nameBn: string
      amount: number
      count: number
      sourceType: SourceType
      categoryId?: string
    }
    const map = new Map<string, IncomeEntry>()
    const studentSets = new Map<string, Set<string>>()

    const structMap = new Map(feeStructures.map((s) => [s.id, s]))
    const otherAssignMap = new Map(otherAssignments.map((a) => [a.id, a]))
    const otherCatMap = new Map(otherCategories.map((c) => [c.id, c]))
    const productMap = new Map(storeProducts.map((p) => [p.id, p]))

    for (let i = 0; i < feePayments.length; i++) {
      const p = feePayments[i]
      const paidDate = (p.paidAt || (p as any).createdAt || '').split('T')[0]
      if (!filterByDate(paidDate)) continue

      if (p.feeStructureId?.startsWith('FEE-OTHER-')) {
        const assignmentId = p.feeStructureId.slice(10)
        const assignment = otherAssignMap.get(assignmentId)
        const cat = assignment ? otherCatMap.get(assignment.categoryId) : null

        const name = cat ? cat.name : (bn ? 'অন্যান্য আয়' : 'Other Income')
        const nameBn = cat ? cat.nameBn : (bn ? 'অন্যান্য আয়' : 'Other Income')
        const key = `other-${name.trim().toLowerCase()}`
        const existing = map.get(key)
        if (existing) {
          existing.amount += p.amount
        } else {
          map.set(key, {
            name,
            nameBn,
            amount: p.amount,
            count: 0,
            sourceType: 'other',
            categoryId: cat?.id,
          })
          studentSets.set(key, new Set())
        }
        if (p.studentId) studentSets.get(key)!.add(p.studentId)
        map.get(key)!.count = studentSets.get(key)!.size
      } else {
        const struct = structMap.get(p.feeStructureId)
        const name = struct ? struct.name : (p.feeStructureId || (bn ? 'সাধারণ ফি' : 'General Fee'))
        const nameBn = struct ? struct.nameBn : (p.feeStructureId || (bn ? 'সাধারণ ফি' : 'General Fee'))
        const key = `fee-${name.trim().toLowerCase()}`
        const existing = map.get(key)
        if (existing) {
          existing.amount += p.amount
        } else {
          map.set(key, {
            name,
            nameBn,
            amount: p.amount,
            count: 0,
            sourceType: struct?.type === 'monthly' ? 'monthly' : 'onetime',
            categoryId: struct?.categoryId,
          })
          studentSets.set(key, new Set())
        }
        if (p.studentId) studentSets.get(key)!.add(p.studentId)
        map.get(key)!.count = studentSets.get(key)!.size
      }
    }

    for (let i = 0; i < storeSales.length; i++) {
      const sale = storeSales[i]
      const saleDate = (sale.createdAt || '').split('T')[0]
      if (!filterByDate(saleDate)) continue
      const items = sale.items || []
      for (let j = 0; j < items.length; j++) {
        const item = items[j]
        const product = productMap.get(item.productId)
        const name = product ? product.name : (item.productName || (bn ? 'দোকান সামগ্রী' : 'Store Item'))
        const nameBn = product ? product.nameBn : (item.productNameBn || (bn ? 'দোকান সামগ্রী' : 'Store Item'))
        const key = `store-${name.trim().toLowerCase()}`
        const itemAmount = item.subtotal || (item.unitPrice * item.qty) || 0
        const existing = map.get(key)
        if (existing) {
          existing.amount += itemAmount
          existing.count += item.qty
        } else {
          map.set(key, {
            name,
            nameBn,
            amount: itemAmount,
            count: item.qty,
            sourceType: 'store',
          })
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.amount - a.amount)
  }, [feePayments, feeStructures, otherAssignments, otherCategories, storeSales, storeProducts, bn, filterByDate])

  const expensesByCategory = useMemo(() => {
    const catMap = new Map(expenseCategories.map((c) => [c.id, c]))
    const map = new Map<string, { name: string; nameBn: string; amount: number; count: number; sourceType: SourceType }>()
    for (let i = 0; i < expenses.length; i++) {
      const e = expenses[i]
      if (e.isActive === false) continue
      const date = (e.date || e.createdAt || '').split('T')[0]
      if (!filterByDate(date)) continue

      const cat = catMap.get(e.categoryId)
      const name = cat ? cat.name : (bn ? 'অন্যান্য' : 'Others')
      const nameBn = cat?.nameBn || (cat?.name || (bn ? 'অন্যান্য' : 'Others'))
      const existing = map.get(e.categoryId) || { name, nameBn, amount: 0, count: 0, sourceType: 'other' as SourceType }
      existing.amount += e.amount
      existing.count += 1
      map.set(e.categoryId, existing)
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount)
  }, [expenses, expenseCategories, bn, filterByDate])

  const totalIncome = useMemo(() => incomeByCategory.reduce((s, r) => s + r.amount, 0), [incomeByCategory])
  const totalExpenses = useMemo(() => expensesByCategory.reduce((s, r) => s + r.amount, 0), [expensesByCategory])
  const netProfit = totalIncome - totalExpenses
  const margin = totalIncome > 0 ? Math.round((netProfit / totalIncome) * 100) : 0

  const profitLossByCategory = useMemo(() => {
    const map = new Map<string, { name: string; nameBn: string; income: number; expense: number }>()
    incomeByCategory.forEach((r) => {
      const existing = map.get(r.name) || { name: r.name, nameBn: r.nameBn, income: 0, expense: 0 }
      existing.income += r.amount
      map.set(r.name, existing)
    })
    expensesByCategory.forEach((r) => {
      const existing = map.get(r.name) || { name: r.name, nameBn: r.nameBn, income: 0, expense: 0 }
      existing.expense += r.amount
      map.set(r.name, existing)
    })
    return Array.from(map.values()).map((r) => ({ ...r, profit: r.income - r.expense })).sort((a, b) => b.profit - a.profit)
  }, [incomeByCategory, expensesByCategory])

  const tabs = useMemo(() => [
    { id: 'income' as View, icon: TrendingUp, label: bn ? 'আয়' : 'Income' },
    { id: 'expenses' as View, icon: TrendingDown, label: bn ? 'খরচ' : 'Expenses' },
    { id: 'profit-loss' as View, icon: DollarSign, label: bn ? 'লাভ/ক্ষতি' : 'Profit/Loss' },
  ].filter((t) => canRead('accounting', t.id)), [bn, canRead])

  const fmt = (n: number) => `৳${n.toLocaleString()}`

  const sourceBadge: Record<SourceType, { label: string; labelBn: string; bg: string; color: string }> = {
    monthly: { label: 'Monthly', labelBn: 'মাসিক', bg: 'var(--brand-light)', color: 'var(--brand)' },
    onetime: { label: 'One-Time', labelBn: 'এককালীন', bg: 'var(--purple-light)', color: 'var(--purple)' },
    other: { label: 'Other', labelBn: 'অন্যান্য', bg: 'var(--amber-light)', color: 'var(--amber)' },
    store: { label: 'Store', labelBn: 'দোকান', bg: 'var(--green-light)', color: 'var(--green)' },
  }

  const storeBasePath = location.pathname.replace(/accounting-report.*$/, 'store')

  const safeOpen = useCallback((url: string) => {
    const w = window.open(url, '_blank')
    if (!w) navigate(url)
  }, [navigate])

  const navigateToCategory = useCallback((row: { name: string; nameBn: string; sourceType?: SourceType; categoryId?: string }) => {
    if (row.sourceType === 'store') {
      const params = new URLSearchParams({ view: 'sales', product: row.name })
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      safeOpen(`${storeBasePath}?${params.toString()}`)
      return
    }
    const struct = feeStructures.find((s) => s.name === row.name || s.nameBn === row.nameBn)
    const params = new URLSearchParams({ view: 'dues', status: 'paid', months: '0,1,2,3,4,5,6,7,8,9,10,11' })
    if (struct) {
      params.set('feeType', struct.type)
      params.set('category', struct.name)
    } else {
      params.set('category', row.name)
    }
    if (dateFrom) params.set('dateFrom', dateFrom)
    if (dateTo) params.set('dateTo', dateTo)
    safeOpen(`${basePath}?${params.toString()}`)
  }, [feeStructures, basePath, storeBasePath, dateFrom, dateTo, safeOpen])

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new()
    const addSheet = (data: Record<string, string | number>[], name: string) => {
      const ws = XLSX.utils.json_to_sheet(data)
      XLSX.utils.book_append_sheet(wb, ws, name)
    }
    if (activeTab === 'income' || activeTab === 'profit-loss') {
      addSheet(incomeByCategory.map((r, i) => ({ [bn ? 'ক্রমিক' : 'S/N']: i + 1, [bn ? 'ক্যাটাগরি' : 'Category']: bn ? r.nameBn : r.name, [bn ? 'ধরন' : 'Type']: r.sourceType ? (bn ? sourceBadge[r.sourceType].labelBn : sourceBadge[r.sourceType].label) : '', [bn ? 'পরিমাণ' : 'Amount']: r.amount, [bn ? 'শিক্ষার্থী' : 'Students']: r.count })), bn ? 'আয়' : 'Income')
    }
    if (activeTab === 'expenses' || activeTab === 'profit-loss') {
      addSheet(expensesByCategory.map((r, i) => ({ [bn ? 'ক্রমিক' : 'S/N']: i + 1, [bn ? 'ক্যাটাগরি' : 'Category']: bn ? r.nameBn : r.name, [bn ? 'পরিমাণ' : 'Amount']: r.amount, [bn ? 'সংখ্যা' : 'Count']: r.count })), bn ? 'খরচ' : 'Expenses')
    }
    if (activeTab === 'profit-loss') {
      addSheet(profitLossByCategory.map((r, i) => ({ [bn ? 'ক্রমিক' : 'S/N']: i + 1, [bn ? 'ক্যাটাগরি' : 'Category']: bn ? r.nameBn : r.name, [bn ? 'আয়' : 'Income']: r.income, [bn ? 'খরচ' : 'Expense']: r.expense, [bn ? 'লাভ/ক্ষতি' : 'Profit/Loss']: r.profit })), bn ? 'লাভ/ক্ষতি' : 'Profit-Loss')
    }
    XLSX.writeFile(wb, `accounting-report-${activeTab}-${new Date().toISOString().split('T')[0]}.xlsx`)
    setShowActionMenu(false)
  }

  const pdfColumns: PDFColumnDef[] = useMemo(() => {
    if (activeTab === 'profit-loss') {
      return [
        { key: 'sn', label: 'S/N', labelBn: 'ক্রমিক', default: true },
        { key: 'category', label: 'Category', labelBn: 'ক্যাটাগরি', default: true },
        { key: 'income', label: 'Income', labelBn: 'আয়', default: true },
        { key: 'expense', label: 'Expense', labelBn: 'খরচ', default: true },
        { key: 'profit', label: 'Profit/Loss', labelBn: 'লাভ/ক্ষতি', default: true },
      ]
    }
    return [
      { key: 'sn', label: 'S/N', labelBn: 'ক্রমিক', default: true },
      { key: 'category', label: 'Category', labelBn: 'ক্যাটাগরি', default: true },
      { key: 'type', label: 'Type', labelBn: 'ধরন', default: true },
      { key: 'amount', label: 'Amount', labelBn: 'পরিমাণ', default: true },
      { key: 'count', label: 'Students', labelBn: 'শিক্ষার্থী', default: true },
    ]
  }, [activeTab])

  const pdfPreviewRenderer = useCallback((opts: GenericPDFOptionsResult): string => {
    const branding = getPDFBranding()
    const logo = pdfLogoHTML(branding, 28, opts.includeImage)
    const baseStyle = `font-family:'Segoe UI',Tahoma,sans-serif;font-size:11px;color:#1a1a1a`
    const hdr = `<table style="width:100%;border-bottom:3px solid ${branding.brandColor};padding-bottom:8px;margin-bottom:10px"><tr><td>${logo}</td><td style="vertical-align:middle"><div style="font-size:14px;font-weight:700;color:${branding.brandColor}">${branding.schoolName}</div><div style="font-size:9px;color:#666">${branding.address}</div></td></tr></table>`

    if (activeTab === 'profit-loss') {
      const buildTable = (title: string, titleColor: string, headers: string[], rows: string[][], totalHtml: string) => {
        const th = headers.map((h) => `<th style="background:${branding.brandColor};color:#fff;padding:4px 6px;text-align:center;font-size:10px">${h}</th>`).join('')
        const trs = rows.map((cells) => `<tr>${cells.map((c) => `<td style="padding:3px 6px;border-bottom:1px solid #e0e0e0;text-align:center;font-size:10px">${c}</td>`).join('')}</tr>`).join('')
        return `<div style="margin-bottom:14px"><div style="font-size:11px;font-weight:700;color:${titleColor};margin-bottom:4px;padding:3px 6px;background:${titleColor}0D;border-left:3px solid ${titleColor}">${title}</div><table style="width:100%;border-collapse:collapse"><thead><tr>${th}</tr></thead><tbody>${trs}${totalHtml}</tbody></table></div>`
      }

      const incHeaders = ['#', bn ? 'ক্যাটাগরি' : 'Category', bn ? 'ধরন' : 'Type', bn ? 'আয়ের পরিমাণ' : 'Income Amount', bn ? 'শিক্ষার্থী' : 'Students']
      const incRows = incomeByCategory.slice(0, 20).map((r, i) => {
        const t = r.sourceType
        return [String(i + 1), bn ? r.nameBn : r.name, t ? (bn ? sourceBadge[t].labelBn : sourceBadge[t].label) : '', `৳${r.amount.toLocaleString()}`, String(r.count)]
      })
      const incTotal = `<tr style="border-top:2px solid #22c55e;font-weight:700;background:#22c55e0D"><td colspan="3" style="padding:4px 6px;text-align:center;color:#22c55e">${bn ? 'মোট আয়' : 'Total Income'}</td><td style="padding:4px 6px;text-align:center;color:#22c55e;font-weight:700">৳${totalIncome.toLocaleString()}</td><td style="padding:4px 6px;text-align:center">${incomeByCategory.reduce((s, r) => s + r.count, 0)}</td></tr>`

      const expHeaders = ['#', bn ? 'ক্যাটাগরি' : 'Category', bn ? 'খরচের পরিমাণ' : 'Expense Amount', bn ? 'সংখ্যা' : 'Count']
      const expRows = expensesByCategory.slice(0, 20).map((r, i) => [String(i + 1), bn ? r.nameBn : r.name, `৳${r.amount.toLocaleString()}`, String(r.count)])
      const expTotal = `<tr style="border-top:2px solid #ef4444;font-weight:700;background:#ef44440D"><td colspan="2" style="padding:4px 6px;text-align:center;color:#ef4444">${bn ? 'মোট খরচ' : 'Total Expenses'}</td><td style="padding:4px 6px;text-align:center;color:#ef4444;font-weight:700">৳${totalExpenses.toLocaleString()}</td><td style="padding:4px 6px;text-align:center">${expensesByCategory.reduce((s, r) => s + r.count, 0)}</td></tr>`

      const profitColor = netProfit >= 0 ? '#22c55e' : '#ef4444'
      const profitLabel = netProfit >= 0 ? (bn ? 'নিট লাভ' : 'Net Profit') : (bn ? 'নিট ক্ষতি' : 'Net Loss')
      const summary = `<table style="width:100%;margin-top:14px;border:2px solid ${profitColor};background:${profitColor}08;border-radius:4px;border-collapse:collapse"><tr><td style="padding:10px 14px"><div style="font-size:13px;font-weight:700;color:${profitColor}">${profitLabel}</div><div style="font-size:9px;color:#666;margin-top:2px">${bn ? `আয় ৳${totalIncome.toLocaleString()} − খরচ ৳${totalExpenses.toLocaleString()}` : `Income ৳${totalIncome.toLocaleString()} − Expenses ৳${totalExpenses.toLocaleString()}`}</div></td><td style="padding:10px 14px;text-align:right"><div style="font-size:18px;font-weight:700;color:${profitColor}">${netProfit >= 0 ? '+' : '−'}৳${Math.abs(netProfit).toLocaleString()}</div>${totalIncome > 0 ? `<div style="font-size:9px;color:#666">${bn ? 'লাভের হার' : 'Margin'}: ${((Math.abs(netProfit) / totalIncome) * 100).toFixed(1)}%</div>` : ''}</td></tr></table>`

      return `<div style="${baseStyle}">${hdr}<div style="font-size:13px;font-weight:700;color:${branding.brandColor};margin:8px 0">${opts.title}</div>${buildTable(bn ? 'আয়ের ক্যাটাগরি' : 'Income Categories', '#22c55e', incHeaders, incRows, incTotal)}${buildTable(bn ? 'খরচের ক্যাটাগরি' : 'Expense Categories', '#ef4444', expHeaders, expRows, expTotal)}${summary}</div>`
    }

    const data = activeTab === 'income' ? incomeByCategory : expensesByCategory
    const rows = data.slice(0, 20).map((r, i) => {
      const row: Record<string, string> = { '#': String(i + 1) }
      for (const key of opts.selectedCols) {
        switch (key) {
          case 'category': row[bn ? 'ক্যাটাগরি' : 'Category'] = bn ? r.nameBn : r.name; break
          case 'amount': row[bn ? 'পরিমাণ' : 'Amount'] = `৳${r.amount.toLocaleString()}`; break
          case 'count': row[bn ? 'শিক্ষার্থী' : 'Students'] = String(r.count); break
          case 'type': { const t = r.sourceType; row[bn ? 'ধরন' : 'Type'] = t ? (bn ? sourceBadge[t].labelBn : sourceBadge[t].label) : ''; break }
        }
      }
      return row
    })
    const headers = ['#', ...opts.selectedCols.map((key) => { const col = pdfColumns.find((c) => c.key === key); return col ? (opts.isBn ? col.labelBn : col.label) : key })]
    const headerRow = headers.map((h) => `<th style="background:${branding.brandColor};color:#fff;padding:4px 6px;text-align:center">${h}</th>`).join('')
    const bodyRows = rows.map((r) => {
      const cells = [`<td style="padding:3px 6px;border-bottom:1px solid #e0e0e0;text-align:center">${r['#'] || ''}</td>`]
      for (const key of opts.selectedCols) { const col = pdfColumns.find((c) => c.key === key); const label = col ? (opts.isBn ? col.labelBn : col.label) : key; cells.push(`<td style="padding:3px 6px;border-bottom:1px solid #e0e0e0;text-align:center">${r[label] || ''}</td>`) }
      return `<tr>${cells.join('')}</tr>`
    }).join('')
    const overflowNote = data.length > 20 ? `<div style="font-size:9px;color:#999;margin-top:6px;text-align:center">... and ${data.length - 20} more</div>` : ''
    const totalRow = activeTab === 'income'
      ? `<tr style="border-top:2px solid #333;font-weight:700;background:#f5f5f5"><td style="padding:4px 6px;text-align:center" colspan="3">Total</td><td style="padding:4px 6px;text-align:center">৳${totalIncome.toLocaleString()}</td><td style="padding:4px 6px;text-align:center">${incomeByCategory.reduce((s, r) => s + r.count, 0)}</td><td style="padding:4px 6px;text-align:center">100%</td></tr>`
      : `<tr style="border-top:2px solid #333;font-weight:700;background:#f5f5f5"><td style="padding:4px 6px;text-align:center" colspan="2">Total</td><td style="padding:4px 6px;text-align:center">৳${totalExpenses.toLocaleString()}</td><td style="padding:4px 6px;text-align:center">${expensesByCategory.reduce((s, r) => s + r.count, 0)}</td><td style="padding:4px 6px;text-align:center">100%</td></tr>`
    return `<div style="${baseStyle}">${hdr}<div style="font-size:13px;font-weight:700;color:${branding.brandColor};margin:8px 0">${opts.title}</div><table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr>${headerRow}</tr></thead><tbody>${bodyRows}${totalRow}</tbody></table>${overflowNote}</div>`
  }, [activeTab, incomeByCategory, expensesByCategory, bn, pdfColumns, totalIncome, totalExpenses, netProfit, sourceBadge])

  const handlePdfDownload = useCallback((opts: GenericPDFOptionsResult) => {
    const pdfBranding = getPDFBranding()
    const logoHtml = pdfLogoHTML(pdfBranding, 32, opts.includeImage)
    const css = `@page{size:${opts.orientation};margin:5mm}*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Segoe UI',Tahoma,sans-serif;font-size:11px;color:#1a1a1a;background:#fff;padding:5mm}.hdr{display:flex;align-items:center;gap:16px;border-bottom:3px solid ${pdfBranding.brandColor};padding-bottom:10px;margin-bottom:12px}.sname{font-size:16px;font-weight:700;color:${pdfBranding.brandColor}}.saddr{font-size:10px;color:#666}.ttl{font-size:14px;font-weight:700;color:${pdfBranding.brandColor};margin:10px 0}table{width:100%;border-collapse:collapse;font-size:10px}th{background:${pdfBranding.brandColor};color:#fff;padding:5px 7px;text-align:center;font-weight:600}td{padding:4px 7px;border-bottom:1px solid #e0e0e0;text-align:center}tr:nth-child(even){background:#f8f9fa}.ftr{margin-top:12px;font-size:9px;color:#999;text-align:right}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact;color-adjust:exact}}`
    const genDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

    if (activeTab === 'profit-loss') {
      const thStyle = `background:${pdfBranding.brandColor};color:#fff;padding:5px 7px;text-align:center;font-weight:600`
      const tdStyle = `padding:4px 7px;border-bottom:1px solid #e0e0e0;text-align:center`

      const incRowsHtml = incomeByCategory.map((r, i) => {
        const t = r.sourceType
        const type = t ? (bn ? sourceBadge[t].labelBn : sourceBadge[t].label) : ''
        return `<tr><td style="${tdStyle}">${i + 1}</td><td style="${tdStyle};text-align:left;font-weight:600">${bn ? r.nameBn : r.name}</td><td style="${tdStyle}">${type}</td><td style="${tdStyle};color:#22c55e;font-weight:700">৳${r.amount.toLocaleString()}</td><td style="${tdStyle}">${r.count}</td></tr>`
      }).join('')
      const incTotalRow = `<tr style="border-top:2px solid #22c55e;font-weight:700;background:#22c55e0D"><td style="${tdStyle}" colspan="3">Total Income</td><td style="${tdStyle};color:#22c55e;font-weight:700">৳${totalIncome.toLocaleString()}</td><td style="${tdStyle}">${incomeByCategory.reduce((s, r) => s + r.count, 0)}</td></tr>`
      const incTable = `<div style="margin-bottom:16px"><div style="font-size:12px;font-weight:700;color:#22c55e;margin-bottom:4px;padding:4px 8px;background:#22c55e0D;border-left:3px solid #22c55e">${bn ? 'আয়ের ক্যাটাগরি' : 'Income Categories'}</div><table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr><th style="${thStyle}">#</th><th style="${thStyle};text-align:left">${bn ? 'ক্যাটাগরি' : 'Category'}</th><th style="${thStyle}">${bn ? 'ধরন' : 'Type'}</th><th style="${thStyle}">${bn ? 'আয়ের পরিমাণ' : 'Income Amount'}</th><th style="${thStyle}">${bn ? 'শিক্ষার্থী' : 'Students'}</th></tr></thead><tbody>${incRowsHtml}${incTotalRow}</tbody></table></div>`

      const expRowsHtml = expensesByCategory.map((r, i) => {
        return `<tr><td style="${tdStyle}">${i + 1}</td><td style="${tdStyle};text-align:left;font-weight:600">${bn ? r.nameBn : r.name}</td><td style="${tdStyle};color:#ef4444;font-weight:700">৳${r.amount.toLocaleString()}</td><td style="${tdStyle}">${r.count}</td></tr>`
      }).join('')
      const expTotalRow = `<tr style="border-top:2px solid #ef4444;font-weight:700;background:#ef44440D"><td style="${tdStyle}" colspan="2">Total Expenses</td><td style="${tdStyle};color:#ef4444;font-weight:700">৳${totalExpenses.toLocaleString()}</td><td style="${tdStyle}">${expensesByCategory.reduce((s, r) => s + r.count, 0)}</td></tr>`
      const expTable = `<div style="margin-bottom:16px"><div style="font-size:12px;font-weight:700;color:#ef4444;margin-bottom:4px;padding:4px 8px;background:#ef44440D;border-left:3px solid #ef4444">${bn ? 'খরচের ক্যাটাগরি' : 'Expense Categories'}</div><table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr><th style="${thStyle}">#</th><th style="${thStyle};text-align:left">${bn ? 'ক্যাটাগরি' : 'Category'}</th><th style="${thStyle}">${bn ? 'খরচের পরিমাণ' : 'Expense Amount'}</th><th style="${thStyle}">${bn ? 'সংখ্যা' : 'Count'}</th></tr></thead><tbody>${expRowsHtml}${expTotalRow}</tbody></table></div>`

      const profitColor = netProfit >= 0 ? '#22c55e' : '#ef4444'
      const profitLabel = netProfit >= 0 ? (bn ? 'নিট লাভ' : 'Net Profit') : (bn ? 'নিট ক্ষতি' : 'Net Loss')
      const profitRows = [
        [String(1), bn ? 'মোট আয়' : 'Total Income', `<span style="color:#22c55e;font-weight:700">৳${totalIncome.toLocaleString()}</span>`],
        [String(2), bn ? 'মোট খরচ' : 'Total Expenses', `<span style="color:#ef4444;font-weight:700">৳${totalExpenses.toLocaleString()}</span>`]
      ]
      const profitTotalRow = `<tr style="border-top:2px solid ${profitColor};font-weight:700;background:${profitColor}0D"><td style="${tdStyle}" colspan="2">${profitLabel}</td><td style="${tdStyle};color:${profitColor};font-weight:700">${netProfit >= 0 ? '+' : '−'}৳${Math.abs(netProfit).toLocaleString()}</td></tr>`
      const summaryHtml = `<div style="margin-bottom:16px"><div style="font-size:12px;font-weight:700;color:${profitColor};margin-bottom:4px;padding:4px 8px;background:${profitColor}0D;border-left:3px solid ${profitColor}">${bn ? 'লাভ/ক্ষতি' : 'Profit/Loss'}</div><table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr><th style="${thStyle}">#</th><th style="${thStyle};text-align:left">${bn ? 'বিবরণ' : 'Description'}</th><th style="${thStyle}">${bn ? 'পরিমাণ' : 'Amount'}</th></tr></thead><tbody>${profitRows.map((cells) => `<tr>${cells.map((c) => `<td style="${tdStyle}">${c}</td>`).join('')}</tr>`).join('')}${profitTotalRow}</tbody></table>${totalIncome > 0 ? `<div style="font-size:9px;color:#666;margin-top:4px;text-align:right">${bn ? 'লাভের হার' : 'Margin'}: ${((Math.abs(netProfit) / totalIncome) * 100).toFixed(1)}%</div>` : ''}</div>`

      const bodyHTML = `<table style="width:100%;border-bottom:3px solid ${pdfBranding.brandColor};padding-bottom:10px;margin-bottom:12px"><tr><td>${logoHtml}</td><td style="vertical-align:middle"><div style="font-size:16px;font-weight:700;color:${pdfBranding.brandColor}">${pdfBranding.schoolName}</div><div style="font-size:10px;color:#666">${pdfBranding.address}</div></td></tr></table><div style="font-size:14px;font-weight:700;color:${pdfBranding.brandColor};margin:10px 0">${opts.title}</div>${incTable}${expTable}${summaryHtml}<div style="margin-top:12px;font-size:9px;color:#999;text-align:right">Generated: ${genDate}</div>`

      openPrintWindow(opts.title, bodyHTML, { css })
      return
    }

    const data = activeTab === 'income' ? incomeByCategory : expensesByCategory
    const headers = opts.selectedCols.map((c) => { const col = pdfColumns.find((p) => p.key === c); return col ? (opts.isBn ? col.labelBn : col.label) : c })
    const rows = data.map((r, i) => {
      const row: Record<string, string | number> = { '#': i + 1 }
      for (const key of opts.selectedCols) {
        switch (key) {
          case 'category': row[opts.isBn ? 'ক্যাটাগরি' : 'Category'] = bn ? r.nameBn : r.name; break
          case 'amount': row[opts.isBn ? 'পরিমাণ' : 'Amount'] = r.amount; break
          case 'count': row[opts.isBn ? 'শিক্ষার্থী' : 'Students'] = r.count; break
          case 'type': { const t = r.sourceType; row[opts.isBn ? 'ধরন' : 'Type'] = t ? (opts.isBn ? sourceBadge[t].labelBn : sourceBadge[t].label) : ''; break }
        }
      }
      return row
    })
    const bodyRows = rows.map((r) => { const cells = headers.map((h) => `<td>${r[h] ?? ''}</td>`).join(''); return `<tr>${cells}</tr>` }).join('')
    const totalRowPdf = activeTab === 'income'
      ? `<tr style="border-top:2px solid #333;font-weight:700;background:#f5f5f5"><td colspan="3">Total</td><td>৳${totalIncome.toLocaleString()}</td><td>${incomeByCategory.reduce((s, r) => s + r.count, 0)}</td><td>100%</td></tr>`
      : `<tr style="border-top:2px solid #333;font-weight:700;background:#f5f5f5"><td colspan="2">Total</td><td>৳${totalExpenses.toLocaleString()}</td><td>${expensesByCategory.reduce((s, r) => s + r.count, 0)}</td><td>100%</td></tr>`
    const headerCells = headers.map((h) => `<th>${h}</th>`).join('')
    const title = activeTab === 'income' ? (bn ? 'আয় রিপোর্ট' : 'Income Report') : (bn ? 'খরচ রিপোর্ট' : 'Expense Report')
    const bodyHTML = `<div class="hdr">${logoHtml}<div><div class="sname">${pdfBranding.schoolName}</div><div class="saddr">${pdfBranding.address}</div></div></div><div class="ttl">${opts.title}</div><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}${totalRowPdf}</tbody></table><div class="ftr">Generated: ${genDate}</div>`
    openPrintWindow(title, bodyHTML, { css })
  }, [activeTab, incomeByCategory, expensesByCategory, profitLossByCategory, bn, pdfColumns])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-7 w-48 rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[1,2,3,4].map((i) => <div key={i} className="skeleton h-[3.25rem] rounded-[0.625rem]" />)}</div>
        <div className="skeleton h-10 w-full rounded-xl" />
        <div className="skeleton h-64 w-full rounded-[0.625rem]" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">{bn ? 'হিসাব রিপোর্ট' : 'Accounting Report'}</h1></div>
      <StatCards stats={{ totalIncome, totalExpenses, netProfit, margin }} bn={bn} />

      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">{bn ? 'থেকে' : 'From'}</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[11px] font-[inherit] outline-none" />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">{bn ? 'পর্যন্ত' : 'To'}</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[11px] font-[inherit] outline-none" />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => { setDateFrom(today); setDateTo(today) }}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${dateFrom === today && dateTo === today ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--border)]'}`}
          >
            {bn ? 'আজ' : 'Today'}
          </button>
          <button
            onClick={() => { setDateFrom(monthStart); setDateTo(today) }}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${dateFrom === monthStart && dateTo === today ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--border)]'}`}
          >
            {bn ? 'এই মাস' : 'This Month'}
          </button>
          <button
            onClick={() => { setDateFrom(yearStart); setDateTo(today) }}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${dateFrom === yearStart && dateTo === today ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--border)]'}`}
          >
            {bn ? 'এই বছর' : 'This Year'}
          </button>
          <button
            onClick={() => { setDateFrom(''); setDateTo('') }}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${!dateFrom && !dateTo ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--border)]'}`}
          >
            {bn ? 'সব' : 'All'}
          </button>
        </div>
      </div>

      <div className="relative flex gap-[0.375rem] glass rounded-xl p-[0.3125rem] w-full">
        <div ref={sliderRef} className="absolute top-[0.3125rem] bottom-[0.3125rem] rounded-[0.5625rem] [transition:width_300ms_ease-out,transform_300ms_ease-out,background-color_300ms_ease-out]" style={{ background: 'var(--brand)', boxShadow: '0 2px 8px rgba(99,102,241,0.3)', zIndex: 0 }} />
        {tabs.map((tab) => (
          <button key={tab.id} ref={(el) => { if (el) tabRefs.current.set(tab.id, el) }} onClick={() => setActiveTab(tab.id)}
            className={`relative z-10 flex-1 flex items-center justify-center gap-[0.375rem] py-2 px-4 rounded-[0.5625rem] border-none cursor-pointer text-[0.8125rem] font-medium font-[inherit] transition-colors duration-200 whitespace-nowrap ${activeTab === tab.id ? 'text-white' : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}
            style={{ background: 'transparent' }}>
            <tab.icon size={15} />{tab.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-[12px] text-[var(--text-secondary)]">
          {activeTab === 'income' && (bn ? `মোট: ${toBnNum(incomeByCategory.length)}টি ক্যাটাগরি — ${fmt(totalIncome)}` : `Total: ${incomeByCategory.length} categories — ${fmt(totalIncome)}`)}
          {activeTab === 'expenses' && (bn ? `মোট: ${toBnNum(expensesByCategory.length)}টি ক্যাটাগরি — ${fmt(totalExpenses)}` : `Total: ${expensesByCategory.length} categories — ${fmt(totalExpenses)}`)}
          {activeTab === 'profit-loss' && (bn ? `মোট: ${toBnNum(profitLossByCategory.length)}টি ক্যাটাগরি` : `Total: ${profitLossByCategory.length} categories`)}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void syncAllData()}
            disabled={refreshing}
            title={bn ? 'ডাটাবেস / লোকাল ডাটা রিফ্রেশ করুন' : 'Refresh from Database / Local storage'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.75rem] font-medium bg-transparent border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--brand)]/40 hover:text-[var(--brand)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">{bn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
          <div className="relative">
            <button onClick={() => setShowActionMenu(!showActionMenu)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.75rem] font-medium bg-transparent border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--brand)]/40 hover:text-[var(--brand)] transition-colors cursor-pointer">
              <MoreVertical size={13} />{bn ? 'অ্যাকশন' : 'Action'}<ChevronDown size={12} />
            </button>
            {showActionMenu && (<>
              <div className="fixed inset-0 z-40" onClick={() => setShowActionMenu(false)} />
              <div ref={actionMenuRef} className="absolute top-full right-0 mt-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] shadow-[0_8px_24px_rgba(0,0,0,0.12)] min-w-[12.5rem] z-50 overflow-hidden">
                {canExport(`accounting.${activeTab}`) && (
                  <button onClick={handleExportExcel} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-[var(--text-primary)] cursor-pointer border-0 bg-transparent text-left hover:bg-[var(--green-light)] transition-colors">
                    <FileSpreadsheet size={14} className="text-[var(--green)]" />{bn ? 'এক্সেল ডাউনলোড' : 'Download Excel'}
                  </button>
                )}
                <div className="h-px bg-[var(--border)] mx-2" />
                {canExport(`accounting.${activeTab}`) && (
                  <button onClick={() => { setShowPdfModal(true); setShowActionMenu(false) }} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-[var(--text-primary)] cursor-pointer border-0 bg-transparent text-left hover:bg-[var(--red-light)] transition-colors">
                    <FileText size={14} className="text-[var(--red)]" />{bn ? 'পিডিএফ ডাউনলোড' : 'Download PDF'}
                  </button>
                )}
              </div>
            </>)}
          </div>
        </div>
      </div>

      {/* Main table for income/expenses tabs */}
      {activeTab !== 'profit-loss' && (
      <div className="rounded-[0.625rem] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">#</th>
                <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                {activeTab === 'income' && <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ধরন' : 'Type'}</th>}
                <th className="text-right py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'পরিমাণ' : 'Amount'}</th>
                <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{activeTab === 'income' ? (bn ? 'শিক্ষার্থী' : 'Students') : (bn ? 'সংখ্যা' : 'Count')}</th>
                <th className="text-right py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'শতাংশ' : 'Share'}</th>
              </tr>
            </thead>
            <tbody>
              {activeTab === 'income' && (
                incomeByCategory.length === 0 ? (
                  <tr><td colSpan={6} className="text-center py-12 text-[13px] text-[var(--text-muted)]">{bn ? 'কোনো আয়ের তথ্য পাওয়া যায়নি' : 'No income data found'}</td></tr>
                ) : incomeByCategory.map((r, i) => {
                  const badge = r.sourceType ? sourceBadge[r.sourceType] : null
                  return (
                    <tr key={i} className="border-b border-[var(--border)] last:border-0 transition-colors hover:bg-[var(--bg-tertiary)]">
                      <td className="py-3 px-4 text-[0.8125rem] text-[var(--text-secondary)]">{i + 1}</td>
                      <td className="py-3 px-4 text-[0.8125rem] font-semibold text-[var(--text-primary)]">{bn ? r.nameBn : r.name}</td>
                      <td className="py-3 px-4">
                        {badge && <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[0.625rem] font-semibold" style={{ background: badge.bg, color: badge.color }}>{bn ? badge.labelBn : badge.label}</span>}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button onClick={() => navigateToCategory(r)} className="text-[0.8125rem] font-bold text-[var(--green)] hover:underline cursor-pointer bg-transparent border-none p-0 font-[inherit]">{fmt(r.amount)}</button>
                      </td>
                      <td className="py-3 px-4 text-center text-[0.8125rem] text-[var(--text-primary)]">{r.count}</td>
                      <td className="py-3 px-4 text-right text-[0.8125rem] text-[var(--text-secondary)]">{totalIncome > 0 ? `${((r.amount / totalIncome) * 100).toFixed(1)}%` : '0%'}</td>
                    </tr>
                  )
                })
              )}
              {activeTab === 'income' && incomeByCategory.length > 0 && (
                <tr className="border-t-2 border-[var(--border)] bg-[var(--bg-secondary)]">
                  <td className="py-3 px-4 text-[0.8125rem] font-bold text-[var(--text-primary)]" colSpan={3}>{bn ? 'মোট' : 'Total'}</td>
                  <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--green)]">{fmt(totalIncome)}</td>
                  <td className="py-3 px-4 text-center text-[0.8125rem] font-bold text-[var(--text-primary)]">{incomeByCategory.reduce((s, r) => s + r.count, 0)}</td>
                  <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--text-primary)]">100%</td>
                </tr>
              )}
              {activeTab === 'expenses' && (
                expensesByCategory.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-12 text-[13px] text-[var(--text-muted)]">{bn ? 'কোনো খরচের তথ্য পাওয়া যায়নি' : 'No expense data found'}</td></tr>
                ) : expensesByCategory.map((r, i) => (
                  <tr key={i} className="border-b border-[var(--border)] last:border-0 transition-colors hover:bg-[var(--bg-tertiary)]">
                    <td className="py-3 px-4 text-[0.8125rem] text-[var(--text-secondary)]">{i + 1}</td>
                    <td className="py-3 px-4 text-[0.8125rem] font-semibold text-[var(--text-primary)]">{bn ? r.nameBn : r.name}</td>
                    <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--red)]">{fmt(r.amount)}</td>
                    <td className="py-3 px-4 text-center text-[0.8125rem] text-[var(--text-primary)]">{r.count}</td>
                    <td className="py-3 px-4 text-right text-[0.8125rem] text-[var(--text-secondary)]">{totalExpenses > 0 ? `${((r.amount / totalExpenses) * 100).toFixed(1)}%` : '0%'}</td>
                  </tr>
                ))
              )}
              {activeTab === 'expenses' && expensesByCategory.length > 0 && (
                <tr className="border-t-2 border-[var(--border)] bg-[var(--bg-secondary)]">
                  <td className="py-3 px-4 text-[0.8125rem] font-bold text-[var(--text-primary)]" colSpan={2}>{bn ? 'মোট' : 'Total'}</td>
                  <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--red)]">{fmt(totalExpenses)}</td>
                  <td className="py-3 px-4 text-center text-[0.8125rem] font-bold text-[var(--text-primary)]">{expensesByCategory.reduce((s, r) => s + r.count, 0)}</td>
                  <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--text-primary)]">100%</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Profit/Loss tab: two separate tables + summary */}
      {activeTab === 'profit-loss' && (
        <div className="space-y-4">
          {/* Income Table */}
          <div className="rounded-[0.625rem] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--green)]/5 border-b border-[var(--green)]/10">
              <span className="text-[0.8125rem] font-bold text-[var(--green)]">{bn ? 'আয়ের ক্যাটাগরি' : 'Income Categories'}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                    <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">#</th>
                    <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                    <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ধরন' : 'Type'}</th>
                    <th className="text-right py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'আয়ের পরিমাণ' : 'Income Amount'}</th>
                    <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'শিক্ষার্থী' : 'Students'}</th>
                  </tr>
                </thead>
                <tbody>
                  {incomeByCategory.length === 0 ? (
                    <tr><td colSpan={5} className="text-center py-8 text-[13px] text-[var(--text-muted)]">{bn ? 'কোনো আয়ের তথ্য পাওয়া যায়নি' : 'No income data found'}</td></tr>
                  ) : incomeByCategory.map((r, i) => {
                    const badge = r.sourceType ? sourceBadge[r.sourceType] : null
                    return (
                      <tr key={i} className="border-b border-[var(--border)] last:border-0 transition-colors hover:bg-[var(--bg-tertiary)]">
                        <td className="py-3 px-4 text-[0.8125rem] text-[var(--text-secondary)]">{i + 1}</td>
                        <td className="py-3 px-4 text-[0.8125rem] font-semibold text-[var(--text-primary)]">{bn ? r.nameBn : r.name}</td>
                        <td className="py-3 px-4">
                          {badge && <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[0.625rem] font-semibold" style={{ background: badge.bg, color: badge.color }}>{bn ? badge.labelBn : badge.label}</span>}
                        </td>
                        <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--green)]">{fmt(r.amount)}</td>
                        <td className="py-3 px-4 text-center text-[0.8125rem] text-[var(--text-primary)]">{r.count}</td>
                      </tr>
                    )
                  })}
                  {incomeByCategory.length > 0 && (
                    <tr className="border-t-2 border-[var(--green)]/20 bg-[var(--green)]/5">
                      <td className="py-2.5 px-4 text-[0.8125rem] font-bold text-[var(--green)]" colSpan={3}>{bn ? 'মোট আয়' : 'Total Income'}</td>
                      <td className="py-2.5 px-4 text-right text-[0.875rem] font-bold text-[var(--green)]">{fmt(totalIncome)}</td>
                      <td className="py-2.5 px-4 text-center text-[0.8125rem] font-bold text-[var(--text-primary)]">{incomeByCategory.reduce((s, r) => s + r.count, 0)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expense Table */}
          <div className="rounded-[0.625rem] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--red)]/5 border-b border-[var(--red)]/10">
              <span className="text-[0.8125rem] font-bold text-[var(--red)]">{bn ? 'খরচের ক্যাটাগরি' : 'Expense Categories'}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                    <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">#</th>
                    <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                    <th className="text-right py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'খরচের পরিমাণ' : 'Expense Amount'}</th>
                    <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'সংখ্যা' : 'Count'}</th>
                  </tr>
                </thead>
                <tbody>
                  {expensesByCategory.length === 0 ? (
                    <tr><td colSpan={4} className="text-center py-8 text-[13px] text-[var(--text-muted)]">{bn ? 'কোনো খরচের তথ্য পাওয়া যায়নি' : 'No expense data found'}</td></tr>
                  ) : expensesByCategory.map((r, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-0 transition-colors hover:bg-[var(--bg-tertiary)]">
                      <td className="py-3 px-4 text-[0.8125rem] text-[var(--text-secondary)]">{i + 1}</td>
                      <td className="py-3 px-4 text-[0.8125rem] font-semibold text-[var(--text-primary)]">{bn ? r.nameBn : r.name}</td>
                      <td className="py-3 px-4 text-right text-[0.8125rem] font-bold text-[var(--red)]">{fmt(r.amount)}</td>
                      <td className="py-3 px-4 text-center text-[0.8125rem] text-[var(--text-primary)]">{r.count}</td>
                    </tr>
                  ))}
                  {expensesByCategory.length > 0 && (
                    <tr className="border-t-2 border-[var(--red)]/20 bg-[var(--red)]/5">
                      <td className="py-2.5 px-4 text-[0.8125rem] font-bold text-[var(--red)]" colSpan={2}>{bn ? 'মোট খরচ' : 'Total Expenses'}</td>
                      <td className="py-2.5 px-4 text-right text-[0.875rem] font-bold text-[var(--red)]">{fmt(totalExpenses)}</td>
                      <td className="py-2.5 px-4 text-center text-[0.8125rem] font-bold text-[var(--text-primary)]">{expensesByCategory.reduce((s, r) => s + r.count, 0)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Profit/Loss Summary */}
          {(incomeByCategory.length > 0 || expensesByCategory.length > 0) && (
            <div className="rounded-[0.625rem] border-2 overflow-hidden" style={{ borderColor: netProfit >= 0 ? 'var(--green)' : 'var(--red)', background: netProfit >= 0 ? 'var(--green)' + '08' : 'var(--red)' + '08' }}>
              <div className="px-4 py-3 flex items-center justify-between">
                <div>
                  <div className="text-[1rem] font-bold" style={{ color: netProfit >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {netProfit >= 0 ? (bn ? 'নিট লাভ' : 'Net Profit') : (bn ? 'নিট ক্ষতি' : 'Net Loss')}
                  </div>
                  <div className="text-[0.75rem] text-[var(--text-secondary)] mt-0.5">
                    {bn ? `আয় ${fmt(totalIncome)} − খরচ ${fmt(totalExpenses)}` : `Income ${fmt(totalIncome)} − Expenses ${fmt(totalExpenses)}`}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[1.5rem] font-bold" style={{ color: netProfit >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {netProfit >= 0 ? '+' : '−'}{fmt(Math.abs(netProfit))}
                  </div>
                  {totalIncome > 0 && (
                    <div className="text-[0.75rem] text-[var(--text-secondary)]">
                      {bn ? `লাভের হার: ${((Math.abs(netProfit) / totalIncome) * 100).toFixed(1)}%` : `Margin: ${((Math.abs(netProfit) / totalIncome) * 100).toFixed(1)}%`}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {showPdfModal && <GenericPDFOptionsModal columns={pdfColumns} defaultTitle={activeTab === 'income' ? (bn ? 'আয় রিপোর্ট' : 'Income Report') : activeTab === 'expenses' ? (bn ? 'খরচ রিপোর্ট' : 'Expense Report') : (bn ? 'লাভ/ক্ষতি রিপোর্ট' : 'Profit/Loss Report')} defaultTitleBn={activeTab === 'income' ? 'আয় রিপোর্ট' : activeTab === 'expenses' ? 'খরচ রিপোর্ট' : 'লাভ/ক্ষতি রিপোর্ট'} recordLabel={bn ? 'ক্যাটাগরি' : 'category'} recordLabelBn="ক্যাটাগরি" count={activeTab === 'income' ? incomeByCategory.length : activeTab === 'expenses' ? expensesByCategory.length : profitLossByCategory.length} isBn={bn} imageMode="logo" previewRenderer={pdfPreviewRenderer} onDownload={(opts: GenericPDFOptionsResult) => { setShowPdfModal(false); handlePdfDownload(opts) }} onClose={() => setShowPdfModal(false)} />}
    </div>
  )
}
