import { useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { api, API_URL } from '../../src/api/client'
import { useBootstrap } from '../../src/api/library'
import {
  Badge, ReadingDashboard, useGamification, useReadingDashboard, useUpdateReadingGoal,
} from '../../src/api/profile'
import { useSession } from '../../src/session/SessionProvider'
import { Bar, Button, Card, Field, Heading, Loading, Notice, Pill, Tile } from '../../src/ui/components'
import { makeStyles, useTheme, useThemePreference } from '../../src/ui/ThemeProvider'
import { BORDER, ThemePreference, fonts, space } from '../../src/ui/theme'

const BADGE_ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  first_shelf: 'book-open', first_review: 'edit-3', reader_5: 'book', reader_25: 'award',
  genre_explorer: 'compass', active_7: 'calendar', streak_7: 'zap', critic_10: 'message-square',
  ratings_10: 'star', goal_getter: 'target',
}

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'auto', label: 'Otomatik' }, { value: 'light', label: 'Açık' }, { value: 'dark', label: 'Koyu' },
]

function Goal({ goal }: { goal: ReadingDashboard['goal'] }) {
  const styles = useStyles()
  const update = useUpdateReadingGoal()
  const [target, setTarget] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    const value = Number(target)
    if (!Number.isInteger(value) || value < 1 || value > 1000) return setError('Hedef 1 ile 1000 arasında olmalı.')
    setError(null)
    update.mutate(value, {
      onSuccess: () => setTarget(null),
      onError: (caught) => setError(caught.message),
    })
  }

  return (
    <Tile tone="butter" eyebrow={`${new Date().getFullYear()} hedefi`}>
      <Text style={styles.big}>{goal.completed_books}<Text style={styles.unit}> / {goal.target_books} kitap</Text></Text>
      <Bar percent={goal.progress_percent} label="Yıllık hedef ilerlemesi" />
      {error ? <Notice message={error} /> : null}
      {target === null ? (
        <Button label="Hedefi değiştir" variant="secondary" onPress={() => setTarget(String(goal.target_books))} />
      ) : (
        <>
          <Field label="Bu yıl kaç kitap?" value={target} onChangeText={setTarget} keyboardType="number-pad" />
          <View style={styles.confirmRow}>
            <View style={styles.confirmItem}>
              <Button label="Vazgeç" variant="secondary" onPress={() => { setTarget(null); setError(null) }} />
            </View>
            <View style={styles.confirmItem}><Button label="Kaydet" onPress={save} loading={update.isPending} /></View>
          </View>
        </>
      )}
    </Tile>
  )
}

function Badges({ badges }: { badges: Badge[] }) {
  const styles = useStyles()
  const theme = useTheme()
  const earned = badges.filter((badge) => badge.earned).length
  return (
    <Card>
      <Text style={styles.cardTitle}>Rozetler · {earned}/{badges.length}</Text>
      <View style={styles.badges}>
        {badges.map((badge) => (
          <View key={badge.code} style={[styles.badge, !badge.earned && styles.badgeLocked]} accessible
            accessibilityLabel={`${badge.name}, ${badge.earned ? 'kazanıldı' : `${badge.progress}/${badge.goal}`}. ${badge.description}`}>
            <View style={[styles.badgeIcon, badge.earned && styles.badgeEarned]}>
              <Feather name={BADGE_ICONS[badge.code] ?? 'award'} size={20} color={theme.ink} />
            </View>
            <Text style={styles.badgeName} numberOfLines={2}>{badge.name}</Text>
            {badge.earned ? null : <Text style={styles.badgeProgress}>{badge.progress}/{badge.goal}</Text>}
          </View>
        ))}
      </View>
    </Card>
  )
}

/**
 * Profil ve hesap. Play Store, uygulama içinden hesap silme yolu sunulmasını
 * şart koşuyor; silme iki aşamalı onayla yapılır ve sunucudaki
 * `DELETE /me/account` ucunu çağırır.
 */
export default function ProfilScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const bootstrap = useBootstrap()
  const { signOut } = useSession()
  const router = useRouter()
  const dashboard = useReadingDashboard()
  const gamification = useGamification()
  const { preference, setPreference } = useThemePreference()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const deleteAccount = async () => {
    setError(null)
    setBusy(true)
    try {
      await api<void>('/me/account', { method: 'DELETE' })
      await signOut()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Hesap silinemedi.')
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  if (bootstrap.isPending) return <Loading />

  const level = gamification.data?.level
  const failure = bootstrap.error ?? dashboard.error ?? gamification.error

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.page,
        { paddingTop: space[3], paddingBottom: space[6] },
      ]}
    >
      <Heading title={bootstrap.data?.user.display_name ?? 'Profil'} />
      {level ? (
        <View style={styles.level}>
          <Text style={styles.levelText}>Seviye {level.number} · {level.name} · {gamification.data?.xp} XP</Text>
          <Bar percent={level.progress_percent} label="Sonraki seviyeye ilerleme" />
        </View>
      ) : null}
      {failure ? <Notice message={failure.message} /> : null}

      {dashboard.data ? (
        <>
          <Goal goal={dashboard.data.goal} />
          <View style={styles.stats}>
            <Tile tone="lilac" eyebrow="Sayfa" style={styles.stat}>
              <Text style={styles.statValue}>{dashboard.data.total_pages_read}</Text>
            </Tile>
            <Tile tone="mint" eyebrow="Aktif gün" style={styles.stat}>
              <Text style={styles.statValue}>{dashboard.data.active_days}</Text>
            </Tile>
            <Tile tone="peach" eyebrow="Seri" style={styles.stat}>
              <Text style={styles.statValue}>{dashboard.data.current_streak}</Text>
            </Tile>
          </View>
        </>
      ) : null}

      <Button
        label="Alıntılarım"
        variant="secondary"
        icon={<Feather name="bookmark" size={17} color={theme.ink} />}
        onPress={() => router.push('/alintilar')}
      />

      {gamification.data ? <Badges badges={gamification.data.badges} /> : null}

      <Card>
        <Text style={styles.cardTitle}>Görünüm</Text>
        <View style={styles.themes}>
          {THEMES.map(({ value, label }) => (
            <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: preference === value }}
              onPress={() => setPreference(value)}>
              <Pill label={label} tone={preference === value ? 'active' : 'plain'} />
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Gizlilik</Text>
        <Text style={styles.cardText}>Verilerinin nasıl kullanıldığını gizlilik metninde bulabilirsin.</Text>
        <Button
          label="Gizlilik metnini aç"
          variant="secondary"
          icon={<Feather name="external-link" size={17} color={theme.ink} />}
          onPress={() => void Linking.openURL(`${API_URL}/privacy`)}
        />
      </Card>

      <Button
        label="Çıkış yap"
        variant="quiet"
        icon={<Feather name="log-out" size={17} color={theme.ink} />}
        onPress={() => void signOut()}
      />

      <Card tone="danger">
        <Text style={styles.cardTitle}>Hesabı sil</Text>
        <Text style={styles.cardText}>
          Hesabın, kitaplığın, notların ve alıntıların kalıcı olarak silinir. Bu işlem geri alınamaz.
        </Text>
        {error ? <Notice message={error} /> : null}
        {confirming ? (
          <View style={styles.confirmRow}>
            <View style={styles.confirmItem}>
              <Button label="Vazgeç" variant="secondary" onPress={() => setConfirming(false)} />
            </View>
            <View style={styles.confirmItem}>
              <Button label="Kalıcı olarak sil" variant="danger" loading={busy} onPress={() => void deleteAccount()} />
            </View>
          </View>
        ) : (
          <Button label="Hesabımı sil" variant="danger" onPress={() => setConfirming(true)} />
        )}
      </Card>
    </ScrollView>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { paddingHorizontal: space[4], gap: space[3] },
  stats: { flexDirection: 'row', gap: space[2] },
  stat: { flex: 1, paddingHorizontal: space[3] },
  statValue: { fontFamily: fonts.displayExtra, fontSize: 24, color: theme.ink },
  level: { gap: space[2] },
  levelText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: theme.ink2 },
  big: { fontFamily: fonts.displayExtra, fontSize: 32, color: theme.ink },
  unit: { fontFamily: fonts.bodyMedium, fontSize: 16, color: theme.ink2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space[3], marginTop: space[1] },
  badge: { width: '25%', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  badgeLocked: { opacity: 0.6 },
  badgeIcon: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.surface2, borderWidth: BORDER, borderColor: theme.lineSoft,
  },
  badgeEarned: { backgroundColor: theme.tileButter, borderColor: theme.gold },
  badgeName: { fontFamily: fonts.bodyMedium, fontSize: 12, color: theme.ink, textAlign: 'center' },
  badgeProgress: { fontFamily: fonts.body, fontSize: 12, color: theme.ink2 },
  themes: { flexDirection: 'row', gap: space[2] },
  cardTitle: { fontFamily: fonts.display, fontSize: 17, color: theme.ink },
  cardText: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2, lineHeight: 20 },
  confirmRow: { flexDirection: 'row', gap: space[2] },
  confirmItem: { flex: 1 },
}))
