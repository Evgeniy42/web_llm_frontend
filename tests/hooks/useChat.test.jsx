import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useChat } from '../../src/hooks/useChat'
import {
  sendMessage as sendMessageToApi,
  getChats,
  createChat as createChatApi,
  getChatMessages,
} from '../../src/services/chatService'

vi.mock('../../src/services/chatService', () => ({
  sendMessage: vi.fn(),
  getChats: vi.fn(),
  createChat: vi.fn(),
  getChatMessages: vi.fn(),
}))

const chatSummary = (chat_id, title = 'Чат', updated_at = '2026-11-25T19:58:12.345678+03:00') => ({
  chat_id,
  title,
  updated_at,
})

const apiMessage = (message_id, role, text) => ({
  message_id,
  role,
  content: { type: 'text', text },
  created_at: '2026-11-25T19:58:12.345678+03:00',
})

describe('useChat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getChats.mockResolvedValue([])
    getChatMessages.mockResolvedValue({ chat_id: 1, messages: [] })
  })

  it('загружает чаты с сервера, первый делает активным и подтягивает его сообщения', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый'), chatSummary(2, 'Второй')])
    getChatMessages.mockResolvedValue({ chat_id: 1, messages: [apiMessage(1, 'user', 'Привет')] })

    const { result } = renderHook(() => useChat())

    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    expect(getChats).toHaveBeenCalledTimes(1)
    expect(getChatMessages).toHaveBeenCalledWith(1)
    expect(result.current.chats.map((c) => c.title)).toEqual(['Первый', 'Второй'])
    expect(result.current.activeChatId).toBe(1)
    expect(result.current.activeChat.title).toBe('Первый')

    await waitFor(() => expect(result.current.activeChat.messages).toHaveLength(1))
    expect(result.current.activeChat.messages[0]).toMatchObject({ text: 'Привет', sender: 'user' })
  })

  it('отправляет сообщение в активный чат и показывает ответ GLM', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый')])
    sendMessageToApi.mockResolvedValue({ response: 'Ответ GLM', chat_id: 1 })

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    await act(async () => {
      await result.current.sendMessage('Привет')
    })

    expect(sendMessageToApi).toHaveBeenCalledWith('Привет', 1, [], false)
    const messages = result.current.activeChat.messages
    expect(messages).toHaveLength(2)
    expect(messages[0]).toMatchObject({ text: 'Привет', sender: 'user', files: [] })
    expect(messages[1]).toMatchObject({ text: 'Ответ GLM', sender: 'bot' })
    expect(result.current.isLoading).toBe(false)
  })

  it('передаёт файлы и bind_to_roles в API, оптимистично показывая вложения', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый')])
    sendMessageToApi.mockResolvedValue({ response: 'Изучил файлы', chat_id: 1 })
    const fileA = new File(['a'], 'отчет.pdf', { type: 'application/pdf' })
    const fileB = new File(['b'], 'договор.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    await act(async () => {
      await result.current.sendMessage('Посмотри документы', { files: [fileA, fileB], bindToRoles: true })
    })

    expect(sendMessageToApi).toHaveBeenCalledWith('Посмотри документы', 1, [fileA, fileB], true)
    const userMsg = result.current.activeChat.messages[0]
    expect(userMsg.files).toEqual([
      { fileId: 'отчет.pdf', filename: 'отчет.pdf' },
      { fileId: 'договор.docx', filename: 'договор.docx' },
    ])
    expect(userMsg.text).toBe('Посмотри документы')
  })

  it('без активного чата переключается на чат, созданный сервером', async () => {
    getChats
      .mockResolvedValueOnce([]) // монтирование: чатов нет
      .mockResolvedValueOnce([chatSummary(42, 'Привет!')]) // после отправки
    sendMessageToApi.mockResolvedValue({ response: 'Здравствуйте', chat_id: 42 })
    getChatMessages.mockResolvedValue({
      chat_id: 42,
      messages: [apiMessage(1, 'user', 'Привет!'), apiMessage(2, 'assistant', 'Здравствуйте')],
    })

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))
    expect(result.current.activeChatId).toBeNull()

    await act(async () => {
      await result.current.sendMessage('Привет!')
    })

    expect(sendMessageToApi).toHaveBeenCalledWith('Привет!', null, [], false)
    expect(result.current.activeChatId).toBe(42)
    expect(result.current.chats[0]).toMatchObject({ id: 42, title: 'Привет!' })
    expect(result.current.activeChat.messages).toHaveLength(2)
  })

  it('отказ без подписки (chat_id = null) показывается в диалоге, чат не пересоздаётся', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый')])
    sendMessageToApi.mockResolvedValue({
      response: 'У вас нет подписки. Доступ к чату запрещен.',
      chat_id: null,
    })

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    await act(async () => {
      await result.current.sendMessage('Привет')
    })

    const messages = result.current.activeChat.messages
    expect(messages).toHaveLength(2)
    expect(messages[1].text).toContain('нет подписки')
    expect(result.current.activeChatId).toBe(1)
  })

  it('игнорирует пустое сообщение и не ходит в API', async () => {
    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    await act(async () => {
      await result.current.sendMessage('   ')
    })

    expect(sendMessageToApi).not.toHaveBeenCalled()
  })

  it('при ошибке API добавляет сообщение об ошибке и сбрасывает isLoading', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый')])
    sendMessageToApi.mockRejectedValue(new Error('сеть недоступна'))

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    await act(async () => {
      await result.current.sendMessage('Привет')
    })

    const messages = result.current.activeChat.messages
    expect(messages).toHaveLength(2)
    expect(messages[1].sender).toBe('bot')
    expect(messages[1].text).toContain('Ошибка соединения')
    expect(result.current.isLoading).toBe(false)
  })

  it('createNewChat открывает локальный черновик без обращения к серверу', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый')])

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))
    expect(result.current.activeChatId).toBe(1)

    act(() => {
      result.current.createNewChat()
    })

    expect(createChatApi).not.toHaveBeenCalled()
    expect(getChats).toHaveBeenCalledTimes(1)
    expect(result.current.activeChatId).toBeNull()
    expect(result.current.activeChat.title).toBe('Новый чат')
    expect(result.current.activeChat.messages).toEqual([])
    expect(result.current.chats).toHaveLength(1)
  })

  it('черновик создаётся на сервере только при отправке первого сообщения', async () => {
    getChats
      .mockResolvedValueOnce([chatSummary(1, 'Первый')])
      .mockResolvedValueOnce([chatSummary(9, 'Первое сообщение!'), chatSummary(1, 'Первый')])
    sendMessageToApi.mockResolvedValue({ response: 'ok', chat_id: 9 })
    getChatMessages.mockResolvedValue({
      chat_id: 9,
      messages: [apiMessage(1, 'user', 'Первое сообщение!')],
    })

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    act(() => {
      result.current.createNewChat()
    })
    expect(createChatApi).not.toHaveBeenCalled()
    expect(result.current.activeChatId).toBeNull()

    await act(async () => {
      await result.current.sendMessage('Первое сообщение!')
    })

    expect(createChatApi).not.toHaveBeenCalled()
    expect(sendMessageToApi).toHaveBeenCalledWith('Первое сообщение!', null, [], false)
    expect(result.current.activeChatId).toBe(9)
    expect(result.current.chats[0]).toMatchObject({ id: 9, title: 'Первое сообщение!' })
    expect(result.current.activeChat.messages[0]).toMatchObject({ text: 'Первое сообщение!' })
  })

  it('переключение на другой чат закрывает черновик — на сервере он не создаётся', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый'), chatSummary(2, 'Второй')])
    getChatMessages.mockResolvedValue({ chat_id: 1, messages: [apiMessage(1, 'user', 'Привет')] })

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    act(() => {
      result.current.createNewChat()
    })
    await act(async () => {
      result.current.selectChat(1)
    })

    expect(createChatApi).not.toHaveBeenCalled()
    expect(result.current.activeChatId).toBe(1)
    expect(result.current.chats).toHaveLength(2)
  })

  it('selectChat загружает сообщения выбранного чата с сервера', async () => {
    getChats.mockResolvedValue([chatSummary(1, 'Первый'), chatSummary(2, 'Второй')])
    getChatMessages.mockImplementation((chatId) =>
      Promise.resolve({
        chat_id: chatId,
        messages: [apiMessage(1, 'user', `Сообщение чата ${chatId}`)],
      }),
    )

    const { result } = renderHook(() => useChat())
    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    await act(async () => {
      result.current.selectChat(2)
    })

    expect(result.current.activeChatId).toBe(2)
    await waitFor(() =>
      expect(result.current.activeChat.messages[0]?.text).toBe('Сообщение чата 2'),
    )
  })

  it('при недоступности API на монтировании показывает пустой список чатов', async () => {
    getChats.mockRejectedValue(new Error('HTTP 403'))

    const { result } = renderHook(() => useChat())

    await waitFor(() => expect(result.current.isChatsLoading).toBe(false))

    expect(result.current.chats).toEqual([])
    expect(result.current.activeChatId).toBeNull()
    expect(result.current.activeChat.messages).toEqual([])
  })
})
