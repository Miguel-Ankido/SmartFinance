import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import type { Transaction } from '../types/database';
import type { CategoryId } from '../types/finance';
import {
  parseNotificationDetailed,
  type ParsedTransaction,
} from './parser';

const { NotificationModule } = NativeModules;

const notificationEmitter =
  Platform.OS === 'android' && NotificationModule
    ? new NativeEventEmitter(NotificationModule)
    : null;

const NOTIFICATION_EVENT = 'onNotificationReceived';

export interface NativeNotificationPayload {
  packageName: string;
  title: string;
  text: string;
  postTime?: number;
  queueId?: number;
  logId?: number;
}

export interface ListenerStatus {
  permissionGranted: boolean;
  serviceConnected: boolean;
  lastConnectedAt: number;
  lastNotificationAt: number;
  postNotificationsGranted: boolean;
  ignoringBatteryOptimizations: boolean;
  activePackages: string[];
  pendingQueueCount: number;
  androidSdkInt: number;
  deviceManufacturer: string;
  deviceModel: string;
}

export interface PendingNotificationItem {
  id: number;
  packageName: string;
  originalPackageName: string;
  title: string;
  text: string;
  postTime: number;
  notificationKey?: string;
  logId?: number;
  status: string;
  createdAt: string;
}

export interface NotificationLogEntry {
  id: number;
  packageName: string;
  resolvedPackageName?: string;
  title: string;
  text: string;
  postTime: number;
  status: string;
  reason?: string;
  parsedSummary?: string;
  createdAt: string;
}

export interface CapturedBankTransaction extends Transaction {
  bankName: string;
  category?: CategoryId;
}

export function generateUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random % 4) + 8;

    return value.toString(16);
  });
}

export function isValidNotificationPayload(
  payload: unknown,
): payload is NativeNotificationPayload {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const candidate = payload as Partial<NativeNotificationPayload>;
  return (
    typeof candidate.packageName === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.text === 'string'
  );
}

function toIsoDate(postTime?: number): { date: string; updatedAt: string } {
  const now = new Date();
  const receivedAt =
    typeof postTime === 'number' && Number.isFinite(postTime)
      ? new Date(postTime)
      : now;

  return {
    date: Number.isNaN(receivedAt.getTime()) ? now.toISOString() : receivedAt.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function buildCapturedTransactionFromParsed(
  userId: string,
  parsed: ParsedTransaction,
  postTime?: number,
): CapturedBankTransaction {
  const { date, updatedAt } = toIsoDate(postTime);
  const resolvedCategory: CategoryId =
    parsed.category ?? (parsed.type === 'INCOME' ? 'salary' : 'others');

  return {
    id: generateUuid(),
    user_id: userId,
    category_id: resolvedCategory,
    amount: parsed.amount,
    type: parsed.type,
    payment_method: parsed.paymentMethod,
    merchant: parsed.merchant,
    description: `Automatic capture (${parsed.bankName})`,
    date,
    is_business: false,
    synced_at: null,
    updated_at: updatedAt,
    is_deleted: false,
    bankName: parsed.bankName,
    category: resolvedCategory,
  };
}

export function createCapturedBankTransaction(
  userId: string,
  payload: unknown,
): CapturedBankTransaction | null {
  if (!isValidNotificationPayload(payload)) {
    return null;
  }

  const diag = parseNotificationDetailed(
    payload.packageName,
    payload.title,
    payload.text,
  );
  if (!diag.transaction) {
    return null;
  }

  return buildCapturedTransactionFromParsed(
    userId,
    diag.transaction,
    payload.postTime,
  );
}

export function subscribeToRawNotificationEvents(
  onPayload: (payload: NativeNotificationPayload) => void,
): () => void {
  if (!notificationEmitter) {
    console.warn('[NotificationListener] notificationEmitter é nulo');
    return () => undefined;
  }

  const subscription = notificationEmitter.addListener(
    NOTIFICATION_EVENT,
    (payload: unknown) => {
      if (isValidNotificationPayload(payload)) {
        onPayload(payload);
      }
    },
  );

  return () => subscription.remove();
}

export function subscribeToBankNotifications(
  userId: string,
  onNewTransaction: (transaction: CapturedBankTransaction) => void,
): () => void {
  return subscribeToRawNotificationEvents(payload => {
    const transaction = createCapturedBankTransaction(userId, payload);
    if (transaction) {
      onNewTransaction(transaction);
    }
  });
}

export async function checkNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || !NotificationModule?.isNotificationPermissionGranted) {
    return false;
  }

  try {
    return await NotificationModule.isNotificationPermissionGranted();
  } catch {
    return false;
  }
}

export function requestNotificationPermission(): void {
  if (Platform.OS === 'android') {
    NotificationModule?.requestNotificationPermission?.();
  }
}

export async function getListenerStatus(): Promise<ListenerStatus | null> {
  if (Platform.OS !== 'android' || !NotificationModule?.getListenerStatus) {
    return null;
  }
  try {
    const raw = await NotificationModule.getListenerStatus();
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    return {
      permissionGranted: Boolean(raw.permissionGranted),
      serviceConnected: Boolean(raw.serviceConnected),
      lastConnectedAt: Number(raw.lastConnectedAt) || 0,
      lastNotificationAt: Number(raw.lastNotificationAt) || 0,
      postNotificationsGranted: Boolean(raw.postNotificationsGranted),
      ignoringBatteryOptimizations: Boolean(raw.ignoringBatteryOptimizations),
      activePackages: Array.isArray(raw.activePackages) ? raw.activePackages : [],
      pendingQueueCount: Number(raw.pendingQueueCount) || 0,
      androidSdkInt: Number(raw.androidSdkInt) || 0,
      deviceManufacturer: String(raw.deviceManufacturer || ''),
      deviceModel: String(raw.deviceModel || ''),
    };
  } catch {
    return null;
  }
}

export async function requestServiceRebind(): Promise<boolean> {
  if (Platform.OS !== 'android' || !NotificationModule?.requestServiceRebind) {
    return false;
  }
  try {
    return Boolean(await NotificationModule.requestServiceRebind());
  } catch {
    return false;
  }
}

export async function openAppSettings(): Promise<void> {
  if (Platform.OS === 'android' && NotificationModule?.openAppSettings) {
    try {
      await NotificationModule.openAppSettings();
    } catch {
      // ignore
    }
  }
}

export async function openBatteryOptimizationSettings(): Promise<void> {
  if (Platform.OS === 'android' && NotificationModule?.openBatteryOptimizationSettings) {
    try {
      await NotificationModule.openBatteryOptimizationSettings();
    } catch {
      // ignore
    }
  }
}

export async function requestPostNotificationsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }
  if (Number(Platform.Version) < 33) {
    return true;
  }
  try {
    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!perm) {
      return true;
    }
    const result = await PermissionsAndroid.request(perm, {
      title: 'Alertas do SyncPay',
      message:
        'Permita que o SyncPay envie confirmações quando uma transação bancária for registrada automaticamente.',
      buttonPositive: 'Permitir',
      buttonNegative: 'Agora não',
    });
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function getPendingNotifications(): Promise<PendingNotificationItem[]> {
  if (Platform.OS !== 'android' || !NotificationModule?.getPendingNotifications) {
    return [];
  }
  try {
    const list = await NotificationModule.getPendingNotifications();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function markPendingNotificationsProcessed(ids: number[]): Promise<boolean> {
  if (
    Platform.OS !== 'android' ||
    !NotificationModule?.markPendingNotificationsProcessed ||
    ids.length === 0
  ) {
    return false;
  }
  try {
    return Boolean(await NotificationModule.markPendingNotificationsProcessed(ids));
  } catch {
    return false;
  }
}

export async function getNotificationLogs(limit = 60): Promise<NotificationLogEntry[]> {
  if (Platform.OS !== 'android' || !NotificationModule?.getNotificationLogs) {
    return [];
  }
  try {
    const list = await NotificationModule.getNotificationLogs(limit);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function updateNotificationLogStatus(
  logId: number,
  status: string,
  reason?: string,
  parsedSummary?: string,
): Promise<boolean> {
  if (
    Platform.OS !== 'android' ||
    !NotificationModule?.updateNotificationLogStatus ||
    !Number.isFinite(logId) ||
    logId <= 0
  ) {
    return false;
  }
  try {
    return Boolean(
      await NotificationModule.updateNotificationLogStatus(
        logId,
        status,
        reason ?? null,
        parsedSummary ?? null,
      ),
    );
  } catch {
    return false;
  }
}

export async function clearNotificationLogs(): Promise<boolean> {
  if (Platform.OS !== 'android' || !NotificationModule?.clearNotificationLogs) {
    return false;
  }
  try {
    return Boolean(await NotificationModule.clearNotificationLogs());
  } catch {
    return false;
  }
}

export async function simulateBankNotification(
  packageName: string,
  title: string,
  text: string,
): Promise<{ logId: number; queueId?: number; queued: boolean }> {
  if (Platform.OS !== 'android' || !NotificationModule?.simulateBankNotification) {
    return { logId: -1, queued: false };
  }
  const result = await NotificationModule.simulateBankNotification(packageName, title, text);
  return {
    logId: Number(result?.logId) || -1,
    queueId: result?.queueId ? Number(result.queueId) : undefined,
    queued: Boolean(result?.queued),
  };
}

export async function postLocalNotification(title: string, message: string): Promise<boolean> {
  if (Platform.OS !== 'android' || !NotificationModule?.postLocalNotification) {
    return false;
  }
  try {
    return await NotificationModule.postLocalNotification(title, message);
  } catch (err) {
    console.warn('[NotificationListener] Falha ao enviar notificação local:', err);
    return false;
  }
}
