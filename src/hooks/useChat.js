import { useState, useEffect, useCallback, useRef } from 'react'
import {
  sendMessage as sendMessageToApi,
  getChats,
  getChatMessages,
} from '../services/chatService'

// Ключ под локальные сообщения «черновика» (активного чата ещё нет на сервере)
const DRAFT_KEY = '__draft__'

// Backend DTO → UI-сообщение { id, text, sender, timestamp, files }
// content — discriminated union: { type: 'text', text } | { type: 'file', file_id, filename }
const toUiMessage = (m) => ({
  id: m.message_id,
  sender: m.role === 'user' ? 'user' : 'bot',
  timestamp: m.created_at,
  text: m.content && m.content.type === 'text' ? m.content.text : '',
  files:
    m.content && m.content.type === 'file'
      ? [{ fileId: m.content.file_id, filename: m.content.filename || m.content.file_id }]
      : [],
})

// Backend ChatSummary → UI-чат { id, title, updatedAt }
const toUiChat = (c) => ({
  id: c.chat_id,
  title: c.title,
  updatedAt: c.updated_at,
})

export function useChat() {
  const [chats, setChats] = useState([])
  // messagesByChat: { [chatId]: UI-сообщения } + [DRAFT_KEY] для локального черновика
  const [messagesByChat, setMessagesByChat] = useState({})
  const [activeChatId, setActiveChatId] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isChatsLoading, setIsChatsLoading] = useState(true)
  const [isMessagesLoading, setIsMessagesLoading] = useState(false)

  const localIdRef = useRef(0)
  const nextLocalId = () => `local-${++localIdRef.current}`

  const loadChats = useCallback(async () => {
    try {
      const list = await getChats()
      const uiChats = Array.isArray(list) ? list.map(toUiChat) : []
      setChats(uiChats)
      return uiChats
    } catch {
      // 401 сбрасывает сессию в api.js; 403/сеть — просто пустой список
      setChats([])
      return []
    }
  }, [])

  const loadMessages = useCallback(async (chatId) => {
    setIsMessagesLoading(true)
    try {
      const data = await getChatMessages(chatId)
      const uiMessages = data && Array.isArray(data.messages) ? data.messages.map(toUiMessage) : []
      setMessagesByChat((prev) => ({ ...prev, [chatId]: uiMessages }))
    } catch {
      setMessagesByChat((prev) => ({ ...prev, [chatId]: [] }))
    } finally {
      setIsMessagesLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      let uiChats = []
      try {
        const list = await getChats()
        uiChats = Array.isArray(list) ? list.map(toUiChat) : []
      } catch {
        // 401 сбрасывает сессию в api.js; 403/сеть — просто пустой список
        uiChats = []
      }
      if (cancelled) return
      setChats(uiChats)
      if (uiChats.length > 0) {
        setActiveChatId(uiChats[0].id)
        loadMessages(uiChats[0].id)
      }
      setIsChatsLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [loadMessages])

  const activeChat = {
    id: activeChatId,
    title: activeChatId != null
      ? (chats.find((c) => c.id === activeChatId) || {}).title || 'Чат'
      : 'Новый чат',
    messages: activeChatId != null ? messagesByChat[activeChatId] || [] : messagesByChat[DRAFT_KEY] || [],
  }

  const appendLocalMessage = useCallback((key, message) => {
    setMessagesByChat((prev) => ({ ...prev, [key]: [...(prev[key] || []), message] }))
  }, [])

  const sendMessage = useCallback(async (text, options = {}) => {
    const { files = [], bindToRoles = false } = options
    const trimmed = text.trim()
    if (!trimmed) return

    const key = activeChatId == null ? DRAFT_KEY : activeChatId
    const userMessage = {
      id: nextLocalId(),
      text: trimmed,
      sender: 'user',
      timestamp: new Date().toISOString(),
      // fileId присвоит сервер после индексации — в оптимистичном сообщении
      // показываем хотя бы имена файлов
      files: files.map((f) => ({ fileId: f.name, filename: f.name })),
    }
    appendLocalMessage(key, userMessage)
    setIsLoading(true)

    try {
      const data = await sendMessageToApi(trimmed, activeChatId, files, bindToRoles)
      const botMessage = {
        id: nextLocalId(),
        text: data.response,
        sender: 'bot',
        timestamp: new Date().toISOString(),
      }

      if (data.chat_id == null || data.chat_id === activeChatId) {
        // Отказ без подписки (chat_id = null) или ответ в текущем чате —
        // диалог показываем локально, список чатов обновляем в фоне.
        appendLocalMessage(key, botMessage)
        if (data.chat_id != null) {
          loadChats()
        }
      } else {
        // Сервер создал новый чат — переключаемся на него и подтягиваем
        // историю с сервера (там ровно та пара сообщений, что мы отправили).
        setActiveChatId(data.chat_id)
        await loadChats()
        await loadMessages(data.chat_id)
      }
    } catch {
      appendLocalMessage(key, {
        id: nextLocalId(),
        text: 'Ошибка соединения с сервером. Попробуйте позже.',
        sender: 'bot',
        timestamp: new Date().toISOString(),
      })
    } finally {
      setIsLoading(false)
    }
  }, [activeChatId, appendLocalMessage, loadChats, loadMessages])

  // Кнопка «Новый чат» открывает локальный черновик: серверный чат создаётся
  // только при отправке первого сообщения (sendMessage без chat_id) и сразу
  // получает название из текста сообщения. Закрыть черновик, ничего не отправив,
  // можно просто переключившись на другой чат — на сервере он не появится.
  const createNewChat = useCallback(() => {
    setActiveChatId(null)
    setMessagesByChat((prev) => ({ ...prev, [DRAFT_KEY]: [] }))
  }, [])

  const selectChat = useCallback((chatId) => {
    setActiveChatId(chatId)
    loadMessages(chatId)
  }, [loadMessages])

  return {
    chats,
    activeChat,
    activeChatId,
    isLoading,
    isChatsLoading,
    isMessagesLoading,
    sendMessage,
    createNewChat,
    selectChat,
  }
}
