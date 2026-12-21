import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Chat from '../../src/components/Chat'
import { downloadChatFile } from '../../src/services/chatService'

vi.mock('../../src/services/chatService', () => ({
  downloadChatFile: vi.fn(),
}))

const emptyChat = { id: 1, title: 'Чат', messages: [] }
const chatWithMessages = {
  id: 1,
  title: 'Чат',
  messages: [
    { id: 1, text: 'Привет', sender: 'user', timestamp: '2026-01-01T00:00:00Z' },
    { id: 2, text: 'Здравствуйте', sender: 'bot', timestamp: '2026-01-01T00:00:01Z' },
  ],
}

describe('Chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it('показывает заглушку, когда сообщений нет', () => {
    render(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={false} />)

    expect(screen.getByText('Начните диалог — напишите первое сообщение')).toBeInTheDocument()
  })

  it('рендерит сообщения с подписями отправителей', () => {
    render(<Chat chat={chatWithMessages} onSendMessage={() => {}} isLoading={false} />)

    expect(screen.getByText('Привет')).toBeInTheDocument()
    expect(screen.getByText('Здравствуйте')).toBeInTheDocument()
    expect(screen.getByText('Вы')).toBeInTheDocument()
    expect(screen.getByText('GLM')).toBeInTheDocument()
  })

  it('рендерит markdown в сообщениях бота', () => {
    const chatWithMarkdown = {
      id: 1,
      title: 'Чат',
      messages: [
        {
          id: 1,
          text: 'Вот **жирный** текст\n\n- пункт 1\n- пункт 2\n\n`код`',
          sender: 'bot',
          timestamp: '2026-01-01T00:00:00Z',
        },
      ],
    }

    render(<Chat chat={chatWithMarkdown} onSendMessage={() => {}} isLoading={false} />)

    expect(screen.getByText('жирный')).toBeInTheDocument()
    expect(screen.getByText('пункт 1')).toBeInTheDocument()
    expect(screen.getByText('код')).toBeInTheDocument()
    expect(screen.getByText('жирный').tagName).toBe('STRONG')
    expect(screen.getByText('код').tagName).toBe('CODE')
  })

  it('отправляет сообщение и очищает поле ввода', async () => {
    const onSendMessage = vi.fn()
    render(<Chat chat={emptyChat} onSendMessage={onSendMessage} isLoading={false} />)

    const input = screen.getByPlaceholderText('Введите сообщение...')
    await userEvent.type(input, 'Тестовое сообщение{Enter}')

    expect(onSendMessage).toHaveBeenCalledWith('Тестовое сообщение', { files: [], bindToRoles: false })
    expect(input).toHaveValue('')
  })

  it('при отправке передаёт прикреплённые файлы с общим флагом роли и очищает панель', async () => {
    const onSendMessage = vi.fn()
    render(<Chat chat={emptyChat} onSendMessage={onSendMessage} isLoading={false} />)

    const fileA = new File(['a'], 'отчет.pdf', { type: 'application/pdf' })
    const fileB = new File(['b'], 'договор.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    await userEvent.upload(screen.getByLabelText('Файл для прикрепления'), [fileA, fileB])
    await userEvent.click(screen.getByRole('checkbox', { name: /только собственной роли/ }))

    await userEvent.type(screen.getByPlaceholderText('Введите сообщение...'), 'Вот документы{Enter}')

    expect(onSendMessage).toHaveBeenCalledWith('Вот документы', { files: [fileA, fileB], bindToRoles: true })
    expect(screen.queryByText(/отчет\.pdf/)).not.toBeInTheDocument()
    expect(screen.queryByText(/договор\.docx/)).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('удаляет только выбранный файл из нескольких прикреплённых', async () => {
    render(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={false} />)

    const fileA = new File(['a'], 'отчет.pdf', { type: 'application/pdf' })
    const fileB = new File(['b'], 'договор.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    await userEvent.upload(screen.getByLabelText('Файл для прикрепления'), [fileA, fileB])

    await userEvent.click(screen.getByRole('button', { name: 'Убрать файл отчет.pdf' }))

    expect(screen.queryByText(/отчет\.pdf/)).not.toBeInTheDocument()
    expect(screen.getByText(/договор\.docx/)).toBeInTheDocument()
  })

  it('рендерит файл, прикреплённый к сообщению в истории', () => {
    const chatWithFile = {
      id: 1,
      title: 'Чат',
      messages: [
        {
          id: 1,
          text: '',
          sender: 'user',
          timestamp: '2026-01-01T00:00:00Z',
          files: [{ fileId: 'отчет', filename: 'отчет.pdf' }],
        },
      ],
    }

    render(<Chat chat={chatWithFile} onSendMessage={() => {}} isLoading={false} />)

    expect(screen.getByText('отчет.pdf')).toBeInTheDocument()
  })

  it('скачивает файл из истории по клику на него', async () => {
    downloadChatFile.mockResolvedValue(undefined)
    const chatWithFile = {
      id: 1,
      title: 'Чат',
      messages: [
        {
          id: 1,
          text: '',
          sender: 'user',
          timestamp: '2026-01-01T00:00:00Z',
          files: [{ fileId: 'отчет', filename: 'отчет.pdf' }],
        },
      ],
    }

    render(<Chat chat={chatWithFile} onSendMessage={() => {}} isLoading={false} />)

    await userEvent.click(screen.getByRole('button', { name: 'отчет.pdf' }))

    expect(downloadChatFile).toHaveBeenCalledWith('отчет', 'отчет.pdf')
  })

  it('показывает ошибку, если скачивание файла из истории не удалось', async () => {
    downloadChatFile.mockRejectedValue(new Error('HTTP 404'))
    const chatWithFile = {
      id: 1,
      title: 'Чат',
      messages: [
        {
          id: 1,
          text: '',
          sender: 'user',
          timestamp: '2026-01-01T00:00:00Z',
          files: [{ fileId: 'отчет', filename: 'отчет.pdf' }],
        },
      ],
    }

    render(<Chat chat={chatWithFile} onSendMessage={() => {}} isLoading={false} />)

    await userEvent.click(screen.getByRole('button', { name: 'отчет.pdf' }))

    expect(await screen.findByText(/Не удалось скачать файл/)).toBeInTheDocument()
  })

  it('не отправляет сообщение, состоящее из пробелов', async () => {
    const onSendMessage = vi.fn()
    render(<Chat chat={emptyChat} onSendMessage={onSendMessage} isLoading={false} />)

    await userEvent.type(screen.getByPlaceholderText('Введите сообщение...'), '   {Enter}')

    expect(onSendMessage).not.toHaveBeenCalled()
  })

  it('блокирует ввод и кнопки во время загрузки', () => {
    render(<Chat chat={chatWithMessages} onSendMessage={() => {}} isLoading={true} />)

    expect(screen.getByPlaceholderText('Введите сообщение...')).toBeDisabled()
    const buttons = screen.getAllByRole('button')
    expect(buttons.length).toBeGreaterThan(0)
    for (const button of buttons) {
      expect(button).toBeDisabled()
    }
  })

  it('показывает прикреплённый файл и галочку доступа по роли', async () => {
    render(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={false} />)

    const file = new File(['содержимое'], 'отчет.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('Файл для прикрепления'), file)

    expect(screen.getByText(/отчет\.pdf/)).toBeInTheDocument()
    const checkbox = screen.getByRole('checkbox', { name: /только собственной роли/ })
    expect(checkbox).not.toBeChecked()

    await userEvent.click(checkbox)
    expect(checkbox).toBeChecked()
  })

  it('убирает файл и галочку по кнопке удаления', async () => {
    render(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={false} />)

    const file = new File(['содержимое'], 'отчет.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('Файл для прикрепления'), file)

    await userEvent.click(screen.getByRole('button', { name: 'Убрать файл отчет.pdf' }))

    expect(screen.queryByText(/отчет\.pdf/)).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('при ожидании ответа на сообщение с файлом показывает «Загружаю и читаю файл...»', async () => {
    const { rerender } = render(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={false} />)

    const file = new File(['содержимое'], 'отчет.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('Файл для прикрепления'), file)
    await userEvent.type(screen.getByPlaceholderText('Введите сообщение...'), 'Вот файл{Enter}')

    rerender(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={true} />)

    expect(screen.getByText('Загружаю и читаю файл...')).toBeInTheDocument()
  })

  it('при ожидании ответа на обычное сообщение подписи нет', async () => {
    const { rerender } = render(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={false} />)

    await userEvent.type(screen.getByPlaceholderText('Введите сообщение...'), 'Привет{Enter}')

    rerender(<Chat chat={emptyChat} onSendMessage={() => {}} isLoading={true} />)

    expect(screen.queryByText('Загружаю и читаю файл...')).not.toBeInTheDocument()
  })
})
