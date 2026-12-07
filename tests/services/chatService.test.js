import { describe, it, expect, vi } from 'vitest'
import { get, post, postForm } from '../../src/services/api'
import { sendMessage, getChats, createChat, getChatMessages } from '../../src/services/chatService'

vi.mock('../../src/services/api', () => ({
  post: vi.fn(),
  postForm: vi.fn(),
  get: vi.fn(),
}))

describe('chatService', () => {
  it('sendMessage отправляет multipart-форму с текстом и bind_to_roles=false', async () => {
    postForm.mockResolvedValue({ response: 'ответ', chat_id: 42 })

    const result = await sendMessage('привет', 42)

    expect(postForm).toHaveBeenCalledWith('/chat/send', expect.any(FormData))
    const formData = postForm.mock.calls[0][1]
    expect(formData.get('message')).toBe('привет')
    expect(formData.get('chat_id')).toBe('42')
    expect(formData.get('bind_to_roles')).toBe('false')
    expect(formData.get('file')).toBeNull()
    expect(result).toEqual({ response: 'ответ', chat_id: 42 })
  })

  it('sendMessage без chat_id не добавляет его в форму — сервер создаст новый чат', async () => {
    postForm.mockResolvedValue({ response: 'ответ', chat_id: 7 })

    await sendMessage('привет')

    const formData = postForm.mock.calls[0][1]
    expect(formData.get('chat_id')).toBeNull()
  })

  it('sendMessage с файлом прикрепляет его и передаёт bind_to_roles=true', async () => {
    postForm.mockResolvedValue({ response: 'ответ', chat_id: 1 })
    const file = new File(['содержимое'], 'отчет.pdf', { type: 'application/pdf' })

    await sendMessage('посмотри файл', 1, [file], true)

    const formData = postForm.mock.calls[0][1]
    expect(formData.get('file')).toBe(file)
    expect(formData.get('bind_to_roles')).toBe('true')
  })

  it('sendMessage прикрепляет несколько файлов повторяющимся полем формы', async () => {
    postForm.mockResolvedValue({ response: 'ответ', chat_id: 1 })
    const fileA = new File(['a'], 'a.pdf', { type: 'application/pdf' })
    const fileB = new File(['b'], 'b.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })

    await sendMessage('два файла', 1, [fileA, fileB], false)

    const formData = postForm.mock.calls[0][1]
    expect(formData.getAll('file')).toEqual([fileA, fileB])
    expect(formData.get('bind_to_roles')).toBe('false')
  })

  it('getChats запрашивает список чатов текущего пользователя', async () => {
    get.mockResolvedValue([{ chat_id: 1, title: 'Чат', updated_at: '2026-11-25T19:58:12.345678+03:00' }])

    const result = await getChats()

    expect(get).toHaveBeenCalledWith('/chat/chats')
    expect(result).toHaveLength(1)
  })

  it('createChat создаёт пустой чат с названием или без', async () => {
    post.mockResolvedValue({ chat_id: 7, title: 'Новый чат', updated_at: '2026-11-25T19:58:12.345678+03:00' })

    await createChat()
    expect(post).toHaveBeenCalledWith('/chat/chats', {})

    await createChat('Мой чат')
    expect(post).toHaveBeenCalledWith('/chat/chats', { title: 'Мой чат' })
  })

  it('getChatMessages запрашивает историю сообщений чата', async () => {
    get.mockResolvedValue({ chat_id: 42, messages: [] })

    await getChatMessages(42)

    expect(get).toHaveBeenCalledWith('/chat/chats/42/messages')
  })
})
