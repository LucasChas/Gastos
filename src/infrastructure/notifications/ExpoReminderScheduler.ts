import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import type { NotificationPermission, ReminderScheduler } from '../../application/ports/ReminderScheduler';
import type { DueReminder } from '../../domain/services/DueReminders';

const CHANNEL_ID = 'vencimientos';
const ID_PREFIX = 'due-';

const BUDGET_CHANNEL_ID = 'presupuestos';

let channelReady: Promise<void> | null = null;

/** Android exige un canal; se crea una sola vez. */
function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channelReady ??= Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Vencimientos',
    description: 'Avisos el día anterior y el día del vencimiento de un gasto',
    importance: AndroidImportance.HIGH,
  })
    .then(() =>
      Notifications.setNotificationChannelAsync(BUDGET_CHANNEL_ID, {
        name: 'Presupuestos',
        description: 'Aviso al llegar al 80 % y al 100 % de un presupuesto',
        importance: AndroidImportance.DEFAULT,
      }),
    )
    .then(() => undefined);
  return channelReady;
}

const toPermission = (p: Notifications.NotificationPermissionsStatus): NotificationPermission =>
  p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';

/** Avisos locales con expo-notifications. En web no hace nada (no hay avisos programables). */
export class ExpoReminderScheduler implements ReminderScheduler {
  private readonly supported = Platform.OS === 'ios' || Platform.OS === 'android';

  constructor() {
    if (this.supported) {
      // Con la app abierta, mostrar igual el aviso.
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
    }
  }

  async permission(): Promise<NotificationPermission> {
    if (!this.supported) return 'unsupported';
    return toPermission(await Notifications.getPermissionsAsync());
  }

  async requestPermission(): Promise<NotificationPermission> {
    if (!this.supported) return 'unsupported';
    await ensureChannel();
    return toPermission(await Notifications.requestPermissionsAsync());
  }

  async sync(reminders: DueReminder[]): Promise<void> {
    if (!this.supported) return;
    if ((await this.permission()) !== 'granted') return;
    await ensureChannel();

    // Se reemplazan sólo los avisos de vencimiento (prefijo propio).
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(ID_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );

    for (const r of reminders) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, data: { expenseId: r.expenseId }, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.fireAt, channelId: CHANNEL_ID },
      });
    }
  }

  async notifyNow(title: string, body: string): Promise<void> {
    if (!this.supported) return;
    if ((await this.permission()) !== 'granted') return;
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { budget: true }, sound: true },
      trigger: Platform.OS === 'android' ? { channelId: BUDGET_CHANNEL_ID } : null,
    });
  }

  onOpen(listener: (expenseId: string) => void): () => void {
    if (!this.supported) return () => {};
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const id = response.notification.request.content.data?.expenseId;
      if (typeof id === 'string') listener(id);
    });
    return () => sub.remove();
  }
}
