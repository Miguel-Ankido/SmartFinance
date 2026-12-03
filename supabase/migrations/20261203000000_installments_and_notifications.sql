-- ============================================================================
-- Migration: Parcelamento de Compras e Preferências de Notificações / Alertas
-- ============================================================================

alter table public.transactions add column if not exists installment_group_id uuid;
alter table public.transactions add column if not exists installment_number integer;
alter table public.transactions add column if not exists installment_total integer;
alter table public.transactions add column if not exists installment_total_amount numeric(14, 2);

alter table public.transactions drop constraint if exists transactions_installment_number_check;
alter table public.transactions
  add constraint transactions_installment_number_check
  check (installment_number is null or installment_number >= 1);

alter table public.transactions drop constraint if exists transactions_installment_total_check;
alter table public.transactions
  add constraint transactions_installment_total_check
  check (installment_total is null or installment_total >= 1);

alter table public.transactions drop constraint if exists transactions_installment_total_amount_check;
alter table public.transactions
  add constraint transactions_installment_total_amount_check
  check (installment_total_amount is null or installment_total_amount >= 0);

create index if not exists idx_transactions_installment_group
  on public.transactions(user_id, installment_group_id);

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alert_installments_enabled boolean not null default true,
  alert_limit_enabled boolean not null default true,
  limit_alert_threshold integer not null default 80 check (limit_alert_threshold between 50 and 100),
  local_push_enabled boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.notification_preferences enable row level security;

drop policy if exists "notification_preferences_select_own" on public.notification_preferences;
create policy "notification_preferences_select_own"
  on public.notification_preferences for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "notification_preferences_insert_own" on public.notification_preferences;
create policy "notification_preferences_insert_own"
  on public.notification_preferences for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "notification_preferences_update_own" on public.notification_preferences;
create policy "notification_preferences_update_own"
  on public.notification_preferences for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "notification_preferences_delete_own" on public.notification_preferences;
create policy "notification_preferences_delete_own"
  on public.notification_preferences for delete
  to authenticated
  using (auth.uid() = user_id);

do $$
begin
  alter publication supabase_realtime add table public.notification_preferences;
exception when duplicate_object then null;
end $$;
