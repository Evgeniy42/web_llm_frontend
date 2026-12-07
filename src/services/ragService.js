import { postForm } from './api'

// Загрузка документа в векторную БД для RAG (POST /rag/embed).
// multipart-форма: поле file — сам файл, doc_id — необязательный идентификатор
// (по умолчанию сервер берёт имя файла без расширения).
// allowed_roles — повторяющееся поле формы: каждая роль — отдельное значение.
// Пустой список — поле не отправляется вообще, документ доступен любой роли.
// Ответ всегда IngestResponseDTO: { success, message, doc_id, point_id, format } —
// даже при ошибке обработки на сервере success=false, а не HTTP-ошибка.
export async function ingestDocument(file, docId, allowedRoles = []) {
  const formData = new FormData()
  formData.append('file', file)
  if (docId) {
    formData.append('doc_id', docId)
  }
  for (const role of allowedRoles) {
    formData.append('allowed_roles', role)
  }
  return postForm('/rag/embed', formData)
}
