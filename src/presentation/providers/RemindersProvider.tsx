import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { NotificationPermission } from '../../application/ports/ReminderScheduler';
import { buildDueReminders, DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '../../domain/services/DueReminders';
import { formatMoney } from '../format';
import { useUpcomingDues } from '../hooks/useExpenses';
import { useContainer } from './AppProviders';

const STORAGE_KEY = 'gastos-hogar:reminder-prefs';

interface RemindersState {
  prefs: ReminderPrefs;
  setPrefs: (changes: Partial<ReminderPrefs>) => void;
  permission: NotificationPermission;
  requestPermission: () => Promise<NotificationPermission>;
}

const RemindersContext = createContext<RemindersState | null>(null);

export function useReminders(): RemindersState {
  const state = useContext(RemindersContext);
  if (!state) throw new Error('useReminders debe usarse dentro de <RemindersProvider>');
  return state;
}

/** Preferencias de avisos (por dispositivo) y permiso de notificaciones. */
export function RemindersProvider({ children }: { children: ReactNode }) {
  const { reminders } = useContainer();
  const [prefs, setPrefsState] = useState<ReminderPrefs>(DEFAULT_REMINDER_PREFS);
  const [permission, setPermission] = useState<NotificationPermission>('undetermined');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (active && raw) setPrefsState({ ...DEFAULT_REMINDER_PREFS, ...(JSON.parse(raw) as Partial<ReminderPrefs>) });
      })
      .catch(() => {});
    reminders.permission().then((p) => active && setPermission(p));
    return () => {
      active = false;
    };
  }, [reminders]);

  const setPrefs = useCallback((changes: Partial<ReminderPrefs>) => {
    setPrefsState((prev) => {
      const next = { ...prev, ...changes };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const requestPermission = useCallback(async () => {
    const p = await reminders.requestPermission();
    setPermission(p);
    return p;
  }, [reminders]);

  const value = useMemo(() => ({ prefs, setPrefs, permission, requestPermission }), [prefs, setPrefs, permission, requestPermission]);
  return <RemindersContext.Provider value={value}>{children}</RemindersContext.Provider>;
}

/**
 * Mantiene programados los avisos del dispositivo: se recalculan cada vez que
 * cambian los gastos pendientes con vencimiento (alta, edición, pago, borrado,
 * o cambios de otro miembro del hogar vía Realtime) o las preferencias.
 * Va montado sólo con un hogar activo.
 */
export function ReminderSync() {
  const { reminders } = useContainer();
  const { prefs, permission, requestPermission } = useReminders();
  const { data } = useUpcomingDues();

  // Pide permiso la primera vez que hay algo para avisar.
  useEffect(() => {
    if (prefs.enabled && permission === 'undetermined' && data?.some((d) => d.days >= 0)) {
      void requestPermission();
    }
  }, [prefs.enabled, permission, data, requestPermission]);

  useEffect(() => {
    if (!data || permission !== 'granted') return;
    const list = buildDueReminders(
      data.map((d) => d.expense),
      new Date(),
      prefs,
      (amount, currency) => formatMoney(amount, currency),
    );
    reminders.sync(list).catch(() => {});
  }, [data, prefs, permission, reminders]);

  // Tocar un aviso abre el gasto.
  useEffect(() => reminders.onOpen((expenseId) => router.push(`/expense/${expenseId}`)), [reminders]);

  return null;
}
