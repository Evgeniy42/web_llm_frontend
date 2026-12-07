import { get, post, postForm } from './api'

// Отправка сообщения. POST /chat/send — multipart-форма:
//   message        — текст сообщения (обязателен, 1–2000 символов);
//   chat_id        — существующий чат; не передаём — сервер создаст новый
//                    и вернёт его id в поле chat_id ответа;
//   file           — прикреплённые документы (повторяющееся поле формы,
//                    каждый файл — отдельное значение);
//   bind_to_roles  — общий для всех вложений флаг: true — файлы в векторной БД
//                    привязываются к ролям пользователя из JWT; false — любой роли.
// Ответ: { response, chat_id } (chat_id = null — отказ без подписки).
export async function sendMessage(message, chatId = null, files = [], bindToRoles = false) {
  const formData = new FormData()
  formData.append('message', message)
  if (chatId != null) {
    formData.append('chat_id', String(chatId))
  }
  for (const file of files) {
    formData.append('file', file)
  }
  formData.append('bind_to_roles', bindToRoles ? 'true' : 'false')
  return postForm('/chat/send', formData)
}

// Список чатов текущего пользователя, свежие первыми.
export async function getChats() {
  return get('/chat/chats')
}

// Создание пустого чата заранее.
export async function createChat(title) {
  return post('/chat/chats', title ? { title } : {})
}

// История сообщений чата в хронологическом порядке (старые → новые).
export async function getChatMessages(chatId) {
  return get(`/chat/chats/${chatId}/messages`)
}

// Скачивание файла из сообщения чата по file_id (doc_id в векторной БД).
// Аутентификация — по той же cookie-сессии; ответ отдаётся файлом,
// поэтому используем прямой fetch, а не JSON-клиент выше.
export async function downloadChatFile(fileId, filename) {
  const response = await fetch(`/api/v1/chat/files/${encodeURIComponent(fileId)}`, {
    credentials: 'include',
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.detail || body.message || `HTTP ${response.status}`)
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename || fileId
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
