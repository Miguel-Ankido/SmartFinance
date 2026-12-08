import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  PLAN_CONFIG,
  canPlanUseFeature,
  isPlanExpired,
  normalizePlanSource,
  normalizePlanTier,
  resolveEffectivePlan,
  type PlanFeatureKey,
  type PlanSource,
  type PlanTier,
} from '../lib/plans';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { useAuth } from './AuthContext';

export interface UserSubscriptionRecord {
  userId: string;
  planTier: PlanTier;
  planSource: PlanSource;
  planExpiresAt: string | null;
  grantedNote: string | null;
  updatedAt: string | null;
}

interface CachedSubscriptionPayload {
  userId: string;
  subscription: UserSubscriptionRecord | null;
  inAdminUsersTable: boolean;
  cachedAt: number;
}

export interface SubscriptionContextValue {
  subscription: UserSubscriptionRecord | null;
  effectivePlan: PlanTier;
  isExpired: boolean;
  isAdmin: boolean;
  isAdminInTable: boolean;
  isLoading: boolean;
  isOfflineFallback: boolean;
  error: string | null;
  walletLimit: number | null;
  historyDaysLimit: number | null;
  isProOrAbove: boolean;
  isUltra: boolean;
  canUse: (feature: PlanFeatureKey) => boolean;
  refreshSubscription: () => Promise<void>;
}

const SUBSCRIPTION_CACHE_PREFIX = '@SyncPay:subscription_cache_';

function getCacheKey(userId: string): string {
  return `${SUBSCRIPTION_CACHE_PREFIX}${userId}`;
}

function parseSubscriptionRow(row: Record<string, unknown>, fallbackUserId: string): UserSubscriptionRecord {
  return {
    userId: typeof row.user_id === 'string' ? row.user_id : fallbackUserId,
    planTier: normalizePlanTier(row.plan_tier),
    planSource: normalizePlanSource(row.plan_source),
    planExpiresAt: typeof row.plan_expires_at === 'string' ? row.plan_expires_at : null,
    grantedNote: typeof row.granted_note === 'string' ? row.granted_note : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  };
}

function isMissingTableError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return lower.includes('does not exist') || lower.includes('could not find the table');
}

async function readCachedSubscription(userId: string): Promise<CachedSubscriptionPayload | null> {
  try {
    const raw = await AsyncStorage.getItem(getCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSubscriptionPayload>;
    if (parsed.userId !== userId) return null;

    const sub = parsed.subscription
      ? {
          userId: parsed.subscription.userId || userId,
          planTier: normalizePlanTier(parsed.subscription.planTier),
          planSource: normalizePlanSource(parsed.subscription.planSource),
          planExpiresAt:
            typeof parsed.subscription.planExpiresAt === 'string'
              ? parsed.subscription.planExpiresAt
              : null,
          grantedNote:
            typeof parsed.subscription.grantedNote === 'string'
              ? parsed.subscription.grantedNote
              : null,
          updatedAt:
            typeof parsed.subscription.updatedAt === 'string'
              ? parsed.subscription.updatedAt
              : null,
        }
      : null;

    return {
      userId,
      subscription: sub,
      inAdminUsersTable: parsed.inAdminUsersTable === true,
      cachedAt: typeof parsed.cachedAt === 'number' ? parsed.cachedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

async function writeCachedSubscription(payload: CachedSubscriptionPayload): Promise<void> {
  try {
    await AsyncStorage.setItem(getCacheKey(payload.userId), JSON.stringify(payload));
  } catch {
    // Falha silenciosa de escrita no cache local
  }
}

interface RemoteFetchResult {
  subSucceeded: boolean;
  adminSucceeded: boolean;
  subscription: UserSubscriptionRecord | null;
  inAdminUsersTable: boolean;
  error: string | null;
}

async function fetchRemoteSubscription(userId: string): Promise<RemoteFetchResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      subSucceeded: false,
      adminSucceeded: false,
      subscription: null,
      inAdminUsersTable: false,
      error: null,
    };
  }

  try {
    // Segurança: exclusivamente SELECT da própria linha (RLS), nunca UPDATE/INSERT pelo app
    const [subRes, adminRes] = await Promise.all([
      supabase
        .from('user_subscriptions')
        .select('user_id, plan_tier, plan_source, plan_expires_at, granted_note, updated_at')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('admin_users')
        .select('user_id, email')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    const subMissing = isMissingTableError(subRes.error?.message);
    const adminMissing = isMissingTableError(adminRes.error?.message);

    const subSucceeded = !subRes.error;
    const adminSucceeded = !adminRes.error;

    const subscription =
      subSucceeded && subRes.data
        ? parseSubscriptionRow(subRes.data as Record<string, unknown>, userId)
        : null;

    const inAdminUsersTable = Boolean(
      adminSucceeded && adminRes.data && (adminRes.data as { user_id?: string }).user_id === userId,
    );

    const error =
      subRes.error && !subMissing
        ? subRes.error.message
        : adminRes.error && !adminMissing && !subSucceeded
          ? adminRes.error.message
          : null;

    return {
      subSucceeded,
      adminSucceeded,
      subscription,
      inAdminUsersTable,
      error,
    };
  } catch (err: unknown) {
    return {
      subSucceeded: false,
      adminSucceeded: false,
      subscription: null,
      inAdminUsersTable: false,
      error: err instanceof Error ? err.message : 'Sem conexão para atualizar a assinatura.',
    };
  }
}

interface SubscriptionState {
  forUserId: string | null;
  subscription: UserSubscriptionRecord | null;
  inAdminUsersTable: boolean;
  isLoading: boolean;
  isOfflineFallback: boolean;
  error: string | null;
}

const INITIAL_STATE: SubscriptionState = {
  forUserId: null,
  subscription: null,
  inAdminUsersTable: false,
  isLoading: false,
  isOfflineFallback: false,
  error: null,
};

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [state, setState] = useState<SubscriptionState>(INITIAL_STATE);
  const [clockTick, setClockTick] = useState(0);
  const stateRef = useRef<SubscriptionState>(INITIAL_STATE);
  stateRef.current = state;

  const syncFromRemote = useCallback(async (targetUserId: string, preserveCachedOnError = true) => {
    const remote = await fetchRemoteSubscription(targetUserId);

    setState(prev => {
      const hasPrevForUser = prev.forUserId === targetUserId;
      const nextSubscription = remote.subSucceeded
        ? remote.subscription
        : preserveCachedOnError && hasPrevForUser
          ? prev.subscription
          : null;
      const nextAdmin = remote.adminSucceeded
        ? remote.inAdminUsersTable
        : preserveCachedOnError && hasPrevForUser
          ? prev.inAdminUsersTable
          : false;

      if (remote.subSucceeded || remote.adminSucceeded) {
        writeCachedSubscription({
          userId: targetUserId,
          subscription: nextSubscription,
          inAdminUsersTable: nextAdmin,
          cachedAt: Date.now(),
        }).catch(() => {});
      }

      return {
        forUserId: targetUserId,
        subscription: nextSubscription,
        inAdminUsersTable: nextAdmin,
        isLoading: false,
        isOfflineFallback: !remote.subSucceeded,
        error: remote.subSucceeded ? null : remote.error,
      };
    });
  }, []);

  const refreshSubscription = useCallback(async () => {
    if (!userId) return;
    setClockTick(t => t + 1);
    await syncFromRemote(userId, true);
  }, [userId, syncFromRemote]);

  // Hidratação offline-first + sincronização inicial + Supabase Realtime
  useEffect(() => {
    if (!userId) {
      setState(INITIAL_STATE);
      return undefined;
    }

    let isActive = true;

    const hydrateAndSync = async () => {
      // 1. Hidrata imediatamente do cache local para funcionar offline sem derrubar para Free
      const cached = await readCachedSubscription(userId);
      if (!isActive) return;

      if (cached) {
        setState({
          forUserId: userId,
          subscription: cached.subscription,
          inAdminUsersTable: cached.inAdminUsersTable,
          isLoading: false,
          isOfflineFallback: false,
          error: null,
        });
      } else {
        setState(prev => ({
          ...prev,
          forUserId: userId,
          isLoading: true,
          error: null,
        }));
      }

      // 2. Consulta o Supabase (SELECT apenas) e atualiza o cache se online
      const remote = await fetchRemoteSubscription(userId);
      if (!isActive) return;

      const resolvedSubscription = remote.subSucceeded
        ? remote.subscription
        : cached?.subscription ?? null;
      const resolvedAdmin = remote.adminSucceeded
        ? remote.inAdminUsersTable
        : cached?.inAdminUsersTable ?? false;

      if (remote.subSucceeded || remote.adminSucceeded) {
        await writeCachedSubscription({
          userId,
          subscription: resolvedSubscription,
          inAdminUsersTable: resolvedAdmin,
          cachedAt: Date.now(),
        });
      }

      if (!isActive) return;

      setState({
        forUserId: userId,
        subscription: resolvedSubscription,
        inAdminUsersTable: resolvedAdmin,
        isLoading: false,
        isOfflineFallback: !remote.subSucceeded,
        error: remote.subSucceeded ? null : remote.error,
      });
    };

    hydrateAndSync().catch(() => {});

    // 3. Realtime: reflete upgrades/cortesias feitos pelo /admin na web imediatamente
    const client = isSupabaseConfigured ? supabase : null;
    const channel = client
      ? client
          .channel(`syncpay_mobile_sub_${userId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'user_subscriptions',
              filter: `user_id=eq.${userId}`,
            },
            payload => {
              if (!isActive) return;

              if (payload.eventType === 'DELETE') {
                const nextAdmin =
                  stateRef.current.forUserId === userId
                    ? stateRef.current.inAdminUsersTable
                    : false;
                writeCachedSubscription({
                  userId,
                  subscription: null,
                  inAdminUsersTable: nextAdmin,
                  cachedAt: Date.now(),
                }).catch(() => {});
                setState({
                  forUserId: userId,
                  subscription: null,
                  inAdminUsersTable: nextAdmin,
                  isLoading: false,
                  isOfflineFallback: false,
                  error: null,
                });
                return;
              }

              if (payload.new && typeof payload.new === 'object') {
                const updatedSub = parseSubscriptionRow(
                  payload.new as Record<string, unknown>,
                  userId,
                );
                const nextAdmin =
                  stateRef.current.forUserId === userId
                    ? stateRef.current.inAdminUsersTable
                    : false;
                writeCachedSubscription({
                  userId,
                  subscription: updatedSub,
                  inAdminUsersTable: nextAdmin,
                  cachedAt: Date.now(),
                }).catch(() => {});
                setState({
                  forUserId: userId,
                  subscription: updatedSub,
                  inAdminUsersTable: nextAdmin,
                  isLoading: false,
                  isOfflineFallback: false,
                  error: null,
                });
                return;
              }

              syncFromRemote(userId, true).catch(() => {});
            },
          )
          .subscribe()
      : null;

    return () => {
      isActive = false;
      if (client && channel) {
        client.removeChannel(channel).catch(() => {});
      }
    };
  }, [userId, syncFromRemote]);

  // Re-sincroniza ao voltar para o primeiro plano (ex.: retorno do navegador ou reconexão)
  useEffect(() => {
    if (!userId) return undefined;

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        setClockTick(t => t + 1);
        syncFromRemote(userId, true).catch(() => {});
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      sub.remove();
    };
  }, [userId, syncFromRemote]);

  const activeSubscription =
    userId && state.forUserId === userId ? state.subscription : null;
  const isAdminInTable = Boolean(
    userId && state.forUserId === userId && state.inAdminUsersTable,
  );
  const isAdmin = isAdminInTable || user?.role === 'admin';

  const rawTier = activeSubscription?.planTier ?? 'free';
  const rawExpiresAt = activeSubscription?.planExpiresAt ?? null;

  const { isExpired, effectivePlan } = useMemo(() => {
    const now = new Date(Date.now() + clockTick * 0);
    return {
      isExpired: isPlanExpired(rawTier, rawExpiresAt, now),
      effectivePlan: resolveEffectivePlan(rawTier, rawExpiresAt, now),
    };
  }, [rawTier, rawExpiresAt, clockTick]);

  const planDef = PLAN_CONFIG[effectivePlan];

  const canUse = useCallback(
    (feature: PlanFeatureKey) => canPlanUseFeature(effectivePlan, feature),
    [effectivePlan],
  );

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      subscription: activeSubscription,
      effectivePlan,
      isExpired,
      isAdmin,
      isAdminInTable,
      isLoading: Boolean(userId) && state.isLoading,
      isOfflineFallback: Boolean(userId) && state.forUserId === userId && state.isOfflineFallback,
      error: userId && state.forUserId === userId ? state.error : null,
      walletLimit: planDef.walletLimit,
      historyDaysLimit: planDef.historyDaysLimit,
      isProOrAbove: effectivePlan === 'pro' || effectivePlan === 'ultra',
      isUltra: effectivePlan === 'ultra',
      canUse,
      refreshSubscription,
    }),
    [
      activeSubscription,
      effectivePlan,
      isExpired,
      isAdmin,
      isAdminInTable,
      userId,
      state.isLoading,
      state.forUserId,
      state.isOfflineFallback,
      state.error,
      planDef.walletLimit,
      planDef.historyDaysLimit,
      canUse,
      refreshSubscription,
    ],
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
};

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error('useSubscription deve ser usado dentro de SubscriptionProvider.');
  }
  return ctx;
}
