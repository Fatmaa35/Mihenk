import { Image, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { makeStyles } from '../../ui/ThemeProvider'
import { fonts, space } from '../../ui/theme'
import type { Scene } from './scenes'

/**
 * Sayacın tam ekran hâli: ortam bütün ekranı kaplar, geriye yalnızca süre ve
 * duraklatma kalır. Sayacı kendisi tutmaz; Odak ekranındakini gösterir, bu
 * yüzden açıp kapatmak süreyi etkilemez. Android geri tuşu da küçültür.
 */
export function FullScreenTimer({ visible, scene, clock, phase, onBreak, title, running, started, soundOn, onToggle, onToggleSound, onClose }: {
  visible: boolean
  scene: Scene
  clock: string
  phase: string
  onBreak: boolean
  title: string | undefined
  running: boolean
  started: boolean
  soundOn: boolean
  onToggle: () => void
  onToggleSound: () => void
  onClose: () => void
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  // Bir saati aşan kronometrede üç haneli dakika da sığsın.
  const clockSize = Math.min(width / (clock.length * 0.68), height * 0.3, 180)
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}>
      <StatusBar hidden />
      <View style={[styles.screen, onBreak && styles.screenBreak]}>
        {scene.image ? (
          <>
            <Image source={scene.image} style={styles.fill} resizeMode="cover" accessible={false} />
            <View style={[styles.fill, styles.shade]} />
          </>
        ) : null}
        <View style={[styles.top, { paddingTop: insets.top + space[2] }]}>
          {scene.sound ? (
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: soundOn }} accessibilityLabel="Ortam sesi"
              onPress={onToggleSound} style={styles.icon}>
              <Feather name={soundOn ? 'volume-2' : 'volume-x'} size={22} color="#FFFFFF" />
            </Pressable>
          ) : <View style={styles.icon} />}
          <Pressable accessibilityRole="button" accessibilityLabel="Tam ekrandan çık" onPress={onClose} style={styles.icon}>
            <Feather name="minimize-2" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={styles.center}>
          <Text style={styles.phase}>{phase}</Text>
          <Text style={[styles.clock, { fontSize: clockSize }]} allowFontScaling={false} numberOfLines={1}>{clock}</Text>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space[5] }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={running ? 'Duraklat' : started ? 'Devam et' : 'Başlat'} onPress={onToggle}
            style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
            <Feather name={running ? 'pause' : 'play'} size={28} color="#15151A" />
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const useStyles = makeStyles((theme) => ({
  screen: { flex: 1, backgroundColor: theme.clock },
  screenBreak: { backgroundColor: theme.accentStrong },
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  shade: { backgroundColor: '#0B0B1099' },
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space[3] },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[4] },
  phase: { fontFamily: fonts.bodyBold, fontSize: 15, color: '#FFFFFFD0', letterSpacing: 1.2, textTransform: 'uppercase' },
  clock: { fontFamily: fonts.displayExtra, color: '#FFFFFF', letterSpacing: -2 },
  title: { fontFamily: fonts.bodyMedium, fontSize: 17, color: '#FFFFFFE0', textAlign: 'center' },
  bottom: { alignItems: 'center' },
  toggle: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  pressed: { opacity: 0.82 },
}))
