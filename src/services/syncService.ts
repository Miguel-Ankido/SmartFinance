import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type { Account, Budget, Transaction } from '../types/database';
import type { NotificationPreferences } from '../types/finance';

const BANK_PREFIX = '[bank=';
const INST_PREFIX = '[inst=';

export interface InstallmentDescriptionMeta {
  groupId: string;
  number: number;
  total: number;
  totalAmount?: number;
}

export function encodeBankDescription(
  bankName: string,
  note?: string,
  installment?: InstallmentDescriptionMeta,
): string {
  const cleanBank = (bankName || 'Manual').trim();
  const cleanNote = (note || '').trim();
  const parts: string[] = [];

  if (cleanBank) {
    parts.push(`${BANK_PREFIX}${cleanBank}]`);
  }
  if (
    installment &&
    installment.groupId &&
    installment.total > 1 &&
    installment.number >= 1
  ) {
    const totalAmtStr =
      installment.totalAmount && installment.totalAmount > 0
        ? `|${installment.totalAmount.toFixed(2)}`
        : '';
    parts.push(
      `${INST_PREFIX}${installment.groupId}|${installment.number}/${installment.total}${totalAmtStr}]`,
    );
  }
  if (cleanNote) {
    parts.push(cleanNote);
  }

  return parts.join('\n');
}

export function decodeBankDescription(description?: string): {
  bankName: string;
  note?: string;
  installment?: InstallmentDescriptionMeta;
} {
  if (!description) {
    return { bankName: 'Manual', note: undefined };
  }

  let bankName = 'Manual';
  let installment: InstallmentDescriptionMeta | undefined;
  const noteLines: string[] = [];

  const lines = description.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (i === 0 && trimmed.startsWith(BANK_PREFIX) && trimmed.endsWith(']')) {
      const inner = trimmed.slice(BANK_PREFIX.length, -1).trim();
      bankName = inner || 'Manual';
      continue;
    }

    if (trimmed.startsWith(INST_PREFIX) && trimmed.endsWith(']')) {
      const inner = trimmed.slice(INST_PREFIX.length, -1);
      const segments = inner.split('|');
      if (segments.length >= 2) {
        const [groupId, ratio, totalAmtRaw] = segments;
        const [numStr, totalStr] = ratio.split('/');
        const number = Number.parseInt(numStr, 10);
        const total = Number.parseInt(totalStr, 10);
        const totalAmount = totalAmtRaw ? Number.parseFloat(totalAmtRaw) : undefined;
        if (groupId && Number.isFinite(number) && Number.isFinite(total) && total > 1) {
          installment = {
            groupId,
            number,
            total,
            totalAmount:
              totalAmount && Number.isFinite(totalAmount) && totalAmount > 0
                ? totalAmount
                : undefined,
          };
          continue;
        }
      }
    }

    if (trimmed.length > 0 || noteLines.length > 0) {
      noteLines.push(line);
    }
  }

  const note = noteLines.join('\n').trim();
  return {
    bankName,
    note: note || undefined,
    installment,
  };
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function asPositiveInt(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : undefined;
}

function asPositiveNum(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = 'message' in err ? String((err as { message?: unknown }).message || '') : '';
  const lower = msg.toLowerCase();
  return (
    lower.includes('installment_') ||
    lower.includes('pgrst204') ||
    (lower.includes('column') && lower.includes('does not exist'))
  );
}

function toTransaction(value: unknown): Transaction | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const row = value as Record<string, unknown>;
  const amount = typeof row.amount === 'number' ? row.amount : Number(row.amount);
  const id = asString(row.id);
  const userId = asString(row.user_id);
  const date = asString(row.date);
  const updatedAt = asString(row.updated_at);
  const type = row.type;
  const paymentMethod = row.payment_method;

  if (
    !id ||
    !userId ||
    !Number.isFinite(amount) ||
    (type !== 'INCOME' && type !== 'EXPENSE') ||
    !['PIX', 'DEBIT', 'CREDIT', 'TRANSFER', 'CASH'].includes(String(paymentMethod)) ||
    !date ||
    !updatedAt
  ) {
    return null;
  }

  const decoded = decodeBankDescription(asString(row.description));

  return {
    id,
    user_id: userId,
    account_id: asString(row.account_id),
    category_id: asString(row.category_id),
    amount,
    type,
    payment_method: paymentMethod as Transaction['payment_method'],
    merchant: asString(row.merchant),
    description: asString(row.description),
    date,
    is_business: asBoolean(row.is_business),
    installment_group_id: asString(row.installment_group_id) ?? decoded.installment?.groupId,
    installment_number: asPositiveInt(row.installment_number) ?? decoded.installment?.number,
    installment_total: asPositiveInt(row.installment_total) ?? decoded.installment?.total,
    installment_total_amount:
      asPositiveNum(row.installment_total_amount) ?? decoded.installment?.totalAmount,
    synced_at: new Date().toISOString(),
    updated_at: updatedAt,
    is_deleted: asBoolean(row.is_deleted),
  };
}

function toAccount(value: unknown): Account | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const row = value as Record<string, unknown>;
  const id = asString(row.id);
  const userId = asString(row.user_id);
  const name = asString(row.name);
  const type = asString(row.type) as Account['type'];
  const updatedAt = asString(row.updated_at);
  const initialBalance =
    typeof row.initial_balance === 'number'
      ? row.initial_balance
      : Number(row.initial_balance || 0);

  if (!id || !userId || !name || !type || !updatedAt) {
    return null;
  }

  return {
    id,
    user_id: userId,
    name,
    type,
    color: asString(row.color),
    icon: asString(row.icon),
    initial_balance: Number.isFinite(initialBalance) ? initialBalance : 0,
    is_active: row.is_active !== false,
    synced_at: new Date().toISOString(),
    updated_at: updatedAt,
    is_deleted: asBoolean(row.is_deleted),
  };
}

export const syncService = {
  async pushAccounts(localAccounts: Account[], userId: string): Promise<string[]> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return [];
    }

    const pending = localAccounts.filter(
      account =>
        !account.synced_at ||
        new Date(account.updated_at) > new Date(account.synced_at),
    );

    if (pending.length === 0) {
      return [];
    }

    const payload = pending.map(account => ({
      id: account.id,
      user_id: userId,
      name: account.name,
      type: account.type,
      color: account.color ?? null,
      icon: account.icon ?? null,
      initial_balance: account.initial_balance,
      is_active: account.is_active,
      updated_at: account.updated_at,
      is_deleted: account.is_deleted,
    }));

    const { error } = await getSupabaseClient()
      .from('accounts')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      throw error;
    }

    return pending.map(account => account.id);
  },

  async pullAccounts(userId: string, lastSyncTimestamp?: string): Promise<Account[]> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return [];
    }

    let query = getSupabaseClient().from('accounts').select('*').eq('user_id', userId);
    if (lastSyncTimestamp) {
      query = query.gt('updated_at', lastSyncTimestamp);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) {
      if (error) {
        throw error;
      }
      return [];
    }

    return (data as unknown[])
      .map(toAccount)
      .filter((account): account is Account => account !== null);
  },

  async pushTransactions(localTransactions: Transaction[], userId: string): Promise<string[]> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return [];
    }

    const pending = localTransactions.filter(
      transaction =>
        !transaction.synced_at ||
        new Date(transaction.updated_at) > new Date(transaction.synced_at),
    );

    if (pending.length === 0) {
      return [];
    }

    const basePayload = pending.map(transaction => ({
      id: transaction.id,
      user_id: userId,
      account_id: transaction.account_id ?? null,
      category_id: transaction.category_id ?? null,
      amount: transaction.amount,
      type: transaction.type,
      payment_method: transaction.payment_method,
      merchant: transaction.merchant ?? null,
      description: transaction.description ?? null,
      date: transaction.date,
      is_business: transaction.is_business,
      updated_at: transaction.updated_at,
      is_deleted: transaction.is_deleted,
    }));

    const extendedPayload = pending.map((transaction, index) => ({
      ...basePayload[index],
      installment_group_id: transaction.installment_group_id ?? null,
      installment_number: transaction.installment_number ?? null,
      installment_total: transaction.installment_total ?? null,
      installment_total_amount: transaction.installment_total_amount ?? null,
    }));

    const { error } = await getSupabaseClient()
      .from('transactions')
      .upsert(extendedPayload, { onConflict: 'id' });

    if (error) {
      if (isMissingColumnError(error)) {
        const { error: fallbackError } = await getSupabaseClient()
          .from('transactions')
          .upsert(basePayload, { onConflict: 'id' });
        if (fallbackError) {
          throw fallbackError;
        }
        return pending.map(transaction => transaction.id);
      }
      throw error;
    }

    return pending.map(transaction => transaction.id);
  },

  async pullTransactions(userId: string, lastSyncTimestamp?: string): Promise<Transaction[]> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return [];
    }

    let query = getSupabaseClient().from('transactions').select('*').eq('user_id', userId);
    if (lastSyncTimestamp) {
      query = query.gt('updated_at', lastSyncTimestamp);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) {
      if (error) {
        throw error;
      }
      return [];
    }

    return (data as unknown[])
      .map(toTransaction)
      .filter((transaction): transaction is Transaction => transaction !== null);
  },

  async pushBudgets(budgets: Budget[], userId: string): Promise<boolean> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return false;
    }
    if (budgets.length === 0) return true;

    try {
      const payload = budgets.map(b => ({
        user_id: userId,
        category_id: b.category_id,
        limit_amount: b.limit_amount,
        updated_at: b.updated_at || new Date().toISOString(),
      }));

      const { error } = await getSupabaseClient()
        .from('budgets')
        .upsert(payload, { onConflict: 'user_id,category_id' });

      if (error) {
        console.warn('[SyncEngine] Falha ao sincronizar orçamentos no Supabase:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('[SyncEngine] Erro de rede ao sincronizar orçamentos:', e);
      return false;
    }
  },

  async pullBudgets(userId: string): Promise<Budget[]> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return [];
    }

    try {
      const { data, error } = await getSupabaseClient()
        .from('budgets')
        .select('*')
        .eq('user_id', userId);

      if (error || !Array.isArray(data)) {
        return [];
      }

      return data.map(row => ({
        user_id: String(row.user_id),
        category_id: String(row.category_id),
        limit_amount: Number(row.limit_amount) || 0,
        updated_at: String(row.updated_at),
      }));
    } catch (e) {
      console.warn('[SyncEngine] Erro de rede ao buscar orçamentos:', e);
      return [];
    }
  },

  async pullNotificationPreferences(userId: string): Promise<NotificationPreferences | null> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return null;
    }
    try {
      const { data, error } = await getSupabaseClient()
        .from('notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return {
        alert_installments_enabled: data.alert_installments_enabled !== false,
        alert_limit_enabled: data.alert_limit_enabled !== false,
        limit_alert_threshold:
          Number.isFinite(Number(data.limit_alert_threshold))
            ? Math.min(100, Math.max(50, Number(data.limit_alert_threshold)))
            : 80,
        local_push_enabled: data.local_push_enabled !== false,
        updated_at: typeof data.updated_at === 'string' ? data.updated_at : undefined,
      };
    } catch {
      return null;
    }
  },

  async pushNotificationPreferences(
    prefs: NotificationPreferences,
    userId: string,
  ): Promise<boolean> {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return false;
    }
    try {
      const { error } = await getSupabaseClient()
        .from('notification_preferences')
        .upsert(
          [
            {
              user_id: userId,
              alert_installments_enabled: prefs.alert_installments_enabled,
              alert_limit_enabled: prefs.alert_limit_enabled,
              limit_alert_threshold: Math.min(100, Math.max(50, prefs.limit_alert_threshold)),
              local_push_enabled: prefs.local_push_enabled,
              updated_at: prefs.updated_at || new Date().toISOString(),
            },
          ],
          { onConflict: 'user_id' },
        );
      return !error;
    } catch {
      return false;
    }
  },

  subscribeToChanges(userId: string, onRemoteChange: () => void): () => void {
    if (!isSupabaseConfigured || !userId || userId === 'default_user') {
      return () => undefined;
    }

    const client = getSupabaseClient();
    const channel = client
      .channel(`sync-transactions-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'transactions',
          filter: `user_id=eq.${userId}`,
        },
        onRemoteChange,
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  },
};
