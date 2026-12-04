import { describe, expect, it } from 'vitest'
import type { Badge } from '../../shared/api/types'
import { uncelebrated } from './celebration'

const badge = (code: string, earnedAt: string | null, celebrated = false): Badge => ({
  code, name: code, description: '', icon: '', xp_reward: 10, progress: 1, goal: 1, progress_percent: 100,
  earned: Boolean(earnedAt), earned_at: earnedAt, celebrated, showcased: false,
})

describe('rozet kutlaması', () => {
  it('yalnızca kutlanmamış ve kazanılmış rozetleri kazanılma sırasıyla döndürür', () => {
    const badges = [
      badge('streak_7', '2026-10-27T10:00:00Z'),
      badge('first_review', '2026-10-20T10:00:00Z'),
      badge('first_shelf', '2026-01-01T10:00:00Z', true),
      badge('reader_25', null),
    ]
    expect(uncelebrated(badges).map((item) => item.code)).toEqual(['first_review', 'streak_7'])
  })

  it('hepsi kutlanmışsa kuyruk boştur', () => {
    expect(uncelebrated([badge('first_shelf', '2026-01-01T10:00:00Z', true)])).toEqual([])
  })
})
