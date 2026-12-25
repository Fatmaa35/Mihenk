/**
 * Öneri gerekçesinden hesap yüzdesi geçen cümleleri çıkarır. Sunucu, yapay zekâ
 * yanıt vermediğinde puanlamayı da yazıyor; okura kitabın kendisi yeter.
 */
export function plainReason(text: string): string {
  return text.split(/(?<=[.!?])\s+/).filter((sentence) => !/%\s?\d/.test(sentence)).join(' ').trim()
}
