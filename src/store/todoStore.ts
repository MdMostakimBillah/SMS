import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, getSlug } from '@/lib/storage'
import { isLocalComputerMode } from '@/lib/storageMode'
import { schoolsApi } from '@/lib/api'

export type TodoPriority = 'low' | 'medium' | 'high'
export type TodoStatus = 'pending' | 'in-progress' | 'completed'

export interface TodoTask {
  id: string
  title: string
  titleBn: string
  description: string
  descriptionBn: string
  dueDate: string
  priority: TodoPriority
  status: TodoStatus
  assignedTo: string[]
  createdBy: string
  createdAt: string
  completedAt?: string
}

interface TodoState {
  todos: TodoTask[]
  serverSynced: boolean
  addTodo: (todo: TodoTask) => void
  updateTodo: (id: string, data: Partial<TodoTask>) => void
  deleteTodo: (id: string) => void
  syncFromServer: (slugOrId?: string) => Promise<void>
}

let syncTimer: ReturnType<typeof setTimeout> | null = null
function queueTodosSync(get: () => TodoState) {
  if (isLocalComputerMode()) return
  const slug = getSlug()
  if (!slug || typeof schoolsApi?.saveTodos !== 'function') return
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    void schoolsApi.saveTodos(slug, get().todos).catch(() => {})
  }, 250)
}

export const useTodoStore = create<TodoState>()(
  persist(
    (set, get) => ({
      todos: [],
      serverSynced: false,

      addTodo: (todo) => {
        set((state) => ({ todos: [...state.todos, todo] }))
        queueTodosSync(get)
      },

      updateTodo: (id, data) => {
        set((state) => ({
          todos: state.todos.map((t) => (t.id === id ? { ...t, ...data } : t)),
        }))
        queueTodosSync(get)
      },

      deleteTodo: (id) => {
        set((state) => ({
          todos: state.todos.filter((t) => t.id !== id),
        }))
        queueTodosSync(get)
      },

      syncFromServer: async (slugOrId?: string) => {
        if (isLocalComputerMode()) {
          set({ serverSynced: true })
          return
        }
        const target = slugOrId || getSlug()
        if (!target || typeof schoolsApi?.getTodos !== 'function') return
        try {
          const res = await schoolsApi.getTodos(target)
          if (Array.isArray(res?.todos)) {
            set({ todos: res.todos as TodoTask[], serverSynced: true })
          }
        } catch {
          /* preserve local cache on error */
        }
      },
    }),
    {
      name: 'edutech-todos',
      storage: createNamespacedStorage('edutech-todos'),
      partialize: (state) => ({ todos: state.todos }),
      version: 1,
    }
  )
)

registerStoreReset(() => {
  useTodoStore.setState({ todos: [], serverSynced: false })
})

registerStoreLoad(() => {
  const slug = sessionStorage.getItem('edutech_inst_slug')
  if (!slug) return
  try {
    const raw = localStorage.getItem(`edutech-todos_${slug}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed.state) useTodoStore.setState({ ...parsed.state, serverSynced: false })
    } else {
      useTodoStore.setState({ todos: [], serverSynced: false })
    }
  } catch {
    useTodoStore.setState({ todos: [], serverSynced: false })
  }
})
