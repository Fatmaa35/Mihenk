import { useCallback, useEffect, useState } from 'react'
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio'
import * as SecureStore from 'expo-secure-store'
import { findScene } from './scenes'

const SCENE_KEY = 'mihenk_focus_scene'
const SOUND_KEY = 'mihenk_focus_sound'

/** Seçilen ortamı hatırlar; sesi yalnızca `playing` iken ve ses açıkken çalar. */
export function useScene(playing: boolean) {
  const [sceneId, setSceneId] = useState<string | null>(null)
  const [soundOn, setSoundOn] = useState(true)
  const [ready, setReady] = useState(false)
  const scene = findScene(sceneId)
  const player = useAudioPlayer(scene.sound)

  useEffect(() => {
    Promise.all([SecureStore.getItemAsync(SCENE_KEY), SecureStore.getItemAsync(SOUND_KEY)])
      .then(([id, sound]) => { setSceneId(id); setSoundOn(sound !== 'off') })
      .catch(() => {}) // Okunamazsa sade görünümle başlanır.
      .finally(() => setReady(true))
    // Kişinin kendi müziği ortam sesi yüzünden kesilmesin.
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false })
      .catch(() => {})
  }, [])

  const audible = playing && soundOn && scene.sound !== null
  useEffect(() => {
    player.loop = true
    player.volume = 0.6
    if (audible) player.play()
    else player.pause()
  }, [player, audible])

  const selectScene = useCallback((id: string) => {
    setSceneId(id)
    SecureStore.setItemAsync(SCENE_KEY, id).catch(() => {})
  }, [])

  const toggleSound = useCallback(() => {
    setSoundOn((current) => {
      SecureStore.setItemAsync(SOUND_KEY, current ? 'off' : 'on').catch(() => {})
      return !current
    })
  }, [])

  return { scene, ready, selectScene, soundOn, toggleSound }
}
