import { useMutation, useQueryClient } from '@tanstack/react-query'
import { alertKeys } from './alerts'
import { api } from './client'
import { invalidateReading } from './library'
import { formatPrice } from './offers'

/** Asistanın önerdiği, kişi onaylayana kadar uygulanmayan işlem. */
export type ChatAction = {
  action_type: 'add_to_library' | 'favorite' | 'set_price_alert' | 'update_progress' | 'finish_book'
  book_id: string
  book_title: string
  arguments: Record<string, string | number | boolean>
  confirmation: string
}

/** Anahtar işlem önerildiğinde üretilir; yeniden denemede aynı kalır ki işlem iki kez uygulanmasın. */
export type PendingAction = { action: ChatAction; key: string }

export function newActionKey(): string {
  const part = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0')
  return `mobil-${Date.now().toString(36)}-${part()}${part()}`
}

export function actionRequest(action: ChatAction, key: string) {
  return { action, idempotency_key: key }
}

export function useExecuteAction() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ action, key }: PendingAction) =>
      api<unknown>('/me/chat/actions/execute', { method: 'POST', body: JSON.stringify(actionRequest(action, key)) }),
    onSuccess: () => {
      void invalidateReading(client)
      void client.invalidateQueries({ queryKey: alertKeys.alerts })
    },
  })
}

const CONFIRM = new Set(['onayla', 'onaylıyorum', 'evet', 'tamam', 'olur'])
const CANCEL = new Set(['vazgeç', 'hayır', 'iptal', 'istemiyorum'])

/** Düğmeye basmak yerine "evet" ya da "vazgeç" yazan kişi de anlaşılır. */
export function typedDecision(text: string): 'confirm' | 'cancel' | null {
  // Türkçe büyük I ve İ, telefonun dil ayarından bağımsız küçültülür.
  const word = text.trim().replace(/[.!]+$/, '').replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase()
  if (CONFIRM.has(word)) return 'confirm'
  return CANCEL.has(word) ? 'cancel' : null
}

const SHELF_DONE: Record<string, string> = {
  to_read: 'okuyacakların arasında', reading: 'şu an okudukların arasında',
  read: 'okundu olarak işaretlendi', abandoned: 'bıraktıkların arasında',
}

export function actionDone({ action_type, book_title, arguments: args }: ChatAction): string {
  const book = `Tamam, “${book_title}”`
  switch (action_type) {
    case 'add_to_library': return `${book} ${SHELF_DONE[String(args.shelf)] ?? 'kitaplığında'}.`
    case 'favorite': return `${book} favorilerinde.`
    case 'finish_book': return `${book} okundu olarak işaretlendi.`
    case 'update_progress': return `${book} için ${args.current_page}. sayfa kaydedildi.`
    case 'set_price_alert':
      return `${book} ${formatPrice(Number(args.target_price_minor), 'TRY')} ve altına inince Bugün ekranında haber veririz.`
  }
}
