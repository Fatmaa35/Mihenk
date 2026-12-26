import { useMutation } from '@tanstack/react-query'
import { api } from './client'

/** Sunucu mesajı 2000, bağlamı 8000 karakterle sınırlıyor. */
export function reportPayload(question: string, answer: string, sessionId: string | null) {
  return {
    category: 'content' as const,
    message: `Asistan yanıtı bildirildi: ${answer}`.slice(0, 2000),
    context: { source: 'mobile_assistant', question: question.slice(0, 1000), session_id: sessionId },
  }
}

/** Uygunsuz asistan yanıtını, uygulamadan çıkmadan ekibe bildirir. */
export function useReportAnswer() {
  return useMutation({
    mutationFn: ({ question, answer, sessionId }: { question: string; answer: string; sessionId: string | null }) =>
      api<unknown>('/me/beta-feedback', {
        method: 'POST',
        body: JSON.stringify(reportPayload(question, answer, sessionId)),
      }),
  })
}
