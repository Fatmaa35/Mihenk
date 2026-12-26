import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import { invalidateReading, keys } from './library'
import type { LibraryBook } from './types'

export type SuggestedBook = {
  id: string
  title: string
  author: string
  genre?: string
  cover_url?: string | null
  isbn?: string | null
}

export type WeeklySummary = {
  minutes_read: number
  pages_read: number
  sessions: number
  recommendations: SuggestedBook[]
}

export type ReadingDashboard = {
  goal: { target_books: number; completed_books: number; progress_percent: number }
  total_pages_read: number
  active_days: number
  current_streak: number
  longest_streak: number
}

export type Badge = {
  code: string
  name: string
  description: string
  progress: number
  goal: number
  earned: boolean
}

export type Gamification = {
  xp: number
  level: { name: string; number: number; next_xp: number | null; progress_percent: number }
  badges: Badge[]
}

export type Quote = {
  id: string
  book_title: string | null
  quote_text: string
  page_number: number | null
  created_at: string
}

export function useWeeklySummary() {
  return useQuery({
    queryKey: keys.weekly, queryFn: () => api<WeeklySummary>('/me/weekly-summary'), staleTime: 60_000,
  })
}

export function useReadingDashboard() {
  const year = new Date().getFullYear()
  return useQuery({
    queryKey: [...keys.dashboard, year],
    queryFn: () => api<ReadingDashboard>(`/me/reading-dashboard?year=${year}`),
    staleTime: 60_000,
  })
}

export function useGamification() {
  return useQuery({
    queryKey: keys.gamification, queryFn: () => api<Gamification>('/me/gamification'), staleTime: 60_000,
  })
}

export function useUpdateReadingGoal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (targetBooks: number) => api<unknown>('/me/reading-goal', {
      method: 'PUT',
      body: JSON.stringify({ goal_year: new Date().getFullYear(), target_books: targetBooks }),
    }),
    onSuccess: () => invalidateReading(client),
  })
}

export function useQuotes() {
  return useQuery({ queryKey: keys.quotes, queryFn: () => api<Quote[]>('/me/quotes') })
}

/** Sunucu `book_id` ile `custom_book_id` alanlarından yalnızca birini kabul eder. */
export function useSaveQuote() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ book, text, page }: { book: LibraryBook; text: string; page: number | null }) =>
      api<Quote>('/me/quotes', {
        method: 'POST',
        body: JSON.stringify({
          ...(book.is_custom ? { custom_book_id: book.id } : { book_id: book.id }),
          quote_text: text.trim(), page_number: page, tags: [], source_type: 'manual',
        }),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.quotes }),
  })
}
