import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { Bar, Button } from '../../ui/components'
import { makeStyles, useTheme } from '../../ui/ThemeProvider'
import { BORDER, fonts, radius, space } from '../../ui/theme'
import { FocusLog, GOAL_STEP, changeGoal, formatMinutes, todayMinutes } from './log'

/** Bugünkü toplam ve isteğe bağlı günlük hedef; yarım saatlik adımlarla ayarlanır. */
export function DailyGoal({ log, onChange }: {
  log: FocusLog
  onChange: (change: (log: FocusLog) => FocusLog) => void
}) {
  const styles = useStyles()
  const theme = useTheme()
  const [editing, setEditing] = useState(false)
  const today = todayMinutes(log, new Date())
  const { goal } = log
  const shift = (step: number) => onChange((current) => changeGoal(current, (current.goal ?? 0) + step))

  return (
    <View style={styles.box}>
      <View style={styles.line}>
        <Text style={styles.text}>
          Bugün <Text style={styles.strong}>{formatMinutes(today)}</Text>
          {goal ? ` / ${formatMinutes(goal)}${today >= goal ? ' · hedef tamam' : ''}` : ''}
        </Text>
        {editing ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel={goal ? 'Günlük hedefi değiştir' : 'Günlük hedef koy'}
            style={styles.link} onPress={() => { if (!goal) shift(GOAL_STEP * 2); setEditing(true) }}>
            <Text style={styles.linkLabel}>{goal ? 'Değiştir' : 'Hedef koy'}</Text>
          </Pressable>
        )}
      </View>
      {goal ? <Bar percent={(today / goal) * 100} label="Günlük hedef ilerlemesi" /> : null}
      {editing && goal ? (
        <>
          <View style={styles.stepper}>
            <Pressable accessibilityRole="button" accessibilityLabel="Hedefi yarım saat azalt" style={styles.step}
              onPress={() => shift(-GOAL_STEP)}>
              <Feather name="minus" size={20} color={theme.ink} />
            </Pressable>
            <Text style={styles.goal} accessibilityLiveRegion="polite">{formatMinutes(goal)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Hedefi yarım saat artır" style={styles.step}
              onPress={() => shift(GOAL_STEP)}>
              <Feather name="plus" size={20} color={theme.ink} />
            </Pressable>
          </View>
          <View style={styles.row}>
            <View style={styles.item}>
              <Button label="Kaldır" variant="quiet"
                onPress={() => { onChange((current) => changeGoal(current, null)); setEditing(false) }} />
            </View>
            <View style={styles.item}><Button label="Tamam" variant="secondary" onPress={() => setEditing(false)} /></View>
          </View>
        </>
      ) : null}
    </View>
  )
}

const useStyles = makeStyles((theme) => ({
  box: { gap: space[1] },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  text: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, color: theme.ink2 },
  strong: { fontFamily: fonts.bodyBold, color: theme.ink },
  link: { minHeight: 44, justifyContent: 'center', paddingLeft: space[3] },
  linkLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: theme.accentSoftInk },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[4], paddingVertical: space[2] },
  step: {
    width: 48, height: 48, borderRadius: radius.s, borderWidth: BORDER, borderColor: theme.lineStrong,
    backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center',
  },
  goal: { minWidth: 120, textAlign: 'center', fontFamily: fonts.displayExtra, fontSize: 24, color: theme.ink },
  row: { flexDirection: 'row', gap: space[2] },
  item: { flex: 1 },
}))
