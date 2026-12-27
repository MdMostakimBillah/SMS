import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, getSlug } from '@/lib/storage'
import { isLocalComputerMode } from '@/lib/storageMode'
import { schoolsApi } from '@/lib/api'
import { useSmsStore } from './smsStore'

export type MessageRecipient = 'all' | 'students' | 'teachers' | 'parents' | string
export type MessageStatus = 'sent' | 'queued' | 'failed' | 'delivered'

export interface Message {
  id: string
  senderId: string
  senderName: string
  senderNameBn: string
  senderRole: string
  recipientId: MessageRecipient
  recipientName: string
  subject: string
  body: string
  read: boolean
  status: MessageStatus
  createdAt: string
  isSMS?: boolean
  phoneNumber?: string
  templateId?: string
  studentId?: string
}

let counter = 0
export function messageId(): string {
  counter++
  return `MSG-${Date.now()}-${counter}`
}

export function sendTemplateSMS(data: {
  studentId: string
  studentName: string
  phoneNumber: string
  subject: string
  body: string
  templateId?: string
  institutionId?: string
  institutionName?: string
  triggerType?: 'fee' | 'exam' | 'attendance' | 'admission' | 'manual'
}): Message {
  const instId = data.institutionId || sessionStorage.getItem('edutech_inst_slug') || 'inst-default'
  const instName = data.institutionName || 'Institution'

  const smsStore = useSmsStore.getState()
  const bal = smsStore.getInstitutionBalance(instId)
  const gatewayBlocked = Boolean(smsStore.gatewayStatusKnown && !smsStore.gatewayConfigured)
  const hasBalance = bal.remaining > 0 && !gatewayBlocked

  const msg: Message = {
    id: messageId(),
    senderId: 'me',
    senderName: 'Admin',
    senderNameBn: 'Admin',
    senderRole: 'admin',
    recipientId: data.studentId,
    recipientName: data.studentName,
    subject: data.subject,
    body: data.body,
    read: true,
    status: hasBalance ? 'sent' : 'failed',
    createdAt: new Date().toISOString(),
    isSMS: true,
    phoneNumber: data.phoneNumber,
    templateId: data.templateId,
    studentId: data.studentId,
  }
  useMessageStore.getState().addMessage(msg)

  if (hasBalance) {
    void smsStore
      .sendSMS({
        institutionId: instId,
        institutionName: instName,
        phone: data.phoneNumber,
        message: `${data.subject}\n${data.body.replace(/<[^>]*>/g, '')}`,
        type: data.triggerType || 'fee',
      })
      .then((res) => {
        if (!res.success) {
          useMessageStore.setState((s) => ({
            messages: s.messages.map((m) => (m.id === msg.id ? { ...m, status: 'failed' } : m)),
          }))
        } else {
          useMessageStore.setState((s) => ({
            messages: s.messages.map((m) => (m.id === msg.id ? { ...m, status: 'delivered' } : m)),
          }))
        }
      })
  }

  return msg
}

interface MessageState {
  messages: Message[]
  addMessage: (m: Message) => void
  addMessages: (items: Message[]) => void
  updateMessageStatus: (id: string, status: MessageStatus) => void
  markRead: (id: string) => void
  markAllRead: (inbox: boolean) => void
  deleteMessage: (id: string) => void
  resendMessage: (id: string) => void
  syncFromServer: (slugOrId?: string) => Promise<void>
}

let msgSyncTimer: ReturnType<typeof setTimeout> | null = null
function queueMessagesSync(get: () => MessageState) {
  if (isLocalComputerMode()) return
  const slug = getSlug()
  if (!slug || typeof schoolsApi?.saveMessages !== 'function') return
  if (msgSyncTimer) clearTimeout(msgSyncTimer)
  msgSyncTimer = setTimeout(() => {
    void schoolsApi.saveMessages(slug, get().messages).catch(() => {})
  }, 250)
}

export const useMessageStore = create<MessageState>()(
  persist(
    (set, get) => ({
      // Zero hardcoded demo messages — Super Admin and clean institutions start empty
      messages: [],

      addMessage: (m) => {
        set((state) => ({ messages: [m, ...state.messages] }))
        queueMessagesSync(get)
      },
      addMessages: (items) => {
        if (items.length === 0) return
        set((state) => ({ messages: [...items, ...state.messages] }))
        queueMessagesSync(get)
      },
      updateMessageStatus: (id, status) => {
        set((state) => ({
          messages: state.messages.map((m) => (m.id === id ? { ...m, status } : m)),
        }))
        queueMessagesSync(get)
      },
      markRead: (id) => {
        set((state) => ({ messages: state.messages.map((m) => (m.id === id ? { ...m, read: true } : m)) }))
        queueMessagesSync(get)
      },
      markAllRead: (inbox) => {
        set((state) => ({
          messages: state.messages.map((m) => {
            const isTarget = inbox
              ? m.recipientId === 'all' || m.recipientId === 'students' || m.recipientId === 'teachers' || m.recipientId === 'parents'
              : m.senderId === 'me'
            return isTarget && !m.read ? { ...m, read: true } : m
          }),
        }))
        queueMessagesSync(get)
      },
      deleteMessage: (id) => {
        set((state) => ({ messages: state.messages.filter((m) => m.id !== id) }))
        queueMessagesSync(get)
      },
      resendMessage: (id) => {
        set((state) => ({
          messages: state.messages.map((m) =>
            m.id === id ? { ...m, status: 'sent' as MessageStatus, createdAt: new Date().toISOString() } : m
          ),
        }))
        queueMessagesSync(get)
      },
      syncFromServer: async (slugOrId?: string) => {
        if (isLocalComputerMode()) return
        const target = slugOrId || getSlug()
        if (!target || typeof schoolsApi?.getMessages !== 'function') return
        try {
          const res = await schoolsApi.getMessages(target)
          if (Array.isArray(res?.messages)) {
            set({ messages: res.messages as Message[] })
          }
        } catch {
          /* preserve local cache on error */
        }
      },
    }),
    {
      name: 'edutech-messages',
      storage: createNamespacedStorage('edutech-messages'),
      version: 1,
    }
  )
)

registerStoreReset(() => {
  useMessageStore.setState({ messages: [] })
})
