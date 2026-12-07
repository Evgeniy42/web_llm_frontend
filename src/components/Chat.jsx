import { useState, useRef, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { downloadChatFile } from '../services/chatService'

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
}

function LoadingIndicator({ text }) {
  return (
    <div className="message message--bot message--loading">
      <div className="message__avatar">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <line x1="9" y1="1" x2="9" y2="4" />
          <line x1="15" y1="1" x2="15" y2="4" />
          <line x1="9" y1="20" x2="9" y2="23" />
          <line x1="15" y1="20" x2="15" y2="23" />
          <line x1="20" y1="9" x2="23" y2="9" />
          <line x1="20" y1="14" x2="23" y2="14" />
          <line x1="1" y1="9" x2="4" y2="9" />
          <line x1="1" y1="14" x2="4" y2="14" />
        </svg>
      </div>
      <div className="message__content">
        <span className="message__sender">GLM</span>
        <div className="message__text message__text--loading">
          {text ? (
            <span className="message__loading-text">{text}</span>
          ) : (
            <>
              <span className="loading-dot" />
              <span className="loading-dot" />
              <span className="loading-dot" />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Chat({ chat, onSendMessage, scrollToMessageId, isLoading, isMessagesLoading }) {
  const [input, setInput] = useState('')
  const [attachedFiles, setAttachedFiles] = useState([])
  const [roleOnly, setRoleOnly] = useState(false)
  const [downloadError, setDownloadError] = useState(null)
  // Подпись индикатора ожидания: сообщение с файлами обрабатывается дольше
  const [loadingHint, setLoadingHint] = useState(null)
  const messagesEndRef = useRef(null)
  const messagesContainerRef = useRef(null)
  const inputRef = useRef(null)
  const fileInputRef = useRef(null)
  const showMessages = chat.messages.length > 0

  // Автовысота поля ввода: растём по содержимому до лимита, дальше — скролл
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [chat.messages])

  useEffect(() => {
    if (scrollToMessageId == null) return
    const container = messagesContainerRef.current
    if (!container) return
    const el = container.querySelector(`[data-message-id="${scrollToMessageId}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [scrollToMessageId])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!input.trim()) return
    setLoadingHint(attachedFiles.length > 0 ? 'Загружаю и читаю файл...' : null)
    onSendMessage(input, { files: attachedFiles, bindToRoles: roleOnly })
    setInput('')
    setAttachedFiles([])
    setRoleOnly(false)
  }

  // Enter — отправка, Shift+Enter — перенос строки
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit(e)
    }
  }

  const handleAttachClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = (event) => {
    const selected = Array.from(event.target.files ?? [])
    if (selected.length > 0) {
      setAttachedFiles((prev) => {
        // не даём прикрепить два файла с одинаковым именем и размером
        const existing = new Set(prev.map((f) => `${f.name}:${f.size}`))
        return [...prev, ...selected.filter((f) => !existing.has(`${f.name}:${f.size}`))]
      })
    }
    // чтобы можно было прикрепить тот же файл повторно
    event.target.value = ''
  }

  const removeAttachedFile = (file) => {
    setAttachedFiles((prev) => prev.filter((f) => !(f.name === file.name && f.size === file.size)))
  }

  // Скачивание работает для сообщений из истории (серверные id);
  // fileId оптимистичных локальных сообщений станет настоящим после перезагрузки
  const handleFileDownload = async (file) => {
    setDownloadError(null)
    try {
      await downloadChatFile(file.fileId, file.filename)
    } catch {
      setDownloadError(`Не удалось скачать файл «${file.filename}». Попробуйте позже.`)
    }
  }

  return (
    <main className="chat">
      <div className="chat__messages" ref={messagesContainerRef}>
        {!showMessages && isMessagesLoading && <LoadingIndicator />}
        {!showMessages && !isMessagesLoading && (
          <div className="chat__empty">
            <svg
              className="chat__empty-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <p>Начните диалог — напишите первое сообщение</p>
          </div>
        )}
        {showMessages &&
          chat.messages.map((msg) => (
            <div key={msg.id} data-message-id={msg.id} className={`message message--${msg.sender}`}>
              <div className="message__avatar">
                {msg.sender === 'user' ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="4" width="16" height="16" rx="2" />
                    <rect x="9" y="9" width="6" height="6" />
                    <line x1="9" y1="1" x2="9" y2="4" />
                    <line x1="15" y1="1" x2="15" y2="4" />
                    <line x1="9" y1="20" x2="9" y2="23" />
                    <line x1="15" y1="20" x2="15" y2="23" />
                    <line x1="20" y1="9" x2="23" y2="9" />
                    <line x1="20" y1="14" x2="23" y2="14" />
                    <line x1="1" y1="9" x2="4" y2="9" />
                    <line x1="1" y1="14" x2="4" y2="14" />
                  </svg>
                )}
              </div>
              <div className="message__content">
                <span className="message__sender">
                  {msg.sender === 'user' ? 'Вы' : 'GLM'}
                </span>
                {(msg.files || []).length > 0 && (
                  <div className="message__files">
                    {msg.files.map((file) =>
                      typeof msg.id === 'number' ? (
                        <button
                          key={file.fileId}
                          type="button"
                          className="message__file message__file--link"
                          onClick={() => handleFileDownload(file)}
                          title={`Скачать ${file.filename}`}
                        >
                          <svg
                            className="message__file-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                          </svg>
                          <span className="message__file-name">{file.filename}</span>
                        </button>
                      ) : (
                        <div key={file.fileId} className="message__file">
                          <svg
                            className="message__file-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                          </svg>
                          <span className="message__file-name">{file.filename}</span>
                        </div>
                      ),
                    )}
                  </div>
                )}
                {msg.text &&
                  (msg.sender === 'bot' ? (
                    <div className="message__text message__text--md">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="message__text">{msg.text}</p>
                  ))}
              </div>
            </div>
          ))}
        <div ref={messagesEndRef} />
        {isLoading && <LoadingIndicator text={loadingHint} />}
      </div>
      <form className="chat__input-form" onSubmit={handleSubmit}>
        <div className="chat__composer">
          {downloadError && (
            <p className="chat__download-error" role="alert">
              {downloadError}
            </p>
          )}
          {attachedFiles.length > 0 && (
            <div className="chat__attachment">
              <ul className="chat__attachment-list">
                {attachedFiles.map((file) => (
                  <li key={`${file.name}:${file.size}`} className="chat__attachment-info">
                    <svg
                      className="chat__attachment-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    <span className="chat__attachment-name">
                      {file.name} ({formatSize(file.size)})
                    </span>
                    <button
                      type="button"
                      className="chat__attachment-remove"
                      onClick={() => removeAttachedFile(file)}
                      disabled={isLoading}
                      aria-label={`Убрать файл ${file.name}`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
              <label className="chat__attachment-role">
                <input
                  type="checkbox"
                  checked={roleOnly}
                  onChange={(e) => setRoleOnly(e.target.checked)}
                  disabled={isLoading}
                />
                <span>Сделать файл доступен только собственной роли?</span>
              </label>
            </div>
          )}
          <div className="chat__input-wrapper">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="chat__file-input"
              aria-label="Файл для прикрепления"
              onChange={handleFileChange}
              disabled={isLoading}
            />
            <button
              type="button"
              className="btn btn--ghost chat__attach-btn"
              onClick={handleAttachClick}
              disabled={isLoading}
              aria-label="Прикрепить файл"
            >
              <svg
                className="btn-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
            <textarea
              ref={inputRef}
              rows="1"
              className="chat__input"
              placeholder="Введите сообщение..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
            />
          <button type="submit" className="btn btn--primary chat__send-btn" disabled={!input.trim() || isLoading}>
            <svg
              className="btn-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
        </div>
      </form>
    </main>
  )
}
