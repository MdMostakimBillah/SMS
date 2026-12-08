import React, { useContext, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  MessageSquare,
  Send,
  Smartphone,
  Users,
} from 'lucide-react'
import { PortalModalShell } from '@/components/shared/PortalModalShell'
import { AuthContext } from '@/contexts/AuthContext'
import { calculateSmsSegments } from '@/lib/smsGateway'
import { isLocalComputerMode } from '@/lib/storageMode'
import {
  AUTO_STUDENT_FEE_VARS,
  buildStudentTemplateVars,
  extractCustomTemplateFields,
  formatTemplateFieldLabel,
  mapTriggerToSmsType,
  resolveStudentPhone,
  resolveTemplateText,
  type StudentPhoneTarget,
} from '@/lib/studentMessageTemplates'
import { computeStudentFeeDuesMap, formatMonthLabel } from '@/lib/studentFeeDues'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore } from '@/store/classStore'
import { useFeeStore } from '@/store/feeStore'
import type { StudentAdmission } from '@/pages/students/admission/types'
import { messageId, useMessageStore, type Message } from '@/store/messageStore'
import { useMessageTemplateStore, type MessageTemplate } from '@/store/messageTemplateStore'
import { DEFAULT_INSTITUTION_BALANCE, useSmsStore } from '@/store/smsStore'

interface SendStudentMessageModalProps {
  open: boolean
  isBn: boolean
  filteredStudents: StudentAdmission[]
  selectedStudents: StudentAdmission[]
  classNameMap: Record<string, { en: string; bn: string }>
  institution: {
    id?: string
    name?: string
    nameBn?: string
    eiin?: string
    currentSession?: string
  }
  defaultTemplateTrigger?: string
  onClose: () => void
}

function resolveInitialSubject(tpl: MessageTemplate | undefined, schoolName: string): string {
  if (!tpl) return ''
  if (tpl.subject.trim() === '{subject}') return ''
  return tpl.subject.replace(/\{school_name\}/g, schoolName)
}

export const SendStudentMessageModal = React.memo(function SendStudentMessageModal({
  open,
  isBn,
  filteredStudents,
  selectedStudents,
  classNameMap,
  institution,
  defaultTemplateTrigger,
  onClose,
}: SendStudentMessageModalProps) {
  const user = useContext(AuthContext)?.user ?? null
  const templates = useMessageTemplateStore((s) => s.templates)
  const classes = useClassStore((s) => s.classes)
  const allStudents = useAdmissionStore((s) => s.students)
  const structures = useFeeStore((s) => s.structures)
  const payments = useFeeStore((s) => s.payments)
  const generateWaivers = useFeeStore((s) => s.generateWaivers)
  const syncFeeFromServer = useFeeStore((s) => s.syncFromServer)

  const instSlug =
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
    user?.schoolDomain ||
    user?.school?.slug ||
    user?.school?.domain ||
    undefined
  const instId = institution?.id || instSlug || institution?.eiin || 'inst-default'
  const schoolName = (isBn ? institution?.nameBn : institution?.name) || institution?.name || 'Institution'

  const smsBalance = useSmsStore(
    (s) =>
      s.institutionBalances[instId] ||
      (instSlug ? s.institutionBalances[instSlug] : undefined) ||
      DEFAULT_INSTITUTION_BALANCE
  )
  const fetchInstitutionBalance = useSmsStore((s) => s.fetchInstitutionBalance)

  const defaultTemplate = useMemo(
    () =>
      (defaultTemplateTrigger
        ? templates.find((t) => t.trigger === defaultTemplateTrigger || t.type === defaultTemplateTrigger)
        : undefined) ||
      templates.find((t) => t.trigger === 'manual') ||
      templates[0],
    [templates, defaultTemplateTrigger]
  )

  const [scope, setScope] = useState<'selected' | 'all'>(
    selectedStudents.length > 0 ? 'selected' : 'all'
  )
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(defaultTemplate?.id || '')
  const [subject, setSubject] = useState<string>(() => resolveInitialSubject(defaultTemplate, schoolName))
  const [body, setBody] = useState<string>(defaultTemplate?.body || '')
  const [customValues, setCustomValues] = useState<Record<string, string>>({})
  const [sendViaSms, setSendViaSms] = useState(false)
  const [phoneTarget, setPhoneTarget] = useState<StudentPhoneTarget>('primary')
  const [onlyWithDue, setOnlyWithDue] = useState(true)
  const [sending, setSending] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sentResult, setSentResult] = useState<{
    totalSent: number
    smsDelivered: number
    smsFailed: number
    smsSkippedNoPhone: number
    usedSms: boolean
  } | null>(null)

  useEffect(() => {
    if (!open) return
    setScope(selectedStudents.length > 0 ? 'selected' : 'all')
    const initialTpl = defaultTemplate
    setSelectedTemplateId(initialTpl?.id || '')
    setSubject(resolveInitialSubject(initialTpl, schoolName))
    setBody(initialTpl?.body || '')
    setCustomValues({})
    setSendViaSms(false)
    setOnlyWithDue(true)
    setErrorMsg(null)
    setSentResult(null)
    if (!isLocalComputerMode()) {
      void fetchInstitutionBalance(instSlug || instId)
      void syncFeeFromServer()
    }
  }, [open, selectedStudents.length, defaultTemplate, schoolName, fetchInstitutionBalance, syncFeeFromServer, instSlug, instId])

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId),
    [templates, selectedTemplateId]
  )

  const isDueTemplate = activeTemplate?.trigger === 'due_reminder' || activeTemplate?.type === 'due'
  const isFeeTemplate = isDueTemplate || activeTemplate?.trigger === 'fee_collect' || activeTemplate?.type === 'fee'

  const baseTargetStudents = useMemo(
    () => (scope === 'selected' && selectedStudents.length > 0 ? selectedStudents : filteredStudents),
    [scope, selectedStudents, filteredStudents]
  )

  const waivers = useMemo(
    () => (isFeeTemplate ? generateWaivers(allStudents) : []),
    [isFeeTemplate, generateWaivers, allStudents, structures, payments]
  )

  const feeDuesMap = useMemo(() => {
    if (!isFeeTemplate) return {}
    return computeStudentFeeDuesMap(baseTargetStudents, {
      structures,
      payments,
      waivers,
      classes,
      currentSession: institution?.currentSession,
      isBn,
    })
  }, [isFeeTemplate, baseTargetStudents, structures, payments, waivers, classes, institution?.currentSession, isBn])

  const feeSummaryStats = useMemo(() => {
    const now = new Date()
    const fallbackMonth = formatMonthLabel(now.getFullYear(), now.getMonth(), isBn)
    if (!isFeeTemplate) return { dueCount: 0, totalDueAmount: 0, currentMonthLabel: fallbackMonth }
    let dueCount = 0
    let totalDueAmount = 0
    let currentMonthLabel = fallbackMonth
    for (const st of baseTargetStudents) {
      const info = feeDuesMap[st.id]
      if (!info) continue
      currentMonthLabel = info.currentMonthLabel
      if (info.hasDue) {
        dueCount += 1
        totalDueAmount += info.dueAmount
      }
    }
    return { dueCount, totalDueAmount, currentMonthLabel }
  }, [isFeeTemplate, baseTargetStudents, feeDuesMap, isBn])

  const targetStudents = useMemo(() => {
    if (isDueTemplate && onlyWithDue && feeSummaryStats.dueCount > 0) {
      return baseTargetStudents.filter((st) => feeDuesMap[st.id]?.hasDue)
    }
    return baseTargetStudents
  }, [isDueTemplate, onlyWithDue, feeSummaryStats.dueCount, baseTargetStudents, feeDuesMap])

  const studentsWithPhones = useMemo(
    () =>
      targetStudents
        .map((st) => ({ student: st, phone: resolveStudentPhone(st, phoneTarget) }))
        .filter((entry) => Boolean(entry.phone)),
    [targetStudents, phoneTarget]
  )

  const customFields = useMemo(
    () => extractCustomTemplateFields(subject, body, isFeeTemplate ? AUTO_STUDENT_FEE_VARS : undefined),
    [subject, body, isFeeTemplate]
  )

  const handleSelectTemplate = (tpl: MessageTemplate) => {
    setSelectedTemplateId(tpl.id)
    setSubject(resolveInitialSubject(tpl, schoolName))
    setBody(tpl.body)
    setCustomValues({})
    setErrorMsg(null)
    setSentResult(null)
  }

  const getClassLabel = (clsVal: string) => {
    const mapped = classNameMap[clsVal]
    if (!mapped) return clsVal
    return isBn ? mapped.bn : mapped.en
  }

  const previewStudent = targetStudents[0]
  const previewResolved = useMemo(() => {
    if (!previewStudent) {
      return { subject, body }
    }
    const vars = buildStudentTemplateVars(previewStudent, {
      schoolName,
      classLabel: getClassLabel(previewStudent.class),
      isBn,
      feeDue: isFeeTemplate ? feeDuesMap[previewStudent.id] : undefined,
      customValues,
    })
    return {
      subject: resolveTemplateText(subject, vars),
      body: resolveTemplateText(body, vars),
    }
  }, [previewStudent, subject, body, schoolName, isBn, isFeeTemplate, feeDuesMap, customValues, classNameMap])

  const estimatedSmsStats = useMemo(() => {
    if (!sendViaSms || targetStudents.length === 0) return null
    let totalSegments = 0
    for (const { student } of studentsWithPhones) {
      const vars = buildStudentTemplateVars(student, {
        schoolName,
        classLabel: getClassLabel(student.class),
        isBn,
        feeDue: isFeeTemplate ? feeDuesMap[student.id] : undefined,
        customValues,
      })
      const smsMsg = `${resolveTemplateText(subject, vars)}\n${resolveTemplateText(body, vars)}`.trim()
      totalSegments += calculateSmsSegments(smsMsg).segments
    }
    return {
      phoneCount: studentsWithPhones.length,
      missingPhoneCount: targetStudents.length - studentsWithPhones.length,
      totalSegments,
    }
  }, [sendViaSms, targetStudents.length, studentsWithPhones, schoolName, isBn, isFeeTemplate, feeDuesMap, customValues, subject, body, classNameMap])

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (targetStudents.length === 0) {
      setErrorMsg(isBn ? 'পাঠানোর জন্য কোনো শিক্ষার্থী নেই।' : 'No students available to send this message to.')
      return
    }
    if (!subject.trim()) {
      setErrorMsg(isBn ? 'অনুগ্রহ করে বার্তার বিষয় লিখুন।' : 'Please enter a message subject.')
      return
    }
    if (!body.trim()) {
      setErrorMsg(isBn ? 'অনুগ্রহ করে বার্তার মূল অংশ লিখুন।' : 'Please enter the message body.')
      return
    }

    const missingCustom = customFields.filter((field) => !customValues[field]?.trim())
    if (missingCustom.length > 0) {
      const missingLabels = missingCustom.map((f) => formatTemplateFieldLabel(f, isBn)).join(', ')
      setErrorMsg(
        isBn
          ? `টেমপ্লেটের এই তথ্যগুলো পূরণ করুন: ${missingLabels}`
          : `Please fill in template fields: ${missingLabels}`
      )
      return
    }

    if (sendViaSms) {
      if (studentsWithPhones.length === 0) {
        setErrorMsg(
          isBn
            ? 'নির্বাচিত শিক্ষার্থীদের কারও বৈধ মোবাইল নম্বর পাওয়া যায়নি।'
            : 'No valid phone numbers found for the selected students.'
        )
        return
      }
      const neededSegments = estimatedSmsStats?.totalSegments ?? studentsWithPhones.length
      if (smsBalance.remaining < neededSegments) {
        setErrorMsg(
          isBn
            ? `অপর্যাপ্ত SMS ব্যালেন্স! প্রয়োজন ${neededSegments} টি SMS ক্রেডিট, কিন্তু অবশিষ্ট আছে ${smsBalance.remaining} টি।`
            : `Insufficient SMS balance! Need ${neededSegments} SMS credit(s), but only ${smsBalance.remaining} remaining.`
        )
        return
      }
    }

    setSending(true)
    try {
      const createdAt = new Date().toISOString()
      const senderName = user?.name || 'Admin'
      const senderRole = user?.role || 'admin'
      const triggerSmsType = mapTriggerToSmsType(activeTemplate?.trigger)

      const prepared = targetStudents.map((st) => {
        const vars = buildStudentTemplateVars(st, {
          schoolName,
          classLabel: getClassLabel(st.class),
          isBn,
          feeDue: isFeeTemplate ? feeDuesMap[st.id] : undefined,
          customValues,
        })
        const resolvedSubject = resolveTemplateText(subject.trim(), vars)
        const resolvedBody = resolveTemplateText(body.trim(), vars)
        const phone = sendViaSms ? resolveStudentPhone(st, phoneTarget) : ''
        const id = messageId()
        const msg: Message = {
          id,
          senderId: 'me',
          senderName,
          senderNameBn: senderName,
          senderRole,
          recipientId: st.id,
          recipientName: isBn ? st.nameBn || st.nameEn : st.nameEn || st.nameBn,
          subject: resolvedSubject,
          body: resolvedBody,
          read: true,
          status: 'sent',
          createdAt,
          isSMS: Boolean(sendViaSms && phone),
          phoneNumber: phone || undefined,
          templateId: activeTemplate?.id,
          studentId: st.id,
        }
        return { msg, phone, smsText: `${resolvedSubject}\n${resolvedBody}`.trim() }
      })

      useMessageStore.getState().addMessages(prepared.map((p) => p.msg))

      let smsDelivered = 0
      let smsFailed = 0
      let smsSkippedNoPhone = 0

      if (sendViaSms) {
        const withPhones = prepared.filter((p) => Boolean(p.phone))
        smsSkippedNoPhone = prepared.length - withPhones.length
        const uniqueTexts = new Set(withPhones.map((p) => p.smsText))

        if (uniqueTexts.size === 1 && withPhones.length > 1) {
          const bulkRes = await useSmsStore.getState().sendBulkSMS({
            institutionId: instId,
            institutionName: institution?.name || schoolName,
            phones: withPhones.map((p) => p.phone),
            message: withPhones[0].smsText,
            type: triggerSmsType,
          })
          const finalStatus = bulkRes.success ? 'delivered' : 'failed'
          for (const p of withPhones) {
            useMessageStore.getState().updateMessageStatus(p.msg.id, finalStatus)
          }
          smsDelivered = bulkRes.sentCount ?? (bulkRes.success ? withPhones.length : 0)
          smsFailed = bulkRes.failedCount ?? (bulkRes.success ? 0 : withPhones.length)
        } else {
          const smsStore = useSmsStore.getState()
          const updateStatus = useMessageStore.getState().updateMessageStatus
          const BATCH_SIZE = 5
          for (let i = 0; i < withPhones.length; i += BATCH_SIZE) {
            const batch = withPhones.slice(i, i + BATCH_SIZE)
            await Promise.all(
              batch.map(async (entry) => {
                const res = await smsStore.sendSMS({
                  institutionId: instId,
                  institutionName: institution?.name || schoolName,
                  phone: entry.phone,
                  message: entry.smsText,
                  type: triggerSmsType,
                })
                if (res.success) {
                  smsDelivered += 1
                  updateStatus(entry.msg.id, 'delivered')
                } else {
                  smsFailed += 1
                  updateStatus(entry.msg.id, 'failed')
                }
              })
            )
          }
        }
      }

      setSentResult({
        totalSent: prepared.length,
        smsDelivered,
        smsFailed,
        smsSkippedNoPhone,
        usedSms: sendViaSms,
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <PortalModalShell
      open={open}
      onClose={onClose}
      title={isBn ? 'শিক্ষার্থীদের বার্তা পাঠান' : 'Send Message to Students'}
      subtitle={
        isBn
          ? 'সব শিক্ষার্থীদের পাঠানোর জন্য টেমপ্লেট বাছাই করুন'
          : 'Choose a template to send to students'
      }
      icon={<MessageSquare size={18} className="text-[var(--brand)]" />}
      iconBgClass="bg-[var(--brand-light)] text-[var(--brand)]"
      titleId="send-all-students-message-title"
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close'}
      maxWidthClass="max-w-2xl"
    >
      {sentResult ? (
        <div className="space-y-3">
          <div className="p-4 rounded-xl border border-[var(--green)]/40 bg-[var(--green-light)] flex items-start gap-3">
            <CheckCircle2 size={20} className="text-[var(--green)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <div className="font-semibold text-[var(--text-primary)]">
                {isBn
                  ? `${sentResult.totalSent} জন শিক্ষার্থীর জন্য বার্তা সফলভাবে পাঠানো হয়েছে!`
                  : `Message sent successfully for ${sentResult.totalSent} student(s)!`}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {isBn
                  ? 'সব বার্তা বার্তা মডিউলের "পাঠানো" ট্যাবে সংরক্ষিত হয়েছে।'
                  : 'All messages have been recorded in the Sent tab under Messages.'}
              </div>
              {sentResult.usedSms && (
                <div className="text-xs text-[var(--text-secondary)] pt-1">
                  {isBn
                    ? `SMS পাঠানো হয়েছে: ${sentResult.smsDelivered}টি সফল${sentResult.smsFailed > 0 ? `, ${sentResult.smsFailed}টি ব্যর্থ` : ''}${sentResult.smsSkippedNoPhone > 0 ? ` (${sentResult.smsSkippedNoPhone} জনের ফোন নম্বর নেই)` : ''}`
                    : `SMS dispatch: ${sentResult.smsDelivered} delivered${sentResult.smsFailed > 0 ? `, ${sentResult.smsFailed} failed` : ''}${sentResult.smsSkippedNoPhone > 0 ? ` (${sentResult.smsSkippedNoPhone} missing phone)` : ''}`}
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[var(--brand)] text-white text-xs font-semibold border-0 cursor-pointer"
            >
              {isBn ? 'সম্পন্ন' : 'Done'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSend} className="space-y-2.5">
          {/* Top Row: Target Students & Template Select */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] flex flex-col justify-center gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Users size={13} className="text-[var(--brand)] shrink-0" />
                  <span>{isBn ? 'প্রাপক শিক্ষার্থী' : 'Target Students'}</span>
                </div>
                <span className="text-[0.6875rem] font-medium px-2 py-0.5 rounded-md bg-[var(--brand-light)] text-[var(--brand)]">
                  {targetStudents.length} {isBn ? 'জন' : 'students'}
                  {studentsWithPhones.length > 0 && ` · ${studentsWithPhones.length} ${isBn ? 'ফোন' : 'phones'}`}
                </span>
              </div>

              {selectedStudents.length > 0 && (
                <div className="flex gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setScope('selected')}
                    className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-medium cursor-pointer border transition-colors ${
                      scope === 'selected'
                        ? 'bg-[var(--brand)] text-white border-[var(--brand)]'
                        : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border)]'
                    }`}
                  >
                    {isBn ? `নির্বাচিত (${selectedStudents.length})` : `Selected (${selectedStudents.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('all')}
                    className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-medium cursor-pointer border transition-colors ${
                      scope === 'all'
                        ? 'bg-[var(--brand)] text-white border-[var(--brand)]'
                        : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border)]'
                    }`}
                  >
                    {isBn ? `সকল (${filteredStudents.length})` : `All (${filteredStudents.length})`}
                  </button>
                </div>
              )}
            </div>

            <div className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] flex flex-col justify-center gap-1">
              <label
                htmlFor="all-students-msg-template"
                className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5"
              >
                <FileText size={13} className="text-[var(--brand)] shrink-0" />
                <span>{isBn ? 'টেমপ্লেট বাছাই করুন' : 'Select Template'}</span>
              </label>
              <select
                id="all-students-msg-template"
                value={selectedTemplateId}
                onChange={(e) => {
                  const found = templates.find((t) => t.id === e.target.value)
                  if (found) handleSelectTemplate(found)
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-xs outline-none cursor-pointer focus:border-[var(--brand)]"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {isBn ? tpl.nameBn || tpl.name : tpl.name}
                    {tpl.category ? ` (${tpl.category})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Auto-calculated student-wise due summary (no manual entry needed) */}
          {isDueTemplate && (
            <div className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="text-[var(--text-secondary)]">
                {isBn ? (
                  <>
                    স্বয়ংক্রিয় বকেয়া ({feeSummaryStats.currentMonthLabel} সহ):{' '}
                    <strong className="text-[var(--text-primary)]">{feeSummaryStats.dueCount}</strong> জন · মোট{' '}
                    <strong className="text-[var(--brand)]">৳{feeSummaryStats.totalDueAmount.toLocaleString()}</strong>
                  </>
                ) : (
                  <>
                    Auto student dues (incl. {feeSummaryStats.currentMonthLabel}):{' '}
                    <strong className="text-[var(--text-primary)]">{feeSummaryStats.dueCount}</strong> with due · Total{' '}
                    <strong className="text-[var(--brand)]">৳{feeSummaryStats.totalDueAmount.toLocaleString()}</strong>
                  </>
                )}
              </div>
              {feeSummaryStats.dueCount > 0 && (
                <label className="flex items-center gap-1.5 text-[0.6875rem] font-medium text-[var(--text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyWithDue}
                    onChange={(e) => setOnlyWithDue(e.target.checked)}
                    className="rounded accent-[var(--brand)]"
                  />
                  <span>{isBn ? `শুধু বকেয়া আছে (${feeSummaryStats.dueCount})` : `Only with due > 0 (${feeSummaryStats.dueCount})`}</span>
                </label>
              )}
            </div>
          )}

          {/* Dynamic custom template variables */}
          {customFields.length > 0 && (
            <div className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] space-y-1.5">
              <div className="text-[0.6875rem] font-semibold text-[var(--text-secondary)]">
                {isBn ? 'টেমপ্লেটের তথ্য পূরণ করুন' : 'Fill Template Details'}
              </div>
              <div className={`grid grid-cols-1 ${customFields.length === 1 ? '' : 'sm:grid-cols-3'} gap-2`}>
                {customFields.map((field) => (
                  <div key={field}>
                    <label className="block text-[0.6875rem] font-medium text-[var(--text-secondary)] mb-0.5 truncate">
                      {formatTemplateFieldLabel(field, isBn)}
                    </label>
                    <input
                      type="text"
                      value={customValues[field] || ''}
                      onChange={(e) => setCustomValues((prev) => ({ ...prev, [field]: e.target.value }))}
                      placeholder={
                        isBn
                          ? `${formatTemplateFieldLabel(field, true)} লিখুন...`
                          : `Enter ${formatTemplateFieldLabel(field, false)}...`
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-xs outline-none focus:border-[var(--brand)]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Subject */}
          <div>
            <label htmlFor="all-students-msg-subject" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {isBn ? 'বিষয়' : 'Subject'} *
            </label>
            <input
              id="all-students-msg-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={isBn ? 'বার্তার বিষয় লিখুন...' : 'Enter message subject...'}
              className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-xs outline-none focus:border-[var(--brand)]"
            />
          </div>

          {/* Body & Preview side-by-side when preview student exists */}
          <div className={previewStudent ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch' : ''}>
            <div className="flex flex-col">
              <label htmlFor="all-students-msg-body" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {isBn ? 'বার্তার বিবরণ' : 'Message Body'} *
              </label>
              <textarea
                id="all-students-msg-body"
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={isBn ? 'বার্তা লিখুন...' : 'Write your message...'}
                className="w-full flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-xs outline-none focus:border-[var(--brand)] font-sans leading-relaxed resize-none"
              />
            </div>

            {previewStudent && (
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] mb-1">
                  <Eye size={12} className="text-[var(--brand)] shrink-0" />
                  <span className="truncate">
                    {isBn
                      ? `প্রিভিউ (${previewStudent.nameBn || previewStudent.nameEn})`
                      : `Preview (${previewStudent.nameEn || previewStudent.nameBn})`}
                  </span>
                </div>
                <div className="flex-1 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] space-y-1 overflow-y-auto max-h-[6.75rem]">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {previewResolved.subject || (isBn ? '(বিষয় নেই)' : '(No subject)')}
                  </div>
                  <div className="text-[0.6875rem] text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                    {previewResolved.body}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SMS Option */}
          <div className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendViaSms}
                  onChange={(e) => setSendViaSms(e.target.checked)}
                  className="rounded accent-[var(--brand)]"
                />
                <Smartphone size={13} className="text-[var(--brand)] shrink-0" />
                <span>{isBn ? 'SMS গেটওয়েতেও পাঠান' : 'Also send via SMS'}</span>
              </label>

              {sendViaSms && (
                <select
                  value={phoneTarget}
                  onChange={(e) => setPhoneTarget(e.target.value as StudentPhoneTarget)}
                  className="px-2 py-0.5 rounded-md border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.6875rem] outline-none cursor-pointer"
                >
                  <option value="primary">{isBn ? 'শিক্ষার্থী / প্রাথমিক নম্বর' : 'Student / Primary Phone'}</option>
                  <option value="father">{isBn ? 'পিতা / অভিভাবকের নম্বর' : 'Father / Guardian Phone'}</option>
                </select>
              )}
            </div>

            <div className="flex items-center gap-2 text-[0.6875rem] text-[var(--text-secondary)]">
              {sendViaSms && estimatedSmsStats && (
                <span className="text-[var(--text-muted)]">
                  {isBn
                    ? `প্রয়োজন: ${estimatedSmsStats.totalSegments} SMS (${estimatedSmsStats.phoneCount} জন) ·`
                    : `Est: ${estimatedSmsStats.totalSegments} SMS (${estimatedSmsStats.phoneCount}) ·`}
                </span>
              )}
              <span>
                {isBn ? 'ব্যালেন্স:' : 'Balance:'}{' '}
                <strong className="text-[var(--text-primary)]">{smsBalance.remaining.toLocaleString()}</strong>
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-lg border border-[var(--red)]/40 bg-[var(--red-light)] text-[var(--red)] text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="px-4 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={sending || targetStudents.length === 0}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg border-0 bg-[var(--brand)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>
                {sending
                  ? isBn
                    ? 'পাঠানো হচ্ছে...'
                    : 'Sending...'
                  : isBn
                    ? `বার্তা পাঠান (${targetStudents.length})`
                    : `Send Message (${targetStudents.length})`}
              </span>
            </button>
          </div>
        </form>
      )}
    </PortalModalShell>
  )
})
