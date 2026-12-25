import { Feather } from '@expo/vector-icons'
import { Tabs } from 'expo-router'
import { Easing, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../src/ui/ThemeProvider'
import { useReducedMotion } from '../../src/ui/useReducedMotion'
import { fonts, radius } from '../../src/ui/theme'

/** Web'deki alt çubuğun karşılığı: etkin sekmenin simgesi leylak bir hapın içinde. */
function TabIcon({ name, focused }: { name: keyof typeof Feather.glyphMap; focused: boolean }) {
  const theme = useTheme()
  return (
    <View style={{
      paddingHorizontal: 16, paddingVertical: 5, borderRadius: radius.pill,
      backgroundColor: focused ? theme.accentSoft : 'transparent',
    }}>
      <Feather name={name} size={21} color={focused ? theme.accentSoftInk : theme.ink2} />
    </View>
  )
}

export default function AppTabs() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Sekme değişince içerik hafifçe kayarak belirir; hareketi azaltan ayarda anında değişir.
        ...(still ? { animation: 'none' as const } : {
          animation: 'shift' as const,
          transitionSpec: { animation: 'timing' as const, config: { duration: 220, easing: Easing.out(Easing.cubic) } },
        }),
        tabBarActiveTintColor: theme.ink,
        tabBarInactiveTintColor: theme.ink2,
        tabBarStyle: {
          backgroundColor: theme.surface, borderTopWidth: 2, borderTopColor: theme.lineStrong,
          height: 68 + insets.bottom, paddingTop: 6,
        },
        // Varsayılan simge kutusu 31 birim; hap (21 + 2×16) sığmayınca simge kayboluyor.
        tabBarIconStyle: { width: 53, height: 31 },
        // Tablette ad simgenin yanına kayıp hapa yapışmasın.
        tabBarLabelPosition: 'below-icon',
        // Beş sekme yan yana: büyük yazı ayarında ad kesilmesin diye büyüme sınırlı.
        tabBarLabel: ({ color, children }) => (
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1}
            style={{ fontFamily: fonts.bodyMedium, fontSize: 12, marginTop: 2, color }}>{children}</Text>
        ),
        // Boşluk sahnede: kaydırılan içerik saatin ve pil simgesinin altına girmez.
        sceneStyle: { backgroundColor: theme.bg, paddingTop: insets.top },
      }}
    >
      <Tabs.Screen
        name="bugun"
        options={{
          title: 'Bugün',
          tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="kesfet"
        options={{
          title: 'Keşfet',
          tabBarIcon: ({ focused }) => <TabIcon name="compass" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="kitaplik"
        options={{
          title: 'Kitaplık',
          tabBarIcon: ({ focused }) => <TabIcon name="book-open" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="odak"
        options={{
          title: 'Odak',
          tabBarIcon: ({ focused }) => <TabIcon name="clock" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profil"
        options={{
          title: 'Profil',
          tabBarIcon: ({ focused }) => <TabIcon name="user" focused={focused} />,
        }}
      />
    </Tabs>
  )
}
