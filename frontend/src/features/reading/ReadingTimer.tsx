import React, { useEffect, useRef, useState } from 'react'
import { api } from '../../shared/api/api'
import { AMBIENT_THEMES, type ThemeId, ortamiBaslat } from './ambience'

interface ReadingTimerProps {
  activeBook: {
    id: string
    title: string
    author: string
    current_page: number
    total_pages?: number
    is_custom?: boolean
  } | null
  onSessionSaved: () => void
}

export function ReadingTimer({ activeBook, onSessionSaved }: ReadingTimerProps) {
  const timerRef = useRef<HTMLDivElement | null>(null)
  const [mode, setMode] = useState<'pomodoro' | 'stopwatch'>('pomodoro')
  const [secondsLeft, setSecondsLeft] = useState(25 * 60) // 25 min default
  const [stopwatchSeconds, setStopwatchSeconds] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [isBreak, setIsBreak] = useState(false)
  const [showFinishModal, setShowFinishModal] = useState(false)
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = window.localStorage.getItem('mihenk-focus-theme') as ThemeId | null
    return AMBIENT_THEMES.some((theme) => theme.id === saved) ? saved! : 'cozy'
  })
  const [ambientSound, setAmbientSound] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const audioCleanupRef = useRef<(() => void) | null>(null)
  const theme = AMBIENT_THEMES.find((item) => item.id === themeId) || AMBIENT_THEMES[0]

  // Form states for finishing session
  const [startPage, setStartPage] = useState<number>(activeBook?.current_page || 0)
  const [endPage, setEndPage] = useState<number>((activeBook?.current_page || 0) + 15)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (activeBook) {
      setStartPage(activeBook.current_page)
      setEndPage(activeBook.current_page + 10)
    }
  }, [activeBook])

  useEffect(() => {
    window.localStorage.setItem('mihenk-focus-theme', themeId)
  }, [themeId])

  useEffect(() => {
    const syncFullscreenState = () => setIsFullscreen(document.fullscreenElement === timerRef.current)
    document.addEventListener('fullscreenchange', syncFullscreenState)
    return () => document.removeEventListener('fullscreenchange', syncFullscreenState)
  }, [])

  useEffect(() => {
    audioCleanupRef.current?.()
    audioCleanupRef.current = null
    if (!ambientSound || theme.sound === 'silent') return
    const ortam = ortamiBaslat(theme.sound)
    if (!ortam) return
    audioCleanupRef.current = ortam.stop
    return ortam.stop
  }, [ambientSound, theme.sound])

  useEffect(() => {
    let interval: any = null
    if (isRunning) {
      interval = setInterval(() => {
        if (mode === 'pomodoro') {
          setSecondsLeft((prev) => {
            if (prev <= 1) {
              // Toggle pomodoro / break
              if (!isBreak) {
                setIsBreak(true)
                return 5 * 60 // 5 min break
              } else {
                setIsBreak(false)
                return 25 * 60
              }
            }
            return prev - 1
          })
        } else {
          setStopwatchSeconds((prev) => prev + 1)
        }
      }, 1000)
    }
    return () => clearInterval(interval)
  }, [isRunning, mode, isBreak])

  const formatTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60)
    const secs = totalSeconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const handleStartPause = () => {
    setIsRunning(!isRunning)
  }

  const handleReset = () => {
    setIsRunning(false)
    setIsBreak(false)
    setSecondsLeft(25 * 60)
    setStopwatchSeconds(0)
  }

  const handleCompleteSession = () => {
    setIsRunning(false)
    setShowFinishModal(true)
  }

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await timerRef.current?.requestFullscreen()
      }
    } catch {
      setError('Tam ekran modu bu tarayıcıda açılamadı.')
    }
  }

  const isOceanTheme = theme.sound === 'ocean'

  const submitSession = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeBook) return
    setError('')
    setSaving(true)

    const elapsedMinutes = mode === 'pomodoro'
      ? Math.max(1, Math.round(((isBreak ? 5 * 60 : 25 * 60) - secondsLeft) / 60))
      : Math.max(1, Math.round(stopwatchSeconds / 60))

    try {
      await api('/me/reading-sessions', {
        method: 'POST',
        body: JSON.stringify({
          book_id: activeBook.is_custom ? undefined : activeBook.id,
          custom_book_id: activeBook.is_custom ? activeBook.id : undefined,
          start_page: Number(startPage),
          end_page: Number(endPage),
          duration_minutes: elapsedMinutes
        })
      })
      setShowFinishModal(false)
      handleReset()
      onSessionSaved()
    } catch (err: any) {
      setError(err.message || 'Seans kaydedilemedi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div ref={timerRef} className={`bento-tile bento-timer focus-theme focus-theme-${theme.id}`}>
      <div
        key={theme.id}
        className="focus-theme-backdrop"
        style={theme.image ? { backgroundImage: `url(${theme.image})` } : undefined}
        aria-hidden="true"
      />
      <div className="focus-theme-content">
      <div className="bento-header focus-theme-header">
        <span className="bento-badge">⏱️ {mode === 'pomodoro' ? (isBreak ? 'Mola vakti' : 'Odaklanma seansı') : 'Serbest kronometre'}</span>
        <div className="focus-theme-controls">
          <label className="focus-theme-select">
            <span>Ortam</span>
            <select value={themeId} onChange={(event) => setThemeId(event.target.value as ThemeId)}>
              {AMBIENT_THEMES.map((item) => (
                <option key={item.id} value={item.id}>{item.icon} {item.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`ambient-sound-toggle ${ambientSound ? 'active' : ''}`}
            onClick={() => setAmbientSound((current) => !current)}
            disabled={theme.sound === 'silent'}
            aria-pressed={ambientSound}
            title={theme.sound === 'silent' ? 'Bu tema sessizdir' : 'Ortam sesini aç veya kapat'}
          >
            {theme.sound === 'silent'
              ? '🔇 Sessiz'
              : isOceanTheme
                ? ambientSound ? '🔊 Deniz sesi açık' : '🌊 Deniz sesi'
                : ambientSound ? '🔊 Ses açık' : '🔈 Ortam sesi'}
          </button>
          <button
            type="button"
            className="focus-fullscreen-toggle"
            onClick={toggleFullscreen}
            aria-pressed={isFullscreen}
            title={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran yap'}
          >
            {isFullscreen ? '↙ Tam ekrandan çık' : '⛶ Tam ekran'}
          </button>
        </div>
      </div>

      <div className="timer-mode-selector">
          <button
            type="button"
            className={mode === 'pomodoro' ? 'active' : ''}
            onClick={() => { setMode('pomodoro'); handleReset() }}
          >
            Pomodoro (25/5)
          </button>
          <button
            type="button"
            className={mode === 'stopwatch' ? 'active' : ''}
            onClick={() => { setMode('stopwatch'); handleReset() }}
          >
            Kronometre
          </button>
      </div>

      <div className="timer-display">
        <div className={`timer-clock ${isBreak ? 'break' : ''} ${isRunning ? 'running' : ''}`}>
          {mode === 'pomodoro' ? formatTime(secondsLeft) : formatTime(stopwatchSeconds)}
        </div>
        <p className="timer-book-title">
          📖 {activeBook ? activeBook.title : 'Kitap seçilmedi (Seans açık)'}
        </p>
      </div>

      <div className="timer-controls">
        <button
          type="button"
          className={`btn-timer-primary ${isRunning ? 'pause' : 'start'}`}
          onClick={handleStartPause}
        >
          {isRunning ? '⏸️ Duraklat' : '▶️ Başlat'}
        </button>
        <button type="button" className="btn-timer-secondary" onClick={handleReset}>
          🔄 Sıfırla
        </button>
        <button
          type="button"
          className="btn-timer-finish"
          onClick={handleCompleteSession}
          disabled={!activeBook}
        >
          ⏹️ Okumayı Bitir
        </button>
      </div>
      </div>

      {showFinishModal && (
        <div className="product-modal" role="presentation">
          <form className="product-dialog bento-modal" onSubmit={submitSession}>
            <p className="product-eyebrow">Seans tamamlama</p>
            <h2>📖 {activeBook?.title}</h2>
            <p className="modal-sub">Bugünkü seansında kaçıncı sayfaya ulaştın?</p>

            <div className="product-grid">
              <label>
                Başlangıç Sayfası
                <input
                  type="number"
                  min="0"
                  value={startPage}
                  onChange={(e) => setStartPage(Number(e.target.value))}
                  required
                />
              </label>
              <label>
                Bitiş Sayfası
                <input
                  type="number"
                  min={startPage}
                  value={endPage}
                  onChange={(e) => setEndPage(Number(e.target.value))}
                  required
                />
              </label>
            </div>

            {error && <p className="product-error">{error}</p>}

            <div className="product-actions">
              <button type="button" onClick={() => setShowFinishModal(false)}>
                İptal
              </button>
              <button type="submit" className="primary" disabled={saving}>
                {saving ? 'Kaydediliyor…' : 'Seansı Kaydet'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
