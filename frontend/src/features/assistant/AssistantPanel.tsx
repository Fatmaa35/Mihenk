import { FormEvent, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { Plus, Send, Trash2, X } from 'lucide-react'
import {
  useChatMessages, useChatSessions, useDeleteChatSession, useExecuteChatAction, useSendChat,
} from '../../shared/api/assistant'
import { useBootstrap } from '../../shared/api/queries'
import type { ChatAction, ChatBook, ChatMessage, ChatSource } from '../../shared/api/types'
import { Button, Dialog, IconButton, useToast } from '../../shared/ui'
import { activeViewFor } from '../../spa/routes'
import { konumuOku, konumuSinirla, konumuYaz, tasinabilirMi, type Konum } from './panelPosition'

/**
 * Yalnızca gezilebilir kaynakları gösterir.
 *
 * Kaynak adresleri modelin çıktısından geliyor ve burada tıklanabilir
 * bağlantı olarak çiziliyor. Sunucu tarafı da süzüyor, ama geçmiş
 * konuşmalardaki eski kayıtlar o süzgeçten önce yazılmış olabilir:
 * javascript: bir adres tıklandığında sayfanın kendi kökeninde çalışırdı.
 */
function gezilebilirKaynaklar(sources?: ChatSource[]): ChatSource[] {
  return (sources ?? []).filter((source) => {
    try {
      return ['http:', 'https:'].includes(new URL(source.url).protocol)
    } catch {
      return false
    }
  })
}
import { BookDetailDialog } from '../catalog/BookDetailDialog'

const GREETING: ChatMessage = {
  role: 'assistant',
  content: 'Merhaba! Kitaplar, yazarlar ve edebî kavramlar hakkında konuşabilir, kitaplığına göre öneri yapabilir ve okuma yolculuğuna eşlik edebilirim.',
}
const STARTERS = ['Kısa ve atmosferik bir roman öner', 'Şu an ne okuyorum?', 'Yıllık hedefim nasıl gidiyor?', 'Roman ile novella farkı nedir?']

function Message({ message, onOpenBook }: { message: ChatMessage; onOpenBook: (id: string) => void }) {
  return (
    <li className={`chat-message chat-message--${message.role}`}>
      <p>{message.content}</p>
      {!!message.books?.length && (
        <ul className="chat-message__books">
          {message.books.map((book) => (
            <li key={book.id}>
              <button type="button" onClick={() => onOpenBook(book.id)}>
                <strong>{book.title}</strong><span>{book.author}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!!gezilebilirKaynaklar(message.sources).length && (
        <div className="chat-message__sources">
          <p className="chat-message__sources-title">Yararlandığı kaynaklar</p>
          <ol>
            {gezilebilirKaynaklar(message.sources).map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer noopener">
                  {source.title}
                </a>
                {source.domain && <span>{source.domain}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  )
}

export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const location = useLocation()
  const session = useBootstrap()
  const sessions = useChatSessions(open)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const stored = useChatMessages(sessionId)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [suggestions, setSuggestions] = useState<string[]>(STARTERS)
  const [pendingAction, setPendingAction] = useState<ChatAction | null>(null)
  const [openBook, setOpenBook] = useState<string | null>(null)
  const send = useSendChat()
  const execute = useExecuteChatAction()
  const remove = useDeleteChatSession()
  const { notify } = useToast()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLOListElement>(null)

  // Seçilen eski konuşmanın mesajları geldiğinde ekrana yükle.
  useEffect(() => { if (sessionId && stored.data) setMessages(stored.data) }, [sessionId, stored.data])
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }) }, [messages, send.isPending])
  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !pendingAction && !openBook) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose, pendingAction, openBook])

  const contextBooks = (): Pick<ChatBook, 'id' | 'title' | 'author' | 'genre'>[] => {
    const profile = session.data?.profile
    if (!profile || activeViewFor(location.pathname) !== 'library') return []
    return [...profile.reading_books, ...profile.to_read_books].map(({ id, title, author, genre }) => ({ id, title, author, genre }))
  }

  const startNew = () => {
    setSessionId(null)
    setMessages([])
    setSuggestions(STARTERS)
    inputRef.current?.focus()
  }

  const ask = (raw: string) => {
    const text = raw.trim()
    if (text.length < 2 || send.isPending) return
    const history = messages
    setMessages((current) => [...current, { role: 'user', content: text }])
    setSuggestions([])
    if (inputRef.current) inputRef.current.value = ''
    send.mutate(
      { message: text, history, sessionId, view: activeViewFor(location.pathname), books: contextBooks() },
      {
        onSuccess: (reply) => {
          if (reply.session_id) setSessionId(reply.session_id)
          setMessages((current) => [...current, { role: 'assistant', content: reply.answer || 'Yanıt oluşturulamadı.', books: reply.books, sources: reply.sources }])
          setSuggestions(reply.suggestions)
          if (reply.pending_action) setPendingAction(reply.pending_action)
        },
        onError: (error) => {
          const message = error.name === 'AbortError' || /zaman aşımı/i.test(error.message) ? 'Yanıt çok uzun sürdü. Tekrar dener misin?' : error.message
          setMessages((current) => [...current, { role: 'assistant', content: message }])
          setSuggestions(['Tekrar dene'])
        },
      },
    )
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    ask(inputRef.current?.value ?? '')
  }

  const confirmAction = () => {
    if (!pendingAction) return
    execute.mutate(pendingAction, {
      onSuccess: () => {
        setMessages((current) => [...current, { role: 'assistant', content: `Tamam, “${pendingAction.book_title}” için işlemi tamamladım.` }])
        notify('Asistan işlemi tamamladı.', 'success')
        setPendingAction(null)
      },
      onError: (error) => notify(error.message, 'error'),
    })
  }

  const deleteSession = () => {
    if (!sessionId) return
    remove.mutate(sessionId, { onSuccess: () => { startNew(); notify('Konuşma silindi.', 'success') }, onError: (error) => notify(error.message, 'error') })
  }

  const shown = messages.length ? messages : [GREETING]

  // Pencereyi kullanıcı taşıyabilir. Konum yoksa varsayılan köşede durur.
  const panelRef = useRef<HTMLElement | null>(null)
  const [konum, setKonum] = useState<Konum | null>(() => konumuOku())
  const surukleme = useRef<{ dx: number; dy: number } | null>(null)

  // Ekran küçülünce pencere dışarıda kalabilir; başlığı tutulamazsa geri
  // getirilemez. Her yeniden boyutlandırmada içeri çekilir.
  useEffect(() => {
    if (!konum) return
    const duzelt = () => {
      const kutu = panelRef.current?.getBoundingClientRect()
      if (!kutu) return
      setKonum((mevcut) => {
        if (!mevcut) return mevcut
        const yeni = konumuSinirla(mevcut, { width: kutu.width, height: kutu.height },
                                   { width: window.innerWidth, height: window.innerHeight })
        return yeni.x === mevcut.x && yeni.y === mevcut.y ? mevcut : yeni
      })
    }
    duzelt()
    window.addEventListener('resize', duzelt)
    return () => window.removeEventListener('resize', duzelt)
  }, [konum, open])

  useEffect(() => { konumuYaz(konum) }, [konum])

  const tutamakBasla = (event: React.PointerEvent<HTMLElement>) => {
    if (!tasinabilirMi()) return
    // Başlıktaki düğme ve açılır listeye basınca taşıma başlamamalı.
    if ((event.target as HTMLElement).closest('button, select, a, input')) return
    const kutu = panelRef.current?.getBoundingClientRect()
    if (!kutu) return
    surukleme.current = { dx: event.clientX - kutu.left, dy: event.clientY - kutu.top }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const tutamakTasi = (event: React.PointerEvent<HTMLElement>) => {
    const tut = surukleme.current
    const kutu = panelRef.current?.getBoundingClientRect()
    if (!tut || !kutu) return
    event.preventDefault()
    setKonum(konumuSinirla(
      { x: event.clientX - tut.dx, y: event.clientY - tut.dy },
      { width: kutu.width, height: kutu.height },
      { width: window.innerWidth, height: window.innerHeight },
    ))
  }

  const tutamakBitir = (event: React.PointerEvent<HTMLElement>) => {
    surukleme.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  // Klavyeyle de taşınabilir: yön tuşları kaydırır, Escape varsayılana döner.
  const tutamakTus = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!tasinabilirMi()) return
    const adim = event.shiftKey ? 32 : 8
    const yonler: Record<string, Konum> = {
      ArrowLeft: { x: -adim, y: 0 }, ArrowRight: { x: adim, y: 0 },
      ArrowUp: { x: 0, y: -adim }, ArrowDown: { x: 0, y: adim },
    }
    if (event.key === 'Escape' && konum) { event.preventDefault(); setKonum(null); return }
    const yon = yonler[event.key]
    if (!yon) return
    const kutu = panelRef.current?.getBoundingClientRect()
    if (!kutu) return
    event.preventDefault()
    const simdiki = konum ?? { x: kutu.left, y: kutu.top }
    setKonum(konumuSinirla(
      { x: simdiki.x + yon.x, y: simdiki.y + yon.y },
      { width: kutu.width, height: kutu.height },
      { width: window.innerWidth, height: window.innerHeight },
    ))
  }

  return (
    <>
      <aside
        id="assistant-panel"
        ref={panelRef}
        className={`assistant${open ? ' is-open' : ''}${konum ? ' assistant--tasinmis' : ''}`}
        style={konum ? { left: konum.x, top: konum.y } : undefined}
        aria-label="Kitap asistanı"
        hidden={!open}
      >
        <header
          className="assistant__head"
          onPointerDown={tutamakBasla}
          onPointerMove={tutamakTasi}
          onPointerUp={tutamakBitir}
          onPointerCancel={tutamakBitir}
          onDoubleClick={() => setKonum(null)}
          onKeyDown={tutamakTus}
          tabIndex={0}
          role="group"
          aria-label="Asistan penceresi. Sürükleyerek ya da yön tuşlarıyla taşıyabilirsin; çift tıklama köşeye geri alır."
          title="Sürükleyerek taşı · çift tıkla köşeye al"
        >
          <div>
            <h2>Kitap asistanı</h2>
            <label className="visually-hidden" htmlFor="assistant-session">Konuşma</label>
            <select
              id="assistant-session"
              className="assistant__session"
              value={sessionId ?? ''}
              onChange={(event) => (event.target.value ? setSessionId(event.target.value) : startNew())}
            >
              <option value="">Yeni konuşma</option>
              {sessions.data?.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </div>
          <div className="assistant__tools">
            <IconButton label="Yeni konuşma" icon={<Plus size={18} />} onClick={startNew} />
            {sessionId && <IconButton label="Bu konuşmayı sil" icon={<Trash2 size={18} />} onClick={deleteSession} disabled={remove.isPending} />}
            <IconButton label="Asistanı kapat" icon={<X size={20} />} onClick={onClose} />
          </div>
        </header>

        <ol className="assistant__messages" ref={listRef} aria-live="polite">
          {shown.map((message, index) => <Message key={`${index}-${message.role}`} message={message} onOpenBook={setOpenBook} />)}
          {send.isPending && <li className="chat-message chat-message--assistant chat-message--typing" role="status">Mihenk düşünüyor…</li>}
        </ol>

        {suggestions.length > 0 && !send.isPending && (
          <div className="assistant__suggestions" aria-label="Önerilen sorular">
            {suggestions.slice(0, 4).map((text) => (
              <button key={text} type="button" onClick={() => ask(text === 'Tekrar dene' ? [...messages].reverse().find((item) => item.role === 'user')?.content ?? '' : text)}>{text}</button>
            ))}
          </div>
        )}

        <form className="assistant__form" onSubmit={submit}>
          <label className="visually-hidden" htmlFor="assistant-input">Asistana yaz</label>
          <textarea
            id="assistant-input"
            ref={inputRef}
            rows={2}
            maxLength={1000}
            placeholder="Bir soru sor ya da kitap iste…"
            disabled={send.isPending}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(event.currentTarget.value) }
            }}
          />
          <IconButton type="submit" label="Gönder" variant="secondary" icon={<Send size={18} />} disabled={send.isPending} />
        </form>
      </aside>

      <Dialog
        open={Boolean(pendingAction)}
        title="Asistan bir işlem öneriyor"
        size="sm"
        onClose={() => setPendingAction(null)}
        footer={<>
          <Button variant="ghost" onClick={() => setPendingAction(null)}>Vazgeç</Button>
          <Button loading={execute.isPending} onClick={confirmAction}>Onayla</Button>
        </>}
      >
        {pendingAction && (
          <dl className="action-preview">
            <div><dt>Kitap</dt><dd>{pendingAction.book_title}</dd></div>
            <div><dt>İşlem</dt><dd>{pendingAction.confirmation}</dd></div>
          </dl>
        )}
      </Dialog>
      <BookDetailDialog bookId={openBook} onClose={() => setOpenBook(null)} />
    </>
  )
}
