import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as SecureStore from 'expo-secure-store'
import { FocusLog, emptyLog, parseLog } from './log'

/** Her hesabın günlüğü ayrıdır; aynı telefonda hesap değişince karışmaz. */
const storeKey = (userId: string) => `mihenk_focus_log_${userId.replace(/[^\w.-]/g, '_')}`

const read = async (userId: string) => parseLog(await SecureStore.getItemAsync(storeKey(userId)))

export const clearFocusLog = (userId: string) => SecureStore.deleteItemAsync(storeKey(userId))

export function useFocusLog(userId: string | undefined) {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['focus-log', userId], queryFn: () => read(userId!), enabled: Boolean(userId), staleTime: Infinity,
  })

  const update = useCallback(async (change: (log: FocusLog) => FocusLog) => {
    if (!userId) return
    const key = ['focus-log', userId]
    const next = change(client.getQueryData<FocusLog>(key) ?? await read(userId))
    client.setQueryData(key, next)
    await SecureStore.setItemAsync(storeKey(userId), JSON.stringify(next))
  }, [client, userId])

  return { log: query.data ?? emptyLog, update }
}
