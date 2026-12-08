import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { NativeModules, AppState, AppStateStatus } from 'react-native';
import {
  Transaction,
  Account,
  CategoryData,
  BankSpendingSummary,
  BankCategoryExpense,
  DaySpending,
  MonthSpending,
  CategoryId,
  TransactionType,
  NotificationPreferences,
  AppAlert,
  InstallmentPlanSummary,
} from '../types/finance';
import { Transaction as DbTransaction, Account as DbAccount, PaymentMethod } from '../types/database';
import { Colors } from '../theme/colors';
import { useAuth } from './AuthContext';
import { loadAndSyncMonitoredBanks } from '../services/bankMonitorService';
import { syncService, encodeBankDescription, decodeBankDescription } from '../services/syncService';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateAppAlerts,
} from '../services/alertEngine';
import {
  buildInstallmentTransactions,
  isFutureInstallment,
  stripInstallmentSuffix,
  summarizeInstallmentPlans,
} from '../utils/installmentUtils';
import { parseNotificationDetailed } from '../services/parser';
import {
  buildCapturedTransactionFromParsed,
  generateUuid,
  getListenerStatus,
  getPendingNotifications,
  markPendingNotificationsProcessed,
  postLocalNotification,
  requestPostNotificationsPermission,
  requestServiceRebind,
  subscribeToRawNotificationEvents,
  updateNotificationLogStatus,
  type CapturedBankTransaction,
  type ListenerStatus,
} from '../services/notificationListener';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { NotificationModule } = NativeModules;

export interface NewTransactionInput {
  title: string;
  amount: number;
  type: TransactionType;
  category: CategoryId;
  bankName: string;
  accountId?: string;
  paymentMethod?: PaymentMethod;
  note?: string;
  isBusiness?: boolean;
  timestamp?: number;
  installmentCount?: number;
  firstInstallmentTimestamp?: number;
}

interface FinanceContextData {
  hasPermission: boolean;
  isServiceConnected: boolean;
  listenerStatus: ListenerStatus | null;
  lastSyncError: string | null;
  requestPermission: () => void;
  refreshListenerStatus: () => Promise<void>;
  drainPendingNotifications: () => Promise<number>;
  forceSyncPendingTransactions: () => Promise<{ pushed: number; error: string | null }>;
  totalBalance: number;
  totalIncome: number;
  totalExpenses: number;
  futureInstallmentsTotal: number;
  transactions: Transaction[];
  accounts: Account[];
  categories: CategoryData[];
  bankSummaries: BankSpendingSummary[];
  weeklyData: DaySpending[];
  monthlyHistory: MonthSpending[];
  monthlyBudget: {
    limit: number;
    spent: number;
    remaining: number;
    percentage: number;
  };
  installmentPlans: InstallmentPlanSummary[];
  notificationPreferences: NotificationPreferences;
  updateNotificationPreferences: (partial: Partial<NotificationPreferences>) => Promise<void>;
  appAlerts: AppAlert[];
  unreadAlertsCount: number;
  dismissAlert: (alertId: string) => Promise<void>;
  dismissAllAlerts: () => Promise<void>;
  restoreDismissedAlerts: () => Promise<void>;
  addManualTransaction: (data: NewTransactionInput) => void;
  convertTransactionToInstallments: (
    tx: Transaction,
    installmentCount: number,
    firstInstallmentTimestamp?: number,
  ) => Promise<void>;
  deleteInstallmentGroup: (groupId: string) => Promise<void>;
  updateCategoryBudget: (categoryId: CategoryId, newLimit: number) => Promise<void> | void;
  getMonthlyExpensesByCategory: () => Record<CategoryId, number>;
  deleteTransaction: (id: string) => Promise<void>;
  updateTransaction: (updatedTx: Transaction) => Promise<void>;
  addAccount: (accountData: Omit<Account, 'id' | 'userId' | 'user_id'>) => Promise<Account>;
  updateAccount: (account: Account) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  loadStoredAccounts: () => Promise<void>;
  isCaptureNotificationEnabled: boolean;
  setCaptureNotificationEnabled: (enabled: boolean) => Promise<void>;
}

const VALID_CATEGORIES: CategoryId[] = [
  'food',
  'transport',
  'entertainment',
  'bills',
  'shopping',
  'salary',
  'others',
];

function normalizeCategoryId(value: string | undefined, type: TransactionType): CategoryId {
  if (value && VALID_CATEGORIES.includes(value as CategoryId)) {
    return value as CategoryId;
  }
  return type === 'INCOME' ? 'salary' : 'others';
}

const initialCategories: CategoryData[] = [
  { id: 'food', name: 'Alimentação', color: Colors.catFood, budgetLimit: 800, spent: 0 },
  { id: 'transport', name: 'Transporte', color: Colors.catTransport, budgetLimit: 300, spent: 0 },
  { id: 'entertainment', name: 'Lazer', color: Colors.catEntertainment, budgetLimit: 250, spent: 0 },
  { id: 'bills', name: 'Contas Fixas', color: Colors.catBills, budgetLimit: 1200, spent: 0 },
  { id: 'shopping', name: 'Compras', color: Colors.catShopping, budgetLimit: 600, spent: 0 },
  { id: 'salary', name: 'Salário/Renda', color: Colors.catIncome, budgetLimit: 0, spent: 0 },
  { id: 'others', name: 'Outros', color: Colors.textSecondary, budgetLimit: 400, spent: 0 },
];

export function calculateCurrentMonthExpensesByCategory(
  transactions: Transaction[],
): Record<CategoryId, number> {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const totals: Record<CategoryId, number> = {
    food: 0,
    transport: 0,
    entertainment: 0,
    bills: 0,
    shopping: 0,
    salary: 0,
    others: 0,
  };

  for (const t of transactions) {
    if (t.type !== 'EXPENSE') continue;
    const txDate = new Date(t.timestamp);
    if (txDate.getFullYear() === currentYear && txDate.getMonth() === currentMonth) {
      const catId = t.category;
      if (totals[catId] !== undefined) {
        totals[catId] += t.amount;
      } else {
        totals.others += t.amount;
      }
    }
  }

  return totals;
}

const recalculateCategoryExpenses = (
  txList: Transaction[],
  currentCategories: CategoryData[],
): CategoryData[] => {
  const spentByCat = calculateCurrentMonthExpensesByCategory(txList);
  return currentCategories.map(cat => ({
    ...cat,
    spent: spentByCat[cat.id] ?? 0,
  }));
};

const toFinanceTransaction = (transaction: CapturedBankTransaction): Transaction => {
  const parsedTimestamp = new Date(transaction.date).getTime();
  const timestamp = Number.isNaN(parsedTimestamp) ? Date.now() : parsedTimestamp;
  const occurredAt = new Date(timestamp);

  return {
    id: transaction.id,
    userId: transaction.user_id,
    title: transaction.merchant || 'Transação Automática',
    amount: transaction.amount,
    type: transaction.type,
    paymentMethod: transaction.payment_method,
    category: normalizeCategoryId(transaction.category ?? transaction.category_id, transaction.type),
    bankName: transaction.bankName,
    note: transaction.description,
    timestamp,
    timeFormatted: occurredAt.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    dateFormatted: occurredAt.toLocaleDateString('pt-BR'),
    dateGroup: 'TODAY',
  };
};

const fromRemoteDbTransaction = (dbTx: DbTransaction): Transaction => {
  const parsedTimestamp = new Date(dbTx.date).getTime();
  const timestamp = Number.isNaN(parsedTimestamp) ? Date.now() : parsedTimestamp;
  const occurredAt = new Date(timestamp);
  const { bankName, note, installment } = decodeBankDescription(dbTx.description);

  return {
    id: dbTx.id,
    userId: dbTx.user_id,
    accountId: dbTx.account_id,
    account_id: dbTx.account_id,
    title: dbTx.merchant || 'Transação',
    amount: dbTx.amount,
    type: dbTx.type,
    paymentMethod: dbTx.payment_method,
    category: normalizeCategoryId(dbTx.category_id, dbTx.type),
    bankName,
    note,
    isBusiness: dbTx.is_business === true,
    installmentGroupId: dbTx.installment_group_id ?? installment?.groupId,
    installmentNumber: dbTx.installment_number ?? installment?.number,
    installmentTotal: dbTx.installment_total ?? installment?.total,
    installmentTotalAmount: dbTx.installment_total_amount ?? installment?.totalAmount,
    timestamp,
    timeFormatted: occurredAt.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    dateFormatted: occurredAt.toLocaleDateString('pt-BR'),
    dateGroup: 'TODAY',
  };
};

const mapToDbAccount = (account: Account, userId: string, isDeleted = false): DbAccount => {
  return {
    id: account.id,
    user_id: userId,
    name: account.name,
    type: account.type,
    color: account.color,
    icon: account.bank || account.icon || 'wallet',
    initial_balance: account.initialBalance ?? account.initial_balance ?? 0,
    is_active: account.isActive ?? account.is_active ?? true,
    synced_at: null,
    updated_at: new Date().toISOString(),
    is_deleted: isDeleted,
  };
};

const fromDbAccount = (dbAcc: DbAccount): Account => {
  const isCustomIcon = dbAcc.icon && dbAcc.icon !== 'wallet' && dbAcc.icon !== '🏦';
  return {
    id: dbAcc.id,
    userId: dbAcc.user_id,
    user_id: dbAcc.user_id,
    name: dbAcc.name,
    type: dbAcc.type,
    color: dbAcc.color,
    icon: dbAcc.icon,
    bank: (dbAcc as any).bank || (isCustomIcon ? dbAcc.icon : undefined),
    initialBalance: dbAcc.initial_balance,
    initial_balance: dbAcc.initial_balance,
    isActive: dbAcc.is_active,
    is_active: dbAcc.is_active,
  };
};

const mapToDbTransaction = (tx: Transaction, userId: string, isDeleted = false): DbTransaction => {
  const isoDate = new Date(tx.timestamp || Date.now()).toISOString();
  const installmentMeta =
    tx.installmentGroupId && tx.installmentTotal && tx.installmentTotal > 1
      ? {
          groupId: tx.installmentGroupId,
          number: tx.installmentNumber || 1,
          total: tx.installmentTotal,
          totalAmount: tx.installmentTotalAmount,
        }
      : undefined;

  return {
    id: tx.id,
    user_id: userId,
    account_id: tx.accountId || tx.account_id || undefined,
    category_id: tx.category,
    amount: tx.amount,
    type: tx.type,
    payment_method: tx.paymentMethod || 'PIX',
    merchant: tx.title || 'Transação',
    description: encodeBankDescription(tx.bankName, tx.note, installmentMeta),
    date: isoDate,
    is_business: Boolean(tx.isBusiness),
    installment_group_id: tx.installmentGroupId,
    installment_number: tx.installmentNumber,
    installment_total: tx.installmentTotal,
    installment_total_amount: tx.installmentTotalAmount,
    synced_at: null,
    updated_at: new Date().toISOString(),
    is_deleted: isDeleted,
  };
};

const FinanceContext = createContext<FinanceContextData>({} as FinanceContextData);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const currentUserId = user?.id;

  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const [isServiceConnected, setIsServiceConnected] = useState<boolean>(false);
  const [listenerStatus, setListenerStatus] = useState<ListenerStatus | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<CategoryData[]>(initialCategories);
  const [isCaptureNotificationEnabled, setIsCaptureNotificationEnabledState] = useState<boolean>(true);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [alertsHydrated, setAlertsHydrated] = useState<boolean>(false);

  const isCaptureNotificationEnabledRef = useRef<boolean>(true);
  const transactionsRef = useRef<Transaction[]>([]);
  const isDrainingQueueRef = useRef<boolean>(false);
  const hasPendingDrainRef = useRef<boolean>(false);
  const lastRebindAttemptRef = useRef<number>(0);
  const pushedAlertIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);

  useEffect(() => {
    isCaptureNotificationEnabledRef.current = isCaptureNotificationEnabled;
  }, [isCaptureNotificationEnabled]);

  useEffect(() => {
    AsyncStorage.getItem('@SyncPay:notify_on_capture')
      .then(val => {
        if (val !== null) {
          const enabled = val === 'true';
          setIsCaptureNotificationEnabledState(enabled);
          isCaptureNotificationEnabledRef.current = enabled;
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setAlertsHydrated(false);
    const prefsKey = `@SyncPay:notification_prefs_${currentUserId || 'guest'}`;
    const dismissedKey = `@SyncPay:dismissed_alerts_${currentUserId || 'guest'}`;
    const pushedKey = `@SyncPay:pushed_alerts_${currentUserId || 'guest'}`;

    Promise.all([
      AsyncStorage.getItem(prefsKey),
      AsyncStorage.getItem(dismissedKey),
      AsyncStorage.getItem(pushedKey),
    ])
      .then(async ([rawPrefs, rawDismissed, rawPushed]) => {
        if (!active) return;

        let localPrefs = DEFAULT_NOTIFICATION_PREFERENCES;
        if (rawPrefs) {
          try {
            localPrefs = { ...DEFAULT_NOTIFICATION_PREFERENCES, ...JSON.parse(rawPrefs) };
          } catch {
            // fallback default
          }
        }
        setNotificationPreferences(localPrefs);

        if (rawDismissed) {
          try {
            const parsed = JSON.parse(rawDismissed);
            if (Array.isArray(parsed)) setDismissedAlertIds(parsed);
          } catch {
            // ignore
          }
        } else {
          setDismissedAlertIds([]);
        }

        if (rawPushed) {
          try {
            const parsed = JSON.parse(rawPushed);
            if (Array.isArray(parsed)) {
              pushedAlertIdsRef.current = new Set(parsed);
            }
          } catch {
            pushedAlertIdsRef.current = new Set();
          }
        } else {
          pushedAlertIdsRef.current = new Set();
        }

        if (currentUserId && currentUserId !== 'default_user') {
          const remotePrefs = await syncService.pullNotificationPreferences(currentUserId);
          if (active && remotePrefs) {
            setNotificationPreferences(remotePrefs);
            await AsyncStorage.setItem(prefsKey, JSON.stringify(remotePrefs)).catch(() => {});
          }
        }
      })
      .finally(() => {
        if (active) setAlertsHydrated(true);
      });

    return () => {
      active = false;
    };
  }, [currentUserId]);

  const updateNotificationPreferences = useCallback(
    async (partial: Partial<NotificationPreferences>) => {
      const next: NotificationPreferences = {
        ...notificationPreferences,
        ...partial,
        limit_alert_threshold: Math.min(
          100,
          Math.max(
            50,
            Number(partial.limit_alert_threshold ?? notificationPreferences.limit_alert_threshold) ||
              80,
          ),
        ),
        updated_at: new Date().toISOString(),
      };

      setNotificationPreferences(next);

      if (partial.local_push_enabled === true) {
        await requestPostNotificationsPermission();
      }

      const prefsKey = `@SyncPay:notification_prefs_${currentUserId || 'guest'}`;
      await AsyncStorage.setItem(prefsKey, JSON.stringify(next)).catch(() => {});

      if (currentUserId && currentUserId !== 'default_user') {
        await syncService.pushNotificationPreferences(next, currentUserId);
      }
    },
    [notificationPreferences, currentUserId],
  );

  const setCaptureNotificationEnabled = useCallback(async (enabled: boolean) => {
    setIsCaptureNotificationEnabledState(enabled);
    isCaptureNotificationEnabledRef.current = enabled;
    if (enabled) {
      await requestPostNotificationsPermission();
    }
    try {
      await AsyncStorage.setItem('@SyncPay:notify_on_capture', enabled ? 'true' : 'false');
    } catch (e) {
      console.error('Erro ao salvar preferência de notificação:', e);
    }
  }, []);

  const pushAccountsToCloud = useCallback(
    async (dbAccList: DbAccount[]) => {
      if (!currentUserId || currentUserId === 'default_user') {
        return;
      }
      try {
        const syncedIds = await syncService.pushAccounts(dbAccList, currentUserId);
        if (syncedIds.length > 0 && NotificationModule?.markAccountsSynced) {
          await NotificationModule.markAccountsSynced(syncedIds, currentUserId);
        }
      } catch (err) {
        console.log('[SyncEngine] Conta salva localmente (subirá quando online):', err);
      }
    },
    [currentUserId],
  );

  const loadStoredAccounts = useCallback(async () => {
    if (!currentUserId) return;
    try {
      let localAccounts: Account[] = [];
      if (NotificationModule?.getStoredAccounts) {
        const stored = await NotificationModule.getStoredAccounts(currentUserId);
        if (Array.isArray(stored)) {
          localAccounts = stored.map(s => {
            const isCustom = s.icon && s.icon !== 'wallet' && s.icon !== '🏦';
            return {
              ...s,
              bank: s.bank || (isCustom ? s.icon : undefined),
            };
          });
        }
      }

      try {
        const remoteAccounts = await syncService.pullAccounts(currentUserId);
        if (remoteAccounts.length > 0) {
          const byId = new Map<string, Account>();
          localAccounts.forEach(acc => byId.set(acc.id, acc));

          for (const remote of remoteAccounts) {
            if (remote.is_deleted) {
              byId.delete(remote.id);
              await NotificationModule?.deleteAccount?.(remote.id, currentUserId);
            } else if (!byId.has(remote.id)) {
              const converted = fromDbAccount(remote);
              byId.set(converted.id, converted);
              await NotificationModule?.saveAccount?.({
                ...converted,
                userId: currentUserId,
              });
              await NotificationModule?.markAccountsSynced?.([converted.id], currentUserId);
            }
          }
          localAccounts = Array.from(byId.values());
        }
      } catch {
        // Offline
      }

      setAccounts(localAccounts);
    } catch (e) {
      console.error('Erro ao ler carteiras no SQLite:', e);
    }
  }, [currentUserId]);

  const addAccount = useCallback(
    async (accountData: Omit<Account, 'id' | 'userId' | 'user_id'>): Promise<Account> => {
      const newAcc: Account = {
        id: generateUuid(),
        userId: currentUserId,
        user_id: currentUserId,
        name: accountData.name.trim(),
        type: accountData.type,
        color: accountData.color || '#10B981',
        icon: accountData.bank || accountData.icon || 'wallet',
        bank: accountData.bank,
        initialBalance: accountData.initialBalance || 0,
        initial_balance: accountData.initialBalance || 0,
        isActive: accountData.isActive !== false,
        is_active: accountData.isActive !== false,
      };

      try {
        if (NotificationModule?.saveAccount) {
          await NotificationModule.saveAccount({
            ...newAcc,
            userId: currentUserId,
          });
        }
      } catch (err) {
        console.error('Erro ao salvar conta no SQLite:', err);
      }

      if (currentUserId) {
        pushAccountsToCloud([mapToDbAccount(newAcc, currentUserId)]);
      }

      setAccounts(prev => [newAcc, ...prev]);
      return newAcc;
    },
    [currentUserId, pushAccountsToCloud],
  );

  const updateAccount = useCallback(
    async (updatedAcc: Account) => {
      const accToSave: Account = {
        ...updatedAcc,
        icon: updatedAcc.bank || updatedAcc.icon || 'wallet',
      };
      try {
        if (NotificationModule?.updateAccount) {
          await NotificationModule.updateAccount({
            ...accToSave,
            userId: currentUserId,
          });
        }
      } catch (err) {
        console.error('Erro ao atualizar conta no SQLite:', err);
      }

      if (currentUserId) {
        pushAccountsToCloud([mapToDbAccount(accToSave, currentUserId)]);
      }

      setAccounts(prev => prev.map(a => (a.id === accToSave.id ? accToSave : a)));
    },
    [currentUserId, pushAccountsToCloud],
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      try {
        if (NotificationModule?.deleteAccount) {
          await NotificationModule.deleteAccount(id, currentUserId);
        }
      } catch (err) {
        console.error('Erro ao deletar conta no SQLite:', err);
      }

      if (currentUserId) {
        const toDelete = accounts.find(a => a.id === id);
        if (toDelete) {
          pushAccountsToCloud([mapToDbAccount(toDelete, currentUserId, true)]);
        }
      }

      setAccounts(prev => prev.filter(a => a.id !== id));
    },
    [currentUserId, accounts, pushAccountsToCloud],
  );

  const pushToCloud = useCallback(
    async (dbTxList: DbTransaction[]): Promise<{ pushed: number; error: string | null }> => {
      if (!currentUserId || currentUserId === 'default_user') {
        return { pushed: 0, error: null };
      }
      try {
        const syncedIds = await syncService.pushTransactions(dbTxList, currentUserId);
        if (syncedIds.length > 0 && NotificationModule?.markTransactionsSynced) {
          await NotificationModule.markTransactionsSynced(syncedIds, currentUserId);
        }
        setLastSyncError(null);
        return { pushed: syncedIds.length, error: null };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        setLastSyncError(errMsg);
        console.log('[SyncEngine] Transação salva localmente (subirá quando online):', err);
        return { pushed: 0, error: errMsg };
      }
    },
    [currentUserId],
  );

  const forceSyncPendingTransactions = useCallback(async (): Promise<{
    pushed: number;
    error: string | null;
  }> => {
    if (!currentUserId || currentUserId === 'default_user') {
      return { pushed: 0, error: null };
    }
    try {
      if (!NotificationModule?.getUnsyncedTransactions) {
        return { pushed: 0, error: null };
      }
      const unsynced: Transaction[] = await NotificationModule.getUnsyncedTransactions(currentUserId);
      if (!Array.isArray(unsynced) || unsynced.length === 0) {
        setLastSyncError(null);
        return { pushed: 0, error: null };
      }
      const dbBatch = unsynced.map(tx => mapToDbTransaction(tx, currentUserId));
      return await pushToCloud(dbBatch);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setLastSyncError(errMsg);
      return { pushed: 0, error: errMsg };
    }
  }, [currentUserId, pushToCloud]);

  const refreshListenerStatus = useCallback(async () => {
    try {
      const status = await getListenerStatus();
      if (status) {
        setListenerStatus(status);
        setHasPermission(status.permissionGranted);
        setIsServiceConnected(status.serviceConnected);

        if (status.permissionGranted && !status.serviceConnected) {
          const now = Date.now();
          if (now - lastRebindAttemptRef.current > 10_000) {
            lastRebindAttemptRef.current = now;
            await requestServiceRebind();
            setTimeout(() => {
              getListenerStatus()
                .then(updated => {
                  if (updated) {
                    setListenerStatus(updated);
                    setHasPermission(updated.permissionGranted);
                    setIsServiceConnected(updated.serviceConnected);
                  }
                })
                .catch(() => {});
            }, 800);
          }
        }
        return;
      }

      if (NotificationModule?.isNotificationPermissionGranted) {
        const granted: boolean = await NotificationModule.isNotificationPermissionGranted();
        setHasPermission(granted);
        setIsServiceConnected(granted);
      }
    } catch (error) {
      console.error('Erro checando permissão:', error);
    }
  }, []);

  const checkPermission = refreshListenerStatus;

  const requestPermission = useCallback(() => {
    NotificationModule?.requestNotificationPermission?.();
  }, []);

  const persistAndDispatchCapturedTransaction = useCallback(
    async (
      capturedTransaction: CapturedBankTransaction,
      logId?: number,
      options?: { isSimulated?: boolean },
    ): Promise<boolean> => {
      if (!currentUserId) return false;
      const newTx = toFinanceTransaction(capturedTransaction);

      // Proteção extra contra duplicidade de notificação bancária real (ex.: atualização/rebind em 60s)
      if (!options?.isSimulated) {
        const normalizedNewTitle = newTx.title.trim().toLowerCase();
        const isDuplicate = transactionsRef.current.some(existing => {
          const sameAmount = Math.abs(existing.amount - newTx.amount) < 0.005;
          const sameBank = existing.bankName.trim().toLowerCase() === newTx.bankName.trim().toLowerCase();
          const sameType = existing.type === newTx.type;
          const timeDiff = Math.abs(existing.timestamp - newTx.timestamp);
          const sameTitleOrExactTime =
            existing.title.trim().toLowerCase() === normalizedNewTitle || timeDiff <= 5_000;
          return sameAmount && sameBank && sameType && timeDiff <= 60_000 && sameTitleOrExactTime;
        });

        if (isDuplicate) {
          if (logId && logId > 0) {
            await updateNotificationLogStatus(
              logId,
              'IGNORED_DUPLICATE',
              'Transação idêntica já registrada nos últimos 60s (evitada duplicidade).',
            );
          }
          return false;
        }
      }

      try {
        if (NotificationModule?.saveManualTransaction) {
          const saved = await NotificationModule.saveManualTransaction({
            ...newTx,
            userId: currentUserId,
          });
          if (saved === false) {
            throw new Error('Insert SQLite retornou falso.');
          }
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Erro desconhecido no SQLite';
        console.error('[FinanceContext] Falha ao salvar transação capturada no SQLite:', err);
        if (logId && logId > 0) {
          await updateNotificationLogStatus(
            logId,
            'DB_WRITE_FAILED',
            `Falha ao gravar no SQLite: ${errMsg}`,
          );
        }
        return false;
      }

      if (!transactionsRef.current.some(item => item.id === newTx.id)) {
        transactionsRef.current = [newTx, ...transactionsRef.current];
      }

      setTransactions(prev => {
        if (prev.some(item => item.id === newTx.id)) {
          return prev;
        }
        const updated = [newTx, ...prev];
        setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
        return updated;
      });

      if (logId && logId > 0) {
        const sign = newTx.type === 'INCOME' ? '+' : '-';
        const summary = `${sign}R$ ${newTx.amount.toFixed(2).replace('.', ',')} • ${newTx.bankName} • ${newTx.paymentMethod || 'PIX'}`;
        await updateNotificationLogStatus(
          logId,
          'PARSED_TRANSACTION',
          `Transação registrada: ${newTx.title}`,
          summary,
        );
      }

      await pushToCloud([mapToDbTransaction(newTx, currentUserId)]);

      if (isCaptureNotificationEnabledRef.current) {
        const formattedAmount = newTx.amount.toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        });
        const notifTitle =
          newTx.type === 'INCOME'
            ? 'SyncPay • Receita Registrada 💰'
            : 'SyncPay • Despesa Registrada 💳';
        const notifMsg =
          newTx.type === 'INCOME'
            ? `${newTx.title}: +${formattedAmount} (${newTx.bankName}) registrado!`
            : `${newTx.title}: ${formattedAmount} (${newTx.bankName}) registrado com sucesso.`;

        postLocalNotification(notifTitle, notifMsg);
      }

      return true;
    },
    [currentUserId, pushToCloud],
  );

  const drainPendingNotifications = useCallback(async (): Promise<number> => {
    if (!currentUserId) return 0;

    if (isDrainingQueueRef.current) {
      hasPendingDrainRef.current = true;
      return 0;
    }

    isDrainingQueueRef.current = true;
    let totalCreated = 0;

    try {
      // Garante que transactionsRef já tenha o histórico local antes de checar duplicidades em cold start
      if (transactionsRef.current.length === 0 && NotificationModule?.getStoredTransactions) {
        try {
          const existingStored: Transaction[] = await NotificationModule.getStoredTransactions(currentUserId);
          if (Array.isArray(existingStored) && existingStored.length > 0) {
            transactionsRef.current = existingStored;
          }
        } catch {
          // ignore
        }
      }

      do {
        hasPendingDrainRef.current = false;
        const pending = await getPendingNotifications();
        if (pending.length === 0) {
          break;
        }

        const processedIds: number[] = [];

        for (const item of pending) {
          const diag = parseNotificationDetailed(
            item.packageName,
            item.title,
            item.text,
          );

          if (!diag.transaction) {
            if (item.logId && item.logId > 0) {
              await updateNotificationLogStatus(item.logId, diag.status, diag.reason);
            }
            processedIds.push(item.id);
            continue;
          }

          const captured = buildCapturedTransactionFromParsed(
            currentUserId,
            diag.transaction,
            item.postTime,
          );
          const isSimulated = Boolean(item.notificationKey?.startsWith('sim-'));
          const ok = await persistAndDispatchCapturedTransaction(captured, item.logId, {
            isSimulated,
          });
          if (ok) {
            totalCreated += 1;
          }
          processedIds.push(item.id);
        }

        if (processedIds.length > 0) {
          await markPendingNotificationsProcessed(processedIds);
        }
      } while (hasPendingDrainRef.current);

      await refreshListenerStatus();
    } catch (err) {
      console.error('[FinanceContext] Erro ao processar fila de notificações:', err);
    } finally {
      isDrainingQueueRef.current = false;
    }

    return totalCreated;
  }, [currentUserId, persistAndDispatchCapturedTransaction, refreshListenerStatus]);

  const loadStoredData = useCallback(async () => {
    if (!currentUserId) return;

    try {
      // 1. Drena notificações bancárias capturadas enquanto o app estava em background/fechado
      await drainPendingNotifications();

      // 2. Reenvia quaisquer transações locais pendentes de sincronização antes de puxar a nuvem
      await forceSyncPendingTransactions();

      let localList: Transaction[] = [];
      let storedBudgets: Record<string, number> = {};

      if (NotificationModule?.getStoredTransactions) {
        const stored: Transaction[] = await NotificationModule.getStoredTransactions(currentUserId);
        if (stored && Array.isArray(stored)) {
          localList = stored;
        }
      }

      if (NotificationModule?.getStoredBudgets) {
        try {
          storedBudgets = await NotificationModule.getStoredBudgets(currentUserId);
        } catch (budgetError) {
          console.log('Sem budgets salvos ainda:', budgetError);
        }
      }

      // Sincroniza orçamentos remotos do Supabase se online
      try {
        const remoteBudgets = await syncService.pullBudgets(currentUserId);
        if (remoteBudgets.length > 0) {
          for (const b of remoteBudgets) {
            if (storedBudgets[b.category_id] === undefined) {
              storedBudgets[b.category_id] = b.limit_amount;
              await NotificationModule?.saveCategoryBudget?.(b.category_id, b.limit_amount, currentUserId);
            }
          }
        }
      } catch {
        // Modo offline
      }

      // Sincroniza registros remotos do Supabase (pull)
      try {
        const remoteDbList = await syncService.pullTransactions(currentUserId);
        if (remoteDbList.length > 0) {
          const byId = new Map<string, Transaction>();
          localList.forEach(item => byId.set(item.id, item));

          for (const remoteItem of remoteDbList) {
            if (remoteItem.is_deleted) {
              byId.delete(remoteItem.id);
              await NotificationModule?.deleteTransaction?.(remoteItem.id, currentUserId);
            } else if (!byId.has(remoteItem.id)) {
              const converted = fromRemoteDbTransaction(remoteItem);
              byId.set(converted.id, converted);
              await NotificationModule?.saveManualTransaction?.({
                ...converted,
                userId: currentUserId,
              });
              await NotificationModule?.markTransactionsSynced?.([converted.id], currentUserId);
            }
          }

          localList = Array.from(byId.values()).sort((a, b) => b.timestamp - a.timestamp);
        }
      } catch {
        // Modo offline: mantém os dados do SQLite local
      }

      setTransactions(localList);
      setCategories(prevCats => {
        const withBudgets = prevCats.map(cat => ({
          ...cat,
          budgetLimit:
            storedBudgets && storedBudgets[cat.id] !== undefined
              ? storedBudgets[cat.id]
              : cat.budgetLimit,
        }));
        return recalculateCategoryExpenses(localList, withBudgets);
      });

      await loadStoredAccounts();
    } catch (e) {
      console.error('Erro ao ler SQLite nativo:', e);
    }
  }, [currentUserId, loadStoredAccounts, drainPendingNotifications, forceSyncPendingTransactions]);

  useEffect(() => {
    loadAndSyncMonitoredBanks(user?.role === 'admin');
  }, [user?.role]);

  useEffect(() => {
    checkPermission();
    loadStoredData();

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        checkPermission();
        loadStoredData();
      }
    });
    return () => sub.remove();
  }, [checkPermission, loadStoredData]);

  // Escuta transações em tempo real do Supabase Realtime
  useEffect(() => {
    if (!currentUserId || currentUserId === 'default_user') {
      return undefined;
    }

    const unsubscribe = syncService.subscribeToChanges(currentUserId, () => {
      loadStoredData();
    });

    return () => {
      unsubscribe();
    };
  }, [currentUserId, loadStoredData]);

  const addManualTransaction = useCallback(
    (data: NewTransactionInput) => {
      const now = data.timestamp || Date.now();
      const instCount = Math.max(1, Math.round(data.installmentCount || 1));

      if (instCount > 1) {
        const groupId = generateUuid();
        const firstDateTs = data.firstInstallmentTimestamp || now;
        const generated = buildInstallmentTransactions({
          groupId,
          userId: currentUserId,
          accountId: data.accountId,
          title: data.title.trim() || (data.type === 'EXPENSE' ? 'Compra Parcelada' : 'Receita Parcelada'),
          totalAmount: data.amount,
          installmentCount: instCount,
          firstDateTimestamp: firstDateTs,
          type: data.type,
          category: data.category,
          bankName: data.bankName,
          paymentMethod: data.paymentMethod || 'CREDIT',
          note: data.note,
          isBusiness: Boolean(data.isBusiness),
          generateId: generateUuid,
        });

        generated.forEach(tx => {
          NotificationModule?.saveManualTransaction?.(tx);
        });

        if (currentUserId) {
          pushToCloud(generated.map(tx => mapToDbTransaction(tx, currentUserId)));
        }

        setTransactions(prev => {
          const updated = [...generated, ...prev].sort((a, b) => b.timestamp - a.timestamp);
          setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
          return updated;
        });
        return;
      }

      const newTx: Transaction = {
        id: generateUuid(),
        userId: currentUserId,
        accountId: data.accountId,
        account_id: data.accountId,
        title: data.title.trim() || (data.type === 'EXPENSE' ? 'Despesa Manual' : 'Receita Manual'),
        amount: data.amount,
        type: data.type,
        paymentMethod: data.paymentMethod || 'PIX',
        category: data.category,
        bankName: data.bankName,
        note: data.note,
        isBusiness: Boolean(data.isBusiness),
        timestamp: now,
        timeFormatted: new Date(now).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        dateFormatted: new Date(now).toLocaleDateString('pt-BR'),
        dateGroup: 'TODAY',
      };

      NotificationModule?.saveManualTransaction?.(newTx);

      if (currentUserId) {
        pushToCloud([mapToDbTransaction(newTx, currentUserId)]);
      }

      setTransactions(prev => {
        const updated = [newTx, ...prev].sort((a, b) => b.timestamp - a.timestamp);
        setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
        return updated;
      });
    },
    [currentUserId, pushToCloud],
  );

  const convertTransactionToInstallments = useCallback(
    async (
      tx: Transaction,
      installmentCount: number,
      firstInstallmentTimestamp?: number,
    ) => {
      const count = Math.max(2, Math.min(60, Math.round(installmentCount)));
      const groupId = tx.installmentGroupId || generateUuid();
      const totalAmount =
        tx.installmentTotalAmount && tx.installmentTotalAmount > 0
          ? tx.installmentTotalAmount
          : tx.amount;
      const firstDateTs = firstInstallmentTimestamp || tx.timestamp;
      const baseTitle = stripInstallmentSuffix(tx.title) || 'Compra Parcelada';

      const generated = buildInstallmentTransactions({
        groupId,
        userId: currentUserId,
        accountId: tx.accountId || tx.account_id,
        title: baseTitle,
        totalAmount,
        installmentCount: count,
        firstDateTimestamp: firstDateTs,
        type: tx.type,
        category: tx.category,
        bankName: tx.bankName,
        paymentMethod: tx.paymentMethod || 'CREDIT',
        note: tx.note,
        isBusiness: Boolean(tx.isBusiness),
        generateId: generateUuid,
      });

      // Reaproveita o ID da transação original na 1ª parcela
      const [firstInst, ...restInst] = generated;
      const updatedFirst: Transaction = {
        ...firstInst,
        id: tx.id,
      };
      const allInstallments = [updatedFirst, ...restInst];

      // Remove eventuais outras parcelas antigas do grupo antes de regravar
      const oldSiblings = transactions.filter(
        item => item.installmentGroupId === groupId && item.id !== tx.id,
      );
      for (const oldItem of oldSiblings) {
        try {
          await NotificationModule?.deleteTransaction?.(oldItem.id, currentUserId);
        } catch {
          // ignore
        }
      }

      for (const item of allInstallments) {
        try {
          await NotificationModule?.saveManualTransaction?.({
            ...item,
            userId: currentUserId,
          });
        } catch (err) {
          console.error('Erro ao salvar parcela no SQLite:', err);
        }
      }

      if (currentUserId) {
        const dbPayload: DbTransaction[] = [
          ...oldSiblings.map(oldItem => mapToDbTransaction(oldItem, currentUserId, true)),
          ...allInstallments.map(item => mapToDbTransaction(item, currentUserId, false)),
        ];
        await pushToCloud(dbPayload);
      }

      setTransactions(prev => {
        const filtered = prev.filter(
          item => item.id !== tx.id && (!tx.installmentGroupId || item.installmentGroupId !== groupId),
        );
        const updated = [...allInstallments, ...filtered].sort((a, b) => b.timestamp - a.timestamp);
        setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
        return updated;
      });
    },
    [currentUserId, transactions, pushToCloud],
  );

  const deleteInstallmentGroup = useCallback(
    async (groupId: string) => {
      if (!groupId) return;
      const targets = transactions.filter(t => t.installmentGroupId === groupId);

      try {
        if (NotificationModule?.deleteInstallmentGroup) {
          await NotificationModule.deleteInstallmentGroup(groupId, currentUserId);
        } else if (NotificationModule?.deleteTransaction) {
          for (const item of targets) {
            await NotificationModule.deleteTransaction(item.id, currentUserId);
          }
        }
      } catch (e) {
        console.error('Erro ao excluir grupo de parcelas no SQLite:', e);
      }

      if (currentUserId && targets.length > 0) {
        await pushToCloud(targets.map(item => mapToDbTransaction(item, currentUserId, true)));
      }

      setTransactions(prev => {
        const updated = prev.filter(t => t.installmentGroupId !== groupId);
        setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
        return updated;
      });
    },
    [currentUserId, transactions, pushToCloud],
  );

  const updateCategoryBudget = useCallback(
    async (categoryId: CategoryId, newLimit: number) => {
      try {
        if (NotificationModule?.saveCategoryBudget) {
          await NotificationModule.saveCategoryBudget(categoryId, newLimit, currentUserId);
        }
      } catch (err) {
        console.error('Erro salvando meta nativa no SQLite:', err);
      }

      setCategories(prev =>
        prev.map(cat => (cat.id === categoryId ? { ...cat, budgetLimit: newLimit } : cat)),
      );

      if (currentUserId && currentUserId !== 'default_user') {
        try {
          await syncService.pushBudgets(
            [
              {
                user_id: currentUserId,
                category_id: categoryId,
                limit_amount: newLimit,
                updated_at: new Date().toISOString(),
              },
            ],
            currentUserId,
          );
        } catch (syncErr) {
          console.log('[SyncEngine] Falha ao sincronizar budget:', syncErr);
        }
      }
    },
    [currentUserId],
  );

  const getMonthlyExpensesByCategory = useCallback((): Record<CategoryId, number> => {
    return calculateCurrentMonthExpensesByCategory(transactions);
  }, [transactions]);

  const deleteTransaction = useCallback(
    async (id: string) => {
      try {
        if (NotificationModule?.deleteTransaction) {
          await NotificationModule.deleteTransaction(id, currentUserId);
        }
      } catch (e) {
        console.error('Erro ao deletar transação no SQLite nativo:', e);
      }

      if (currentUserId) {
        const toDelete = transactions.find(t => t.id === id);
        if (toDelete) {
          pushToCloud([mapToDbTransaction(toDelete, currentUserId, true)]);
        }
      }

      setTransactions(prev => {
        const updated = prev.filter(t => t.id !== id);
        setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
        return updated;
      });
    },
    [currentUserId, transactions, pushToCloud],
  );

  const updateTransaction = useCallback(
    async (updatedTx: Transaction) => {
      try {
        if (NotificationModule?.saveManualTransaction) {
          await NotificationModule.saveManualTransaction({ ...updatedTx, userId: currentUserId });
        }
      } catch (e) {
        console.error('Erro ao atualizar transação no SQLite nativo:', e);
      }

      if (currentUserId) {
        pushToCloud([mapToDbTransaction(updatedTx, currentUserId)]);
      }

      setTransactions(prev => {
        const updated = prev.map(t => (t.id === updatedTx.id ? updatedTx : t));
        setCategories(currentCats => recalculateCategoryExpenses(updated, currentCats));
        return updated;
      });
    },
    [currentUserId, pushToCloud],
  );

  useEffect(() => {
    if (!currentUserId) {
      return undefined;
    }

    return subscribeToRawNotificationEvents(payload => {
      if (typeof payload.queueId === 'number' && payload.queueId > 0) {
        void drainPendingNotifications();
        return;
      }

      const diag = parseNotificationDetailed(
        payload.packageName,
        payload.title,
        payload.text,
      );
      if (!diag.transaction) {
        return;
      }

      const captured = buildCapturedTransactionFromParsed(
        currentUserId,
        diag.transaction,
        payload.postTime,
      );
      void persistAndDispatchCapturedTransaction(captured, payload.logId);
    });
  }, [currentUserId, drainPendingNotifications, persistAndDispatchCapturedTransaction]);

  // Movimentações realizadas até a competência atual (parcelas futuras não distorcem saldo atual)
  const realizedTransactions = useMemo(
    () => transactions.filter(t => !isFutureInstallment(t)),
    [transactions],
  );

  const totalIncome = realizedTransactions
    .filter(t => t.type === 'INCOME')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const totalExpenses = realizedTransactions
    .filter(t => t.type === 'EXPENSE')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const futureInstallmentsTotal = useMemo(
    () =>
      transactions
        .filter(t => t.type === 'EXPENSE' && isFutureInstallment(t))
        .reduce((acc, curr) => acc + curr.amount, 0),
    [transactions],
  );

  const totalBalance = totalIncome - totalExpenses;
  const totalLimit = categories.reduce((acc, c) => acc + c.budgetLimit, 0);
  const totalSpent = categories.reduce((acc, c) => acc + c.spent, 0);
  const remaining = Math.max(0, totalLimit - totalSpent);
  const percentage = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;

  const monthlyBudget = useMemo(
    () => ({
      limit: totalLimit,
      spent: totalSpent,
      remaining,
      percentage,
    }),
    [totalLimit, totalSpent, remaining, percentage],
  );

  const installmentPlans = useMemo(
    () => summarizeInstallmentPlans(transactions),
    [transactions],
  );

  const appAlerts = useMemo(
    () =>
      evaluateAppAlerts({
        transactions,
        categories,
        monthlyBudget,
        preferences: notificationPreferences,
        dismissedIds: dismissedAlertIds,
      }),
    [transactions, categories, monthlyBudget, notificationPreferences, dismissedAlertIds],
  );

  const unreadAlertsCount = appAlerts.length;

  const dismissAlert = useCallback(
    async (alertId: string) => {
      const next = Array.from(new Set([...dismissedAlertIds, alertId])).slice(-200);
      setDismissedAlertIds(next);
      const dismissedKey = `@SyncPay:dismissed_alerts_${currentUserId || 'guest'}`;
      await AsyncStorage.setItem(dismissedKey, JSON.stringify(next)).catch(() => {});
    },
    [dismissedAlertIds, currentUserId],
  );

  const dismissAllAlerts = useCallback(async () => {
    const ids = appAlerts.map(a => a.id);
    if (ids.length === 0) return;
    const next = Array.from(new Set([...dismissedAlertIds, ...ids])).slice(-200);
    setDismissedAlertIds(next);
    const dismissedKey = `@SyncPay:dismissed_alerts_${currentUserId || 'guest'}`;
    await AsyncStorage.setItem(dismissedKey, JSON.stringify(next)).catch(() => {});
  }, [appAlerts, dismissedAlertIds, currentUserId]);

  const restoreDismissedAlerts = useCallback(async () => {
    setDismissedAlertIds([]);
    const dismissedKey = `@SyncPay:dismissed_alerts_${currentUserId || 'guest'}`;
    await AsyncStorage.removeItem(dismissedKey).catch(() => {});
  }, [currentUserId]);

  useEffect(() => {
    if (!alertsHydrated || !notificationPreferences.local_push_enabled || appAlerts.length === 0) {
      return;
    }

    const unpushed = appAlerts.filter(alert => !pushedAlertIdsRef.current.has(alert.id));
    if (unpushed.length === 0) {
      return;
    }

    const toPush = unpushed.slice(0, 2);
    toPush.forEach(alert => {
      pushedAlertIdsRef.current.add(alert.id);
      void postLocalNotification(alert.title, alert.message);
    });

    const pushedKey = `@SyncPay:pushed_alerts_${currentUserId || 'guest'}`;
    const serialized = JSON.stringify(Array.from(pushedAlertIdsRef.current).slice(-200));
    AsyncStorage.setItem(pushedKey, serialized).catch(() => {});
  }, [alertsHydrated, appAlerts, notificationPreferences.local_push_enabled, currentUserId]);

  const weeklyData = useMemo<DaySpending[]>(() => {
    const now = new Date();
    const currentDay = now.getDay();
    const diffToMonday = currentDay === 0 ? -6 : 1 - currentDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMonday);
    monday.setHours(0, 0, 0, 0);

    const daysName = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
    const shorts = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

    const slots = daysName.map((dayName, idx) => {
      const slotDate = new Date(monday);
      slotDate.setDate(monday.getDate() + idx);
      const start = slotDate.getTime();
      const end = start + 86400000;
      const isToday = now.toDateString() === slotDate.toDateString();

      const dayTotal = transactions
        .filter(t => t.type === 'EXPENSE' && t.timestamp >= start && t.timestamp < end)
        .reduce((acc, t) => acc + t.amount, 0);

      return {
        dayName,
        short: shorts[idx],
        amount: dayTotal,
        isToday,
      };
    });

    const maxAmount = Math.max(...slots.map(s => s.amount), 0);
    const totalWeek = slots.reduce((acc, s) => acc + s.amount, 0);

    return slots.map(s => ({
      dayName: s.dayName,
      short: s.short,
      amount: s.amount,
      isToday: s.isToday,
      isPeak: maxAmount > 0 && s.amount === maxAmount,
      height: maxAmount > 0 ? Math.max(8, Math.round((s.amount / maxAmount) * 60)) : 8,
      percentage: totalWeek > 0 ? Math.round((s.amount / totalWeek) * 100) : 0,
    }));
  }, [transactions]);

  const monthlyHistory = useMemo<MonthSpending[]>(() => {
    const now = new Date();
    const list: MonthSpending[] = [];
    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
    ];
    const monthShorts = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = d.getMonth();
      const start = new Date(year, month, 1, 0, 0, 0).getTime();
      const end = new Date(year, month + 1, 1, 0, 0, 0).getTime();

      const inc = transactions
        .filter(t => t.type === 'INCOME' && t.timestamp >= start && t.timestamp < end)
        .reduce((acc, t) => acc + t.amount, 0);

      const exp = transactions
        .filter(t => t.type === 'EXPENSE' && t.timestamp >= start && t.timestamp < end)
        .reduce((acc, t) => acc + t.amount, 0);

      list.push({
        monthKey: `${year}-${month}`,
        monthName: monthNames[month],
        short: monthShorts[month],
        income: inc,
        expense: exp,
        balance: inc - exp,
      });
    }

    return list;
  }, [transactions]);

  const bankSummaries = useMemo<BankSpendingSummary[]>(() => {
    const map = new Map<string, { spent: number; income: number; count: number; catCounts: Record<string, number> }>();

    realizedTransactions.forEach(tx => {
      const current = map.get(tx.bankName) || { spent: 0, income: 0, count: 0, catCounts: {} };
      if (tx.type === 'EXPENSE') {
        current.spent += tx.amount;
        current.catCounts[tx.category] = (current.catCounts[tx.category] || 0) + tx.amount;
      } else {
        current.income += tx.amount;
      }
      current.count += 1;
      map.set(tx.bankName, current);
    });

    const categoryMeta: Record<CategoryId, { name: string; color: string }> = {
      food: { name: 'Alimentação', color: Colors.catFood },
      transport: { name: 'Transporte', color: Colors.catTransport },
      entertainment: { name: 'Lazer', color: Colors.catEntertainment },
      bills: { name: 'Contas Fixas', color: Colors.catBills },
      shopping: { name: 'Compras', color: Colors.catShopping },
      salary: { name: 'Salário/Renda', color: Colors.catIncome },
      others: { name: 'Diversos', color: Colors.textSecondary },
    };

    return Array.from(map.entries())
      .map(([bankName, stats]) => {
        let topCatId: CategoryId = 'others';
        let maxVal = -1;
        Object.entries(stats.catCounts).forEach(([catId, val]) => {
          if (val > maxVal) {
            maxVal = val;
            topCatId = catId as CategoryId;
          }
        });

        const breakdown: BankCategoryExpense[] = Object.entries(stats.catCounts)
          .filter(([_, val]) => val > 0)
          .map(([catId, val]) => {
            const id = catId as CategoryId;
            const pct = stats.spent > 0 ? Math.round((val / stats.spent) * 100) : 0;
            return {
              categoryId: id,
              categoryName: categoryMeta[id]?.name || 'Diversos',
              color: categoryMeta[id]?.color || Colors.textSecondary,
              amount: val,
              percentage: pct,
            };
          })
          .sort((a, b) => b.amount - a.amount);

        return {
          bankName,
          totalSpent: stats.spent,
          totalReceived: stats.income,
          transactionCount: stats.count,
          topCategoryName: categoryMeta[topCatId]?.name || 'Diversos',
          categoryBreakdown: breakdown,
        };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [realizedTransactions]);

  return (
    <FinanceContext.Provider
      value={{
        hasPermission,
        isServiceConnected,
        listenerStatus,
        lastSyncError,
        requestPermission,
        refreshListenerStatus,
        drainPendingNotifications,
        forceSyncPendingTransactions,
        totalBalance,
        totalIncome,
        totalExpenses,
        futureInstallmentsTotal,
        transactions,
        accounts,
        categories,
        bankSummaries,
        weeklyData,
        monthlyHistory,
        monthlyBudget,
        installmentPlans,
        notificationPreferences,
        updateNotificationPreferences,
        appAlerts,
        unreadAlertsCount,
        dismissAlert,
        dismissAllAlerts,
        restoreDismissedAlerts,
        addManualTransaction,
        convertTransactionToInstallments,
        deleteInstallmentGroup,
        updateCategoryBudget,
        getMonthlyExpensesByCategory,
        deleteTransaction,
        updateTransaction,
        addAccount,
        updateAccount,
        deleteAccount,
        loadStoredAccounts,
        isCaptureNotificationEnabled,
        setCaptureNotificationEnabled,
      }}>
      {children}
    </FinanceContext.Provider>
  );
};

export const useFinance = () => useContext(FinanceContext);
