import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../presentation/components/Icon';
import { useTheme } from '../../presentation/theme/theme';

const tabIcon = (name: IconName) =>
  function TabIcon({ color }: { color: unknown }) {
    return <Icon name={name} size={22} color={typeof color === 'string' ? color : undefined} />;
  };

/** Alto de la barra sin contar el área del sistema (botones de Android / indicador de iPhone). */
const TAB_BAR_CONTENT_HEIGHT = 64;

export default function TabsLayout() {
  const { colors } = useTheme();
  // Android dibuja la app detrás de los botones de navegación (edge-to-edge):
  // la barra tiene que sumar ese alto, si no quedan superpuestos.
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: TAB_BAR_CONTENT_HEIGHT + bottom,
          paddingTop: 6,
          paddingBottom: Math.max(bottom, 6),
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Resumen', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="stats" options={{ title: 'Estadísticas', tabBarIcon: tabIcon('bar-chart-2') }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes', tabBarIcon: tabIcon('settings') }} />
    </Tabs>
  );
}
