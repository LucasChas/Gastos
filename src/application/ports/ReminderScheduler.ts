import type { DueReminder } from '../../domain/services/DueReminders';

export type NotificationPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** Programa avisos locales en el dispositivo (Expo Notifications en Android/iOS). */
export interface ReminderScheduler {
  permission(): Promise<NotificationPermission>;
  requestPermission(): Promise<NotificationPermission>;
  /** Reemplaza todos los avisos de vencimiento programados por estos. */
  sync(reminders: DueReminder[]): Promise<void>;
  /** Muestra un aviso ahora (presupuestos). Sin permiso o en web, no hace nada. */
  notifyNow(title: string, body: string): Promise<void>;
  /** Se llama cuando la persona toca un aviso; devuelve la función para desuscribirse. */
  onOpen(listener: (expenseId: string) => void): () => void;
}
