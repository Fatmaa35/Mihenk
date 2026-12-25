import { useEffect, useState } from 'react'
import { Feather } from '@expo/vector-icons'
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Pressable, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native'
import { coverSource } from '../api/cover'
import { makeStyles, useTheme } from './ThemeProvider'
import { BORDER, COVER_COLORS, SHADOW_OFFSET, fonts, radius, space } from './theme'

/**
 * Mihenk'in görsel dili: beyaz yüzey, iki piksel siyah çerçeve. Sağ alta düşen
 * sert gölge yalnızca ekrandaki ana eylemde kullanılır ki göz nereye basacağını
 * bilsin. Android'in gölgesi yumuşak olduğu için arkaya ikinci bir katman konur.
 */
function Hard({ children }: { children: React.ReactNode }) {
  const styles = useStyles()
  return (
    <View>
      <View style={styles.hardShadow} />
      <View style={styles.hardFace}>{children}</View>
    </View>
  )
}

export function Card({ children, style, tone = 'surface' }: {
  children: React.ReactNode
  style?: ViewStyle
  tone?: 'surface' | 'danger'
}) {
  const styles = useStyles()
  return (
    <View style={[styles.card, tone === 'danger' && styles.cardDanger, style]}>{children}</View>
  )
}

/** Web'deki renkli özet kutusu; vurgu gerektirmeyen bilgiler için gölgesizdir. */
export function Tile({ children, tone, eyebrow, style }: {
  children: React.ReactNode
  tone: 'mint' | 'lilac' | 'butter' | 'peach'
  eyebrow?: string
  style?: ViewStyle
}) {
  const styles = useStyles()
  const theme = useTheme()
  const color = { mint: theme.tileMint, lilac: theme.tileLilac, butter: theme.tileButter, peach: theme.tilePeach }[tone]
  return (
    <View style={[styles.tile, { backgroundColor: color }, style]}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      {children}
    </View>
  )
}

export function Bar({ percent, label }: { percent: number; label: string }) {
  const styles = useStyles()
  const value = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: value }}>
      <View style={[styles.progressFill, { width: `${value}%` }]} />
    </View>
  )
}

/**
 * Yazı alanı olan ekranların dış kabı. Uygulama ekranın kenarlarına kadar çizildiği
 * için Android klavye açılınca pencereyi küçültmez; yeri burada açılır.
 */
export function KeyboardSafe({ children }: { children: React.ReactNode }) {
  const styles = useStyles()
  return <KeyboardAvoidingView style={styles.keyboardSafe} behavior="padding">{children}</KeyboardAvoidingView>
}

/** Sekmelerin üstünde açılan sayfalar için geri bağlantısı. */
export function BackLink({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles()
  const theme = useTheme()
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.back}>
      <Feather name="chevron-left" size={20} color={theme.accentSoftInk} />
      <Text style={styles.backLabel}>{label}</Text>
    </Pressable>
  )
}

export function Button({ label, onPress, loading, variant = 'primary', disabled, icon }: {
  label: string
  onPress: () => void
  loading?: boolean
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger'
  disabled?: boolean
  icon?: React.ReactNode
}) {
  const styles = useStyles()
  const theme = useTheme()
  const inactive = disabled || loading
  const body = (
    <View style={[
      styles.button,
      variant === 'primary' && styles.buttonPrimary,
      variant === 'secondary' && styles.buttonSecondary,
      variant === 'quiet' && styles.buttonQuiet,
      variant === 'danger' && styles.buttonDanger,
      inactive && styles.inactive,
    ]}>
      {loading
        ? <ActivityIndicator color={variant === 'primary' ? theme.accentInk : theme.ink} />
        : (
          <>
            {icon}
            <Text style={[styles.buttonLabel, variant === 'primary' && styles.buttonLabelLight]}>{label}</Text>
          </>
        )}
    </View>
  )
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => (pressed && !inactive ? styles.pressed : undefined)}
    >
      {variant === 'primary' ? <Hard>{body}</Hard> : body}
    </Pressable>
  )
}

export function Pill({ label, tone = 'soft', count }: {
  label: string
  tone?: 'soft' | 'active' | 'plain'
  count?: number
}) {
  const styles = useStyles()
  return (
    <View style={[styles.pill, tone === 'soft' ? styles.pillSoft : styles.pillChoice, tone === 'active' && styles.pillActive]}>
      <Text style={[styles.pillLabel, tone === 'active' && styles.pillLabelActive]}>{label}</Text>
      {count !== undefined && (
        <View style={styles.pillCount}>
          <Text style={styles.pillCountLabel}>{count}</Text>
        </View>
      )}
    </View>
  )
}

/**
 * Kitap kapağı. Sunucudan kapak adresi geldiyse görsel gösterilir; gelmediyse
 * ISBN üzerinden Open Library denenir; o da yoksa başlığı taşıyan renkli karo
 * çizilir. Karo rengi başlıktan üretilir, aynı kitap hep aynı renkte görünür.
 */
export function Cover({ title, url, isbn, size = 'm' }: {
  title: string
  url?: string | null
  isbn?: string | null
  size?: 's' | 'm' | 'l'
}) {
  const styles = useStyles()
  const [broken, setBroken] = useState(false)
  const index = [...title].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % COVER_COLORS.length
  const box = size === 'l' ? styles.coverLarge : size === 's' ? styles.coverSmall : styles.coverMedium
  const label = size === 'l' ? styles.coverLabelLarge : size === 's' ? styles.coverLabelSmall : null
  const source = coverSource(url, isbn)

  return (
    <View style={[styles.cover, box, { backgroundColor: COVER_COLORS[index] }]}
      accessible accessibilityLabel={`${title} kapağı`}>
      <Text style={[styles.coverLabel, label]} numberOfLines={size === 'l' ? 5 : 3} adjustsFontSizeToFit
        allowFontScaling={false}>
        {title}
      </Text>
      {source && !broken ? (
        // Görsel gelene kadar altındaki başlık görünür; boş kutu kalmaz.
        <Image source={{ uri: source }} style={styles.coverImage} resizeMode="cover"
          accessibilityIgnoresInvertColors onError={() => setBroken(true)} />
      ) : null}
    </View>
  )
}

export function Progress({ page, total }: { page: number; total: number }) {
  const styles = useStyles()
  const percent = total > 0 ? Math.min(100, Math.round((page / total) * 100)) : 0
  return (
    <View style={styles.progressRow}>
      <View style={styles.progressTrack} accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: total, now: page }}>
        <View style={[styles.progressFill, { width: `${percent}%` }]} />
      </View>
      <Text style={styles.progressLabel}>{page}/{total}</Text>
    </View>
  )
}

export function Field({ label, hint, ...props }: { label: string; hint?: string } & TextInputProps) {
  const styles = useStyles()
  const theme = useTheme()
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        placeholderTextColor={theme.ink3}
        accessibilityLabel={label}
        {...props}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  )
}

export function Notice({ message, tone = 'error' }: { message: string; tone?: 'error' | 'info' }) {
  const styles = useStyles()
  return (
    <View style={[styles.notice, tone === 'info' && styles.noticeInfo]} accessibilityRole="alert">
      <Text style={[styles.noticeText, tone === 'info' && styles.noticeTextInfo]}>{message}</Text>
    </View>
  )
}

const SLOW_AFTER_MS = 5000

/** Bekleme uzarsa nedenini söyler: sunucu bir süre kullanılmayınca uykuya geçiyor. */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!waiting) return setSlow(false)
    const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(id)
  }, [waiting])
  return slow
}

export const SLOW_MESSAGE = 'Mihenk uyanıyor. Uzun bir aradan sonraki ilk açılış bir dakikayı bulabilir.'

export function Loading({ label }: { label?: string }) {
  const styles = useStyles()
  const theme = useTheme()
  const slow = useSlow(true)
  return (
    <View style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.accent} />
      {slow || label ? <Text style={styles.loadingLabel}>{slow ? SLOW_MESSAGE : label}</Text> : null}
    </View>
  )
}

/** Veri hiç gelmediğinde: "boş" demek yerine sorunu söyler ve yeniden denetir. */
export function LoadError({ message, onRetry, busy }: { message: string; onRetry: () => void; busy?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.loadError}>
      <Empty title="Bilgilerin gelmedi" description={message} />
      <Button label="Tekrar dene" onPress={onRetry} loading={busy} />
    </View>
  )
}

export function Empty({ title, description }: { title: string; description?: string }) {
  const styles = useStyles()
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {description ? <Text style={styles.emptyText}>{description}</Text> : null}
    </View>
  )
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  const styles = useStyles()
  return (
    <View style={styles.heading}>
      <Text style={styles.headingTitle}>{title}</Text>
      {subtitle ? <Text style={styles.headingSubtitle}>{subtitle}</Text> : null}
    </View>
  )
}

const useStyles = makeStyles((theme) => ({
  hardShadow: {
    position: 'absolute', top: SHADOW_OFFSET, left: SHADOW_OFFSET, right: 0, bottom: 0,
    backgroundColor: theme.line, borderRadius: radius.s,
  },
  hardFace: { marginRight: SHADOW_OFFSET, marginBottom: SHADOW_OFFSET },
  card: {
    backgroundColor: theme.surface, borderRadius: radius.m, borderWidth: BORDER,
    borderColor: theme.lineStrong, padding: space[4], gap: space[2],
  },
  cardDanger: { borderColor: theme.danger, backgroundColor: theme.dangerSoft },

  tile: {
    borderRadius: radius.l, borderWidth: BORDER, borderColor: theme.lineStrong,
    padding: space[4], gap: space[2],
  },
  eyebrow: { fontFamily: fonts.bodyBold, fontSize: 13, color: theme.ink2 },
  keyboardSafe: { flex: 1, backgroundColor: theme.bg },
  bar: {
    height: 10, borderRadius: radius.pill, backgroundColor: theme.surface,
    borderWidth: 1, borderColor: theme.lineStrong, overflow: 'hidden',
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, alignSelf: 'flex-start' },
  backLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: theme.accentSoftInk },

  button: {
    minHeight: 50, borderRadius: radius.s, borderWidth: BORDER, borderColor: theme.lineStrong,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space[2],
    paddingHorizontal: space[3], paddingVertical: space[2], backgroundColor: theme.surface,
  },
  buttonPrimary: { backgroundColor: theme.accent },
  buttonSecondary: { backgroundColor: theme.surface },
  buttonQuiet: { borderWidth: 0, backgroundColor: theme.surface2, minHeight: 46 },
  buttonDanger: { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
  buttonLabel: { fontFamily: fonts.bodyBold, fontSize: 16, color: theme.ink, textAlign: 'center', flexShrink: 1 },
  buttonLabelLight: { color: theme.accentInk },
  pressed: { opacity: 0.82 },
  inactive: { opacity: 0.55 },

  pill: {
    flexDirection: 'row', alignItems: 'center', gap: space[2],
    paddingHorizontal: space[3], paddingVertical: 7, borderRadius: radius.pill,
  },
  pillSoft: { backgroundColor: theme.accentSoft },
  // Seçenek olarak basılan etiketler: parmağa yetecek yükseklik, seçilince yerinden oynamayan yazı.
  pillChoice: { minHeight: 44, borderWidth: BORDER, borderColor: 'transparent' },
  pillActive: { backgroundColor: theme.surface, borderColor: theme.lineStrong },
  pillLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: theme.accentSoftInk },
  pillLabelActive: { color: theme.ink },
  pillCount: {
    minWidth: 22, paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill,
    backgroundColor: theme.accentSoft, alignItems: 'center',
  },
  pillCountLabel: { fontFamily: fonts.bodyBold, fontSize: 12, color: theme.accentSoftInk },

  cover: {
    backgroundColor: theme.surface2,
    borderRadius: radius.xs, borderWidth: BORDER, borderColor: theme.lineStrong,
    alignItems: 'center', justifyContent: 'center', padding: 4, overflow: 'hidden',
  },
  coverImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  coverSmall: { width: 40, height: 56 },
  coverMedium: { width: 56, height: 78 },
  coverLarge: { width: 104, height: 146 },
  coverLabel: { color: '#fff', fontFamily: fonts.bodyBold, fontSize: 10, textAlign: 'center', lineHeight: 13 },
  coverLabelSmall: { fontSize: 8, lineHeight: 10 },
  coverLabelLarge: { fontSize: 12, lineHeight: 16 },

  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  progressTrack: {
    flex: 1, height: 8, borderRadius: radius.pill, backgroundColor: theme.surface2,
    borderWidth: 1, borderColor: theme.lineSoft, overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: theme.ink },
  progressLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, color: theme.ink2 },

  field: { gap: space[1] },
  fieldLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: theme.ink },
  input: {
    minHeight: 50, borderRadius: radius.s, borderWidth: BORDER, borderColor: theme.lineStrong,
    backgroundColor: theme.surface, paddingHorizontal: space[3],
    fontFamily: fonts.body, fontSize: 16, color: theme.ink,
  },
  hint: { fontFamily: fonts.body, fontSize: 13, color: theme.ink2 },

  notice: {
    backgroundColor: theme.dangerSoft, borderRadius: radius.s, borderWidth: BORDER,
    borderColor: theme.danger, padding: space[3],
  },
  noticeInfo: { backgroundColor: theme.accentSoft, borderColor: theme.accent },
  noticeText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: theme.danger },
  noticeTextInfo: { color: theme.accentSoftInk },

  loading: { flexGrow: 1, padding: space[6], alignItems: 'center', justifyContent: 'center', gap: space[3], backgroundColor: theme.bg },
  loadingLabel: { fontFamily: fonts.body, fontSize: 15, color: theme.ink2, textAlign: 'center', lineHeight: 21 },
  loadError: { padding: space[4] },

  empty: { paddingVertical: space[6], paddingHorizontal: space[4], alignItems: 'center', gap: space[2] },
  emptyTitle: { fontFamily: fonts.display, fontSize: 18, color: theme.ink, textAlign: 'center' },
  emptyText: { fontFamily: fonts.body, color: theme.ink2, textAlign: 'center', lineHeight: 21 },

  heading: { gap: space[1] },
  headingTitle: { fontFamily: fonts.displayExtra, fontSize: 32, color: theme.ink, letterSpacing: -0.5 },
  headingSubtitle: { fontFamily: fonts.body, fontSize: 15, color: theme.ink2, lineHeight: 21 },
}))
