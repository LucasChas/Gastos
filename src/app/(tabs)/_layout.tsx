import { Tabs } from 'expo-router/js-tabs';
import { Text } from 'react-native';
import { useTheme } from '../../presentation/theme/theme';

const icon = (emoji: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.6 }}>{emoji}</Text>;
  };

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.textPrimary },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Mes', headerTitle: 'Gastos del Hogar', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="stats" options={{ title: 'Estadísticas', tabBarIcon: icon('📊') }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes', tabBarIcon: icon('⚙️') }} />
    </Tabs>
  );
}
