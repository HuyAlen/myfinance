-- ============================================================================
-- MyFinance - Canonical Supabase Schema (DB-SSOT-1)
--
-- This file is the single clean-install source of truth for the CURRENT
-- MyFinance database contract. Historical/incremental SQL lives under
-- frontend/supabase/ and must not be treated as a second complete schema.
--
-- Bootstrap semantics:
--   * intended for a fresh Supabase project / disposable local database;
--   * deliberately does not pretend CREATE TABLE IF NOT EXISTS can migrate a
--     stale production table to this shape;
--   * existing databases must use reviewed forward migrations and the
--     read-only verification queries in supabase/schema-verification.sql.
--
-- Security baseline:
--   * no public read/write policies;
--   * finance rows are household-scoped through a stable owner user_id anchor;
--   * Finance Engine, Savings, and backup RPCs are SECURITY INVOKER; the
--     currently deployed Forex cash RPCs are SECURITY DEFINER with explicit
--     auth.uid()/ownership checks; all mutation RPCs are executable only by
--     authenticated users in this canonical baseline.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- --------------------------------------------------------------------------
-- Database enums. Values below are reconciled against the live DB-SSOT-1
-- enum verification output. transaction_type intentionally includes the
-- legacy/current persisted saving and investment values in addition to the
-- Finance Engine's income/expense/transfer mutation surface.
-- --------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE wallet_type AS ENUM ('cash', 'bank', 'ewallet', 'investment');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE category_type AS ENUM ('income', 'expense');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE transaction_type AS ENUM ('income', 'expense', 'transfer', 'saving', 'investment');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE recurrence_freq AS ENUM ('daily', 'weekly', 'monthly', 'yearly');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE investment_type AS ENUM ('stock', 'crypto', 'fund', 'gold', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- --------------------------------------------------------------------------
-- Core finance tables
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallets (
  id         text          NOT NULL,
  user_id    uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name       text          NOT NULL,
  type       wallet_type   NOT NULL DEFAULT 'cash',
  balance    numeric(15,2) NOT NULL DEFAULT 0,
  balance_revision bigint NOT NULL DEFAULT 0,
  currency   text          NOT NULL DEFAULT 'VND',
  created_at timestamptz   NOT NULL DEFAULT now(),
  updated_at timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT wallets_pkey PRIMARY KEY (id),
  -- Composite uniqueness lets transaction FKs enforce both wallet identity
  -- and same-user ownership instead of only checking a globally unique id.
  CONSTRAINT wallets_user_id_id_key UNIQUE (user_id, id),
  CONSTRAINT wallets_name_nonempty CHECK (trim(name) <> ''),
  CONSTRAINT wallets_balance_nn CHECK (balance >= 0)
);

CREATE TABLE IF NOT EXISTS public.categories (
  id                text          NOT NULL,
  user_id           uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name              text          NOT NULL,
  type              category_type NOT NULL,
  planning_group    text,
  financial_group   text,
  is_recurring      boolean       NOT NULL DEFAULT false,
  recurrence        text,
  default_amount    numeric(15,2),
  default_wallet_id text,
  next_run_date     date,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT categories_pkey PRIMARY KEY (id),
  CONSTRAINT categories_user_id_id_key UNIQUE (user_id, id),
  CONSTRAINT categories_name_nonempty CHECK (trim(name) <> ''),
  CONSTRAINT categories_planning_group_check CHECK (
    planning_group IS NULL OR planning_group IN ('income','fixed','variable','saving','investment')
  ),
  CONSTRAINT categories_financial_group_check CHECK (
    financial_group IS NULL OR financial_group IN ('income','needs','wants','saving')
  ),
  CONSTRAINT categories_default_amount_check CHECK (
    default_amount IS NULL OR default_amount > 0
  ),
  CONSTRAINT categories_recurrence_check CHECK (
    recurrence IS NULL OR recurrence IN ('daily','weekly','monthly','yearly')
  ),
  CONSTRAINT categories_default_wallet_fk
    FOREIGN KEY (default_wallet_id) REFERENCES public.wallets(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id                      text             NOT NULL,
  user_id                 uuid             NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type                    transaction_type NOT NULL,
  amount                  numeric(15,2)    NOT NULL,
  "categoryId"            text             NOT NULL DEFAULT '',
  "walletId"              text             NOT NULL,
  note                    text             NOT NULL DEFAULT '',
  date                    date             NOT NULL,
  "transferToWalletId"    text,
  "isRecurring"           boolean          NOT NULL DEFAULT false,
  recurrence              recurrence_freq,
  "nextRunDate"           date,
  transfer_fee            numeric,
  exchange_rate           numeric,
  transfer_reference      text,
  transfer_reference_type text,
  source_type             text,
  destination_type        text,
  created_at              timestamptz      NOT NULL DEFAULT now(),
  updated_at              timestamptz      NOT NULL DEFAULT now(),
  CONSTRAINT transactions_pkey PRIMARY KEY (id),
  CONSTRAINT transactions_wallet_id_fkey
    FOREIGN KEY (user_id, "walletId")
    REFERENCES public.wallets(user_id, id) ON DELETE RESTRICT,
  CONSTRAINT transactions_transfer_to_wallet_id_fkey
    FOREIGN KEY (user_id, "transferToWalletId")
    REFERENCES public.wallets(user_id, id) ON DELETE RESTRICT,
  CONSTRAINT transactions_amount_positive CHECK (amount > 0),
  CONSTRAINT transactions_recurring_needs_freq CHECK (
    "isRecurring" = false OR recurrence IS NOT NULL
  ),
  CONSTRAINT transactions_transfer_needs_dest CHECK (
    type <> 'transfer'
    OR transfer_reference_type IN ('saving','investment','debt')
    OR "transferToWalletId" IS NOT NULL
  ),
  CONSTRAINT transactions_transfer_wallets_differ CHECK (
    type <> 'transfer' OR "walletId" <> "transferToWalletId"
  )
);

CREATE TABLE IF NOT EXISTS public.debts (
  id                text          NOT NULL,
  user_id           uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name              text          NOT NULL,
  "totalAmount"     numeric(15,2) NOT NULL,
  "remainingAmount" numeric(15,2) NOT NULL DEFAULT 0,
  "interestRate"    numeric(5,2),
  "minimumPayment"  numeric(15,2),
  "dueDate"         date,
  "loanTermMonths"  smallint,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT debts_pkey PRIMARY KEY (id),
  CONSTRAINT debts_name_nonempty CHECK (trim(name) <> ''),
  CONSTRAINT debts_total_positive CHECK ("totalAmount" > 0),
  CONSTRAINT debts_remaining_nonneg CHECK ("remainingAmount" >= 0),
  CONSTRAINT debts_remaining_lte_total CHECK ("remainingAmount" <= "totalAmount"),
  CONSTRAINT debts_interest_nonneg CHECK ("interestRate" IS NULL OR "interestRate" >= 0),
  CONSTRAINT debts_minimum_payment_nonneg CHECK ("minimumPayment" IS NULL OR "minimumPayment" >= 0),
  CONSTRAINT debts_loan_term_positive CHECK ("loanTermMonths" IS NULL OR "loanTermMonths" > 0)
);

CREATE TABLE IF NOT EXISTS public.goals (
  id                  text          NOT NULL,
  user_id             uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name                text          NOT NULL,
  "targetAmount"      numeric(15,2) NOT NULL,
  "currentAmount"     numeric(15,2) NOT NULL DEFAULT 0,
  saving_category_ids text[]        NOT NULL DEFAULT '{}'::text[],
  created_at          timestamptz   NOT NULL DEFAULT now(),
  updated_at          timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT goals_pkey PRIMARY KEY (id),
  CONSTRAINT goals_name_nonempty CHECK (trim(name) <> ''),
  CONSTRAINT goals_target_positive CHECK ("targetAmount" > 0),
  CONSTRAINT goals_current_nonneg CHECK ("currentAmount" >= 0)
);

CREATE TABLE IF NOT EXISTS public.budgets (
  id                  text          NOT NULL,
  user_id             uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  "categoryId"        text          NOT NULL,
  month               text          NOT NULL,
  "limitAmount"       numeric(15,2) NOT NULL,
  "rolloverAmount"    numeric(15,2) NOT NULL DEFAULT 0,
  "warningThreshold"  numeric(5,2),
  "criticalThreshold" numeric(5,2),
  created_at          timestamptz   NOT NULL DEFAULT now(),
  updated_at          timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT budgets_pkey PRIMARY KEY (id),
  CONSTRAINT budgets_category_owner_fk FOREIGN KEY (user_id, "categoryId") REFERENCES public.categories(user_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT budgets_month_format CHECK (month ~ '^\d{4}-\d{2}$'),
  CONSTRAINT budgets_limit_positive CHECK ("limitAmount" > 0),
  CONSTRAINT budgets_rollover_nonneg CHECK ("rolloverAmount" >= 0),
  CONSTRAINT budgets_warning_range CHECK ("warningThreshold" IS NULL OR "warningThreshold" BETWEEN 0 AND 100),
  CONSTRAINT budgets_critical_range CHECK ("criticalThreshold" IS NULL OR "criticalThreshold" BETWEEN 0 AND 100),
  CONSTRAINT budgets_unique_category_month UNIQUE (user_id, "categoryId", month)
);

CREATE TABLE IF NOT EXISTS public.investments (
  id               text            NOT NULL,
  user_id          uuid            NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name             text            NOT NULL,
  type             investment_type NOT NULL,
  symbol           text,
  "investedAmount" numeric(15,2)   NOT NULL,
  "currentValue"   numeric(15,2)   NOT NULL DEFAULT 0,
  "purchaseDate"   date,
  notes            text,
  quantity         numeric(18,8),
  "averageCost"    numeric(15,2),
  "currentPrice"   numeric(15,2),
  created_at       timestamptz     NOT NULL DEFAULT now(),
  updated_at       timestamptz     NOT NULL DEFAULT now(),
  CONSTRAINT investments_pkey PRIMARY KEY (id),
  CONSTRAINT investments_name_nonempty CHECK (trim(name) <> ''),
  CONSTRAINT investments_invested_nonnegative CHECK ("investedAmount" >= 0),
  CONSTRAINT investments_value_nonneg CHECK ("currentValue" >= 0),
  CONSTRAINT investments_quantity_positive CHECK (quantity IS NULL OR quantity > 0),
  CONSTRAINT investments_avg_cost_nonneg CHECK ("averageCost" IS NULL OR "averageCost" >= 0),
  CONSTRAINT investments_price_nonneg CHECK ("currentPrice" IS NULL OR "currentPrice" >= 0)
);

-- --------------------------------------------------------------------------
-- Savings - UUID/type/balance/cardinality/default/FK facts below are now
-- reconciled against current live DB-SSOT-1 metadata. wallet_id and updated_at
-- are both present in the deployed table; the earlier apparent omission was
-- caused by a Supabase SQL Editor result cap, not an actual schema difference.
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.savings (
  id            uuid          NOT NULL DEFAULT gen_random_uuid(),
  user_id       uuid          DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name          text          NOT NULL,
  type          text          NOT NULL,
  balance       numeric       NOT NULL DEFAULT 0,
  wallet_id     text,
  interest_rate numeric,
  maturity_date date,
  notes         text,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT savings_pkey PRIMARY KEY (id),
  CONSTRAINT savings_type_check CHECK (
    type IN ('savings_account','term_deposit','certificate','emergency_fund')
  ),
  CONSTRAINT savings_balance_check CHECK (balance >= 0),
  CONSTRAINT savings_wallet_id_fkey
    FOREIGN KEY (wallet_id) REFERENCES public.wallets(id)
);

CREATE TABLE IF NOT EXISTS public.saving_transactions (
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  saving_id        uuid        NOT NULL REFERENCES public.savings(id) ON DELETE CASCADE,
  user_id          uuid        DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  type             text        NOT NULL,
  amount           numeric     NOT NULL,
  transaction_date date        NOT NULL DEFAULT CURRENT_DATE,
  note             text,
  wallet_id        text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT saving_transactions_pkey PRIMARY KEY (id),
  CONSTRAINT saving_transactions_type_check CHECK (
    type IN ('deposit','withdraw','interest','settlement')
  ),
  CONSTRAINT saving_transactions_amount_check CHECK (amount > 0),
  CONSTRAINT saving_transactions_wallet_id_fkey
    FOREIGN KEY (wallet_id) REFERENCES public.wallets(id)
);

-- --------------------------------------------------------------------------
-- Forex persistence. Column types/nullability/defaults below are reconciled
-- against the live DB-SSOT-1 metadata output. UUID identifiers are intentional.
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.forex_accounts (
  id             uuid        NOT NULL,
  user_id        uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name           text        NOT NULL,
  broker         text        NOT NULL,
  account_number text,
  currency       text        NOT NULL DEFAULT 'VND',
  status         text        NOT NULL DEFAULT 'active',
  opened_at      date,
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  current_equity numeric,
  CONSTRAINT forex_accounts_pkey PRIMARY KEY (id),
  CONSTRAINT forex_accounts_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT forex_accounts_status_check CHECK (status IN ('active','inactive','archived'))
);

CREATE TABLE IF NOT EXISTS public.forex_cash_transactions (
  id                uuid        NOT NULL,
  user_id           uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  forex_account_id  uuid        NOT NULL REFERENCES public.forex_accounts(id) ON DELETE CASCADE,
  type              text        NOT NULL,
  amount            numeric     NOT NULL,
  currency          text        NOT NULL DEFAULT 'VND',
  fee               numeric     NOT NULL DEFAULT 0,
  transaction_date  date        NOT NULL,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  wallet_id         text,
  transaction_time  time        NOT NULL DEFAULT LOCALTIME,
  transacted_at     timestamptz,
  CONSTRAINT forex_cash_transactions_pkey PRIMARY KEY (id),
  CONSTRAINT forex_cash_transactions_type_check CHECK (type IN ('deposit','withdrawal')),
  CONSTRAINT forex_cash_transactions_amount_check CHECK (amount > 0),
  CONSTRAINT forex_cash_transactions_fee_check CHECK (fee >= 0),
  CONSTRAINT forex_cash_transactions_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT forex_cash_transactions_wallet_id_fkey
    FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE RESTRICT
);

-- --------------------------------------------------------------------------
-- AI persistence used by the server-side AI agent.
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_user_settings (
  id                    uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id               uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider              text        NOT NULL DEFAULT 'local',
  api_key               text,
  encrypted_api_key     text,
  api_key_iv            text,
  api_key_auth_tag      text,
  api_key_hint          text,
  model                 text        NOT NULL DEFAULT 'gpt-4.1-mini',
  temperature           numeric     NOT NULL DEFAULT 0.2,
  max_tokens            integer     NOT NULL DEFAULT 4096,
  fallback_local        boolean     NOT NULL DEFAULT true,
  no_fabrication        boolean     NOT NULL DEFAULT true,
  send_finance_context  boolean     NOT NULL DEFAULT true,
  send_rule_insights    boolean     NOT NULL DEFAULT true,
  connection_status     text        NOT NULL DEFAULT 'not_tested',
  last_tested_at        timestamptz,
  last_test_latency_ms  integer,
  last_test_error       text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_user_settings_pkey PRIMARY KEY (id),
  CONSTRAINT ai_user_settings_user_key UNIQUE (user_id),
  CONSTRAINT ai_user_settings_provider_check CHECK (provider IN ('openai','local')),
  CONSTRAINT ai_user_settings_temperature_check CHECK (temperature BETWEEN 0 AND 2),
  CONSTRAINT ai_user_settings_max_tokens_check CHECK (max_tokens BETWEEN 256 AND 32768),
  CONSTRAINT ai_user_settings_connection_status_check CHECK (
    connection_status IN ('not_tested','connected','invalid','error')
  )
);

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title           text        NOT NULL DEFAULT 'Cuộc trò chuyện mới',
  is_pinned       boolean     NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_conversations_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  conversation_id uuid        NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role            text        NOT NULL,
  content         text        NOT NULL,
  provider        text,
  model           text,
  confidence      numeric,
  status          text        NOT NULL DEFAULT 'completed',
  metadata        jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_messages_pkey PRIMARY KEY (id),
  CONSTRAINT ai_messages_role_check CHECK (role IN ('user','assistant')),
  CONSTRAINT ai_messages_provider_check CHECK (provider IS NULL OR provider IN ('local','openai','fallback')),
  CONSTRAINT ai_messages_confidence_check CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  CONSTRAINT ai_messages_status_check CHECK (status IN ('pending','streaming','completed','stopped','error'))
);

CREATE TABLE IF NOT EXISTS public.ai_pending_actions (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid        REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  tool_name       text        NOT NULL,
  arguments       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  preview         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  status          text        NOT NULL DEFAULT 'pending',
  result          jsonb,
  error_message   text,
  old_value       jsonb,
  new_value       jsonb,
  idempotency_key text,
  expires_at      timestamptz NOT NULL,
  confirmed_at    timestamptz,
  executed_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_pending_actions_pkey PRIMARY KEY (id),
  CONSTRAINT ai_pending_actions_idempotency_key UNIQUE (user_id, idempotency_key),
  CONSTRAINT ai_pending_actions_status_check CHECK (
    status IN ('pending','confirmed','executing','completed','cancelled','expired','failed')
  )
);

CREATE TABLE IF NOT EXISTS public.ai_action_audit_logs (
  id                uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id           uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pending_action_id uuid        NOT NULL REFERENCES public.ai_pending_actions(id) ON DELETE CASCADE,
  conversation_id   uuid        REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
  tool_name         text        NOT NULL,
  status            text        NOT NULL,
  old_value         jsonb,
  new_value         jsonb,
  result            jsonb,
  error_message     text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_action_audit_logs_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid        REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
  provider        text        NOT NULL,
  model           text,
  request_type    text        NOT NULL DEFAULT 'chat',
  input_tokens    integer     NOT NULL DEFAULT 0,
  output_tokens   integer     NOT NULL DEFAULT 0,
  total_tokens    integer     NOT NULL DEFAULT 0,
  latency_ms      integer,
  status          text        NOT NULL DEFAULT 'completed',
  error_code      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_usage_logs_pkey PRIMARY KEY (id),
  CONSTRAINT ai_usage_logs_tokens_nonnegative CHECK (
    input_tokens >= 0 AND output_tokens >= 0 AND total_tokens >= 0
  ),
  CONSTRAINT ai_usage_logs_latency_nonnegative CHECK (latency_ms IS NULL OR latency_ms >= 0)
);

-- --------------------------------------------------------------------------
-- Indexes
-- --------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON public.wallets (user_id);
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON public.categories (user_id);
CREATE INDEX IF NOT EXISTS idx_categories_user_recurring_next_run ON public.categories (user_id, next_run_date) WHERE is_recurring = true;
CREATE INDEX IF NOT EXISTS idx_categories_user_type ON public.categories (user_id, type);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON public.transactions (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user_type ON public.transactions (user_id, type);
CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON public.transactions (user_id, "walletId");
CREATE INDEX IF NOT EXISTS idx_transactions_transfer_to_wallet ON public.transactions (user_id, "transferToWalletId") WHERE "transferToWalletId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_category ON public.transactions (user_id, "categoryId");
CREATE INDEX IF NOT EXISTS idx_transactions_recurring ON public.transactions (user_id, "isRecurring", "nextRunDate") WHERE "isRecurring" = true;
CREATE INDEX IF NOT EXISTS idx_debts_user_id ON public.debts (user_id);
CREATE INDEX IF NOT EXISTS idx_debts_due_date ON public.debts (user_id, "dueDate") WHERE "dueDate" IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON public.goals (user_id);
CREATE INDEX IF NOT EXISTS idx_budgets_user_month ON public.budgets (user_id, month DESC);
CREATE INDEX IF NOT EXISTS idx_budgets_user_category ON public.budgets (user_id, "categoryId");
CREATE INDEX IF NOT EXISTS idx_investments_user_id ON public.investments (user_id);
CREATE INDEX IF NOT EXISTS idx_investments_user_type ON public.investments (user_id, type);
CREATE INDEX IF NOT EXISTS idx_savings_wallet_id ON public.savings (wallet_id);
CREATE INDEX IF NOT EXISTS savings_user_id_created_at_idx ON public.savings (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saving_transactions_wallet_id ON public.saving_transactions (wallet_id);
CREATE INDEX IF NOT EXISTS saving_transactions_saving_id_date_idx ON public.saving_transactions (saving_id, transaction_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS forex_accounts_user_id_idx ON public.forex_accounts (user_id);
CREATE INDEX IF NOT EXISTS forex_cash_transactions_account_date_idx ON public.forex_cash_transactions (forex_account_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS forex_cash_transactions_user_id_idx ON public.forex_cash_transactions (user_id);
CREATE INDEX IF NOT EXISTS forex_cash_transactions_wallet_id_idx ON public.forex_cash_transactions (wallet_id);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_last_message ON public.ai_conversations (user_id, is_pinned DESC, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_created ON public.ai_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_pending_actions_user_conversation ON public.ai_pending_actions (user_id, conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_pending_actions_status_expires ON public.ai_pending_actions (user_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_action_audit_user_created ON public.ai_action_audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_created ON public.ai_usage_logs (user_id, created_at DESC);

-- --------------------------------------------------------------------------
-- updated_at triggers
-- --------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments',
    'savings','forex_accounts','forex_cash_transactions','ai_user_settings',
    'ai_conversations','ai_pending_actions'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_' || t || '_updated_at', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at()',
      'trg_' || t || '_updated_at', t
    );
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- RLS and authenticated table privileges
-- --------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  r record;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments',
    'savings','saving_transactions','forex_accounts','forex_cash_transactions',
    'ai_user_settings','ai_conversations','ai_messages','ai_pending_actions',
    'ai_action_audit_logs','ai_usage_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;

  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY (ARRAY[
        'wallets','categories','transactions','debts','goals','budgets','investments',
        'savings','saving_transactions','forex_accounts','forex_cash_transactions',
        'ai_user_settings','ai_conversations','ai_messages','ai_pending_actions',
        'ai_action_audit_logs','ai_usage_logs'
      ])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

-- RLS policy names are normalized in this clean baseline. The live database
-- contains redundant case-variant copies for ai_conversations/ai_messages;
-- those duplicates do not change effective access and are intentionally not
-- reproduced here. Where live pg_policies uses role PUBLIC, CREATE POLICY's
-- default role is kept. Policies that are explicitly authenticated-only live
-- are declared TO authenticated below.
--
-- Core finance tables use auth.uid() ownership for all CRUD. On their live
-- UPDATE policies WITH CHECK is omitted; PostgreSQL therefore reuses USING as
-- WITH CHECK, so the effective rule is still auth.uid() = user_id.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments'
  ]
  LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (auth.uid() = user_id)', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id)', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (auth.uid() = user_id)', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (auth.uid() = user_id)', t || '_delete', t);
  END LOOP;
END $$;

-- These direct-owned tables have explicit live UPDATE WITH CHECK expressions.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['savings','forex_accounts','ai_conversations']
  LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (auth.uid() = user_id)', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id)', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (auth.uid() = user_id)', t || '_delete', t);
  END LOOP;
END $$;

-- Saving ledger inserts must also prove ownership of the referenced saving.
CREATE POLICY saving_transactions_select ON public.saving_transactions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY saving_transactions_insert ON public.saving_transactions
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.savings s
      WHERE s.id = saving_transactions.saving_id
        AND s.user_id = auth.uid()
    )
  );
CREATE POLICY saving_transactions_update ON public.saving_transactions
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY saving_transactions_delete ON public.saving_transactions
  FOR DELETE USING (auth.uid() = user_id);

-- Forex cash writes must also prove ownership of the referenced Forex account.
CREATE POLICY forex_cash_transactions_select ON public.forex_cash_transactions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY forex_cash_transactions_insert ON public.forex_cash_transactions
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.forex_accounts account
      WHERE account.id = forex_cash_transactions.forex_account_id
        AND account.user_id = auth.uid()
    )
  );
CREATE POLICY forex_cash_transactions_update ON public.forex_cash_transactions
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.forex_accounts account
      WHERE account.id = forex_cash_transactions.forex_account_id
        AND account.user_id = auth.uid()
    )
  );
CREATE POLICY forex_cash_transactions_delete ON public.forex_cash_transactions
  FOR DELETE USING (auth.uid() = user_id);

-- AI settings are read/create/update only in the live RLS contract (no DELETE
-- policy). The table privilege layer is verified separately below this ticket.
CREATE POLICY ai_user_settings_select ON public.ai_user_settings
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY ai_user_settings_insert ON public.ai_user_settings
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY ai_user_settings_update ON public.ai_user_settings
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Pending actions: live INSERT/DELETE policies are explicitly authenticated;
-- SELECT/UPDATE use the default PUBLIC policy role but remain auth.uid()-scoped.
CREATE POLICY ai_pending_actions_select ON public.ai_pending_actions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY ai_pending_actions_insert ON public.ai_pending_actions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY ai_pending_actions_update ON public.ai_pending_actions
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY ai_pending_actions_delete ON public.ai_pending_actions
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY ai_messages_select ON public.ai_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid()
    )
  );
CREATE POLICY ai_messages_insert ON public.ai_messages
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid()
    )
  );
CREATE POLICY ai_messages_update ON public.ai_messages
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid()
    )
  );
CREATE POLICY ai_messages_delete ON public.ai_messages
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY ai_action_audit_logs_select ON public.ai_action_audit_logs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY ai_action_audit_logs_insert ON public.ai_action_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY ai_action_audit_logs_delete ON public.ai_action_audit_logs
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY ai_usage_logs_select ON public.ai_usage_logs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY ai_usage_logs_insert ON public.ai_usage_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Supabase projects may carry broad default ACLs for anon/authenticated. RLS is
-- still the row-security boundary, but the canonical baseline also removes
-- privileges the application does not need (especially TRUNCATE/TRIGGER and
-- anonymous table access) so a fresh bootstrap is deterministic and least-
-- privilege instead of inheriting project defaults.
REVOKE ALL ON TABLE
  public.wallets,
  public.categories,
  public.transactions,
  public.debts,
  public.goals,
  public.budgets,
  public.investments,
  public.savings,
  public.saving_transactions,
  public.forex_accounts,
  public.forex_cash_transactions,
  public.ai_user_settings,
  public.ai_conversations,
  public.ai_messages,
  public.ai_pending_actions,
  public.ai_action_audit_logs,
  public.ai_usage_logs
FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.wallets,
  public.categories,
  public.transactions,
  public.debts,
  public.goals,
  public.budgets,
  public.investments,
  public.savings,
  public.saving_transactions,
  public.forex_accounts,
  public.forex_cash_transactions,
  public.ai_conversations,
  public.ai_messages,
  public.ai_pending_actions
TO authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.ai_user_settings TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.ai_action_audit_logs TO authenticated;
GRANT SELECT, INSERT ON TABLE public.ai_usage_logs TO authenticated;

-- --------------------------------------------------------------------------
-- Default categories on signup.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_categories()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.categories (id, user_id, name, type, planning_group) VALUES
    (gen_random_uuid()::text, NEW.id, 'Lương',          'income',  'income'),
    (gen_random_uuid()::text, NEW.id, 'Thưởng',         'income',  'income'),
    (gen_random_uuid()::text, NEW.id, 'Freelance',       'income',  'income'),
    (gen_random_uuid()::text, NEW.id, 'Đầu tư',         'income',  'income'),
    (gen_random_uuid()::text, NEW.id, 'Thu nhập khác',  'income',  'income'),
    (gen_random_uuid()::text, NEW.id, 'Ăn uống',        'expense', 'variable'),
    (gen_random_uuid()::text, NEW.id, 'Nhà ở',          'expense', 'fixed'),
    (gen_random_uuid()::text, NEW.id, 'Di chuyển',      'expense', 'variable'),
    (gen_random_uuid()::text, NEW.id, 'Mua sắm',        'expense', 'variable'),
    (gen_random_uuid()::text, NEW.id, 'Sức khỏe',       'expense', 'variable'),
    (gen_random_uuid()::text, NEW.id, 'Giáo dục',       'expense', 'fixed'),
    (gen_random_uuid()::text, NEW.id, 'Giải trí',       'expense', 'variable'),
    (gen_random_uuid()::text, NEW.id, 'Hóa đơn & phí', 'expense', 'fixed'),
    (gen_random_uuid()::text, NEW.id, 'Tiết kiệm',      'expense', 'saving'),
    (gen_random_uuid()::text, NEW.id, 'Khác',           'expense', 'variable');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seed_categories_on_signup ON auth.users;
CREATE TRIGGER trg_seed_categories_on_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.seed_default_categories();

-- --------------------------------------------------------------------------
-- Realtime publication. Supabase owns the publication itself; add only when
-- it exists, and skip tables that are already members so re-running is safe.
-- --------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'wallets','categories','transactions','debts','goals','budgets','investments',
      'forex_accounts','forex_cash_transactions'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- Atomic Forex cash movement RPCs.
--
-- DB-SSOT-1 live verification proves these three deployed functions currently
-- use UUID identifiers and SECURITY DEFINER (not SECURITY INVOKER), with
-- SET search_path = public and explicit auth.uid()/row-ownership checks in the
-- body. Their fee semantics are also part of the deployed contract: deposits
-- debit amount + fee; withdrawals credit amount - fee. This baseline mirrors
-- that current behavior rather than silently redesigning it.
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_forex_cash_transaction(p_id uuid, p_forex_account_id uuid, p_wallet_id text, p_type text, p_amount numeric, p_currency text, p_fee numeric, p_transaction_date date, p_transaction_time time without time zone, p_notes text)
 RETURNS forex_cash_transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_account public.forex_accounts%rowtype;
  v_result public.forex_cash_transactions%rowtype;
  v_amount numeric := coalesce(p_amount, 0);
  v_fee numeric := coalesce(p_fee, 0);
  v_wallet_delta numeric;
begin
  if v_user_id is null then
    raise exception 'Không có phiên đăng nhập.';
  end if;

  if p_type not in ('deposit', 'withdrawal') then
    raise exception 'Loại giao dịch Forex không hợp lệ.';
  end if;

  if v_amount <= 0 then
    raise exception 'Số tiền phải lớn hơn 0.';
  end if;

  if v_fee < 0 then
    raise exception 'Phí không được nhỏ hơn 0.';
  end if;

  if p_type = 'withdrawal' and v_fee >= v_amount then
    raise exception 'Phí rút phải nhỏ hơn số tiền rút.';
  end if;

  if upper(coalesce(p_currency, 'VND')) <> 'VND' then
    raise exception 'Forex Cash chỉ hỗ trợ VND.';
  end if;

  select *
  into v_account
  from public.forex_accounts
  where id = p_forex_account_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy tài khoản Forex.';
  end if;

  select *
  into v_wallet
  from public.wallets
  where id = p_wallet_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy ví liên kết.';
  end if;

  if p_type = 'deposit' then
    v_wallet_delta := -(v_amount + v_fee);
  else
    v_wallet_delta := v_amount - v_fee;
  end if;

  if v_wallet.balance + v_wallet_delta < 0 then
    raise exception 'Số dư ví không đủ để thực hiện giao dịch Forex.';
  end if;

  update public.wallets
  set balance = balance + v_wallet_delta
  where id = p_wallet_id
    and user_id = v_user_id;

  insert into public.forex_cash_transactions (
    id,
    user_id,
    forex_account_id,
    wallet_id,
    type,
    amount,
    currency,
    fee,
    transaction_date,
    transaction_time,
    notes
  )
  values (
    p_id,
    v_user_id,
    p_forex_account_id,
    p_wallet_id,
    p_type,
    v_amount,
    'VND',
    v_fee,
    p_transaction_date,
    coalesce(p_transaction_time, localtime),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_result;

  return v_result;
end;
$function$

REVOKE ALL ON FUNCTION public.create_forex_cash_transaction FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_forex_cash_transaction TO authenticated;

CREATE OR REPLACE FUNCTION public.update_forex_cash_transaction(p_id uuid, p_forex_account_id uuid, p_wallet_id text, p_type text, p_amount numeric, p_currency text, p_fee numeric, p_transaction_date date, p_transaction_time time without time zone, p_notes text)
 RETURNS forex_cash_transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_old public.forex_cash_transactions%rowtype;
  v_account public.forex_accounts%rowtype;
  v_old_wallet public.wallets%rowtype;
  v_new_wallet public.wallets%rowtype;
  v_result public.forex_cash_transactions%rowtype;
  v_amount numeric := coalesce(p_amount, 0);
  v_fee numeric := coalesce(p_fee, 0);
  v_reverse_old_delta numeric;
  v_apply_new_delta numeric;
  v_same_wallet_balance numeric;
begin
  if v_user_id is null then
    raise exception 'Không có phiên đăng nhập.';
  end if;

  if p_type not in ('deposit', 'withdrawal') then
    raise exception 'Loại giao dịch Forex không hợp lệ.';
  end if;

  if v_amount <= 0 then
    raise exception 'Số tiền phải lớn hơn 0.';
  end if;

  if v_fee < 0 then
    raise exception 'Phí không được nhỏ hơn 0.';
  end if;

  if p_type = 'withdrawal' and v_fee >= v_amount then
    raise exception 'Phí rút phải nhỏ hơn số tiền rút.';
  end if;

  if upper(coalesce(p_currency, 'VND')) <> 'VND' then
    raise exception 'Forex Cash chỉ hỗ trợ VND.';
  end if;

  select *
  into v_old
  from public.forex_cash_transactions
  where id = p_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy giao dịch Forex cần cập nhật.';
  end if;

  select *
  into v_account
  from public.forex_accounts
  where id = p_forex_account_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy tài khoản Forex.';
  end if;

  select *
  into v_old_wallet
  from public.wallets
  where id = v_old.wallet_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy ví cũ của giao dịch.';
  end if;

  if p_wallet_id = v_old.wallet_id then
    v_new_wallet := v_old_wallet;
  else
    select *
    into v_new_wallet
    from public.wallets
    where id = p_wallet_id
      and user_id = v_user_id
    for update;

    if not found then
      raise exception 'Không tìm thấy ví mới của giao dịch.';
    end if;
  end if;

  if v_old.type = 'deposit' then
    v_reverse_old_delta :=
      coalesce(v_old.amount, 0) + coalesce(v_old.fee, 0);
  else
    v_reverse_old_delta :=
      -(coalesce(v_old.amount, 0) - coalesce(v_old.fee, 0));
  end if;

  if p_type = 'deposit' then
    v_apply_new_delta := -(v_amount + v_fee);
  else
    v_apply_new_delta := v_amount - v_fee;
  end if;

  if p_wallet_id = v_old.wallet_id then
    v_same_wallet_balance :=
      v_old_wallet.balance +
      v_reverse_old_delta +
      v_apply_new_delta;

    if v_same_wallet_balance < 0 then
      raise exception 'Số dư ví không đủ để cập nhật giao dịch Forex.';
    end if;

    update public.wallets
    set balance = v_same_wallet_balance
    where id = p_wallet_id
      and user_id = v_user_id;
  else
    if v_old_wallet.balance + v_reverse_old_delta < 0 then
      raise exception 'Không thể hoàn nguyên số dư ví cũ.';
    end if;

    if v_new_wallet.balance + v_apply_new_delta < 0 then
      raise exception 'Số dư ví mới không đủ để cập nhật giao dịch Forex.';
    end if;

    update public.wallets
    set balance = balance + v_reverse_old_delta
    where id = v_old.wallet_id
      and user_id = v_user_id;

    update public.wallets
    set balance = balance + v_apply_new_delta
    where id = p_wallet_id
      and user_id = v_user_id;
  end if;

  update public.forex_cash_transactions
  set
    forex_account_id = p_forex_account_id,
    wallet_id = p_wallet_id,
    type = p_type,
    amount = v_amount,
    currency = 'VND',
    fee = v_fee,
    transaction_date = p_transaction_date,
    transaction_time = coalesce(p_transaction_time, localtime),
    notes = nullif(trim(coalesce(p_notes, '')), ''),
    updated_at = now()
  where id = p_id
    and user_id = v_user_id
  returning * into v_result;

  return v_result;
end;
$function$

REVOKE ALL ON FUNCTION public.update_forex_cash_transaction FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_forex_cash_transaction TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_forex_cash_transaction(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_transaction public.forex_cash_transactions%rowtype;
  v_wallet public.wallets%rowtype;
  v_reverse_delta numeric;
begin
  if v_user_id is null then
    raise exception 'Không có phiên đăng nhập.';
  end if;

  select *
  into v_transaction
  from public.forex_cash_transactions
  where id = p_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy giao dịch Forex cần xóa.';
  end if;

  select *
  into v_wallet
  from public.wallets
  where id = v_transaction.wallet_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Không tìm thấy ví liên kết.';
  end if;

  if v_transaction.type = 'deposit' then
    v_reverse_delta :=
      coalesce(v_transaction.amount, 0) +
      coalesce(v_transaction.fee, 0);
  else
    v_reverse_delta :=
      -(coalesce(v_transaction.amount, 0) -
        coalesce(v_transaction.fee, 0));
  end if;

  if v_wallet.balance + v_reverse_delta < 0 then
    raise exception 'Số dư ví không đủ để hoàn nguyên giao dịch Forex.';
  end if;

  update public.wallets
  set balance = balance + v_reverse_delta
  where id = v_transaction.wallet_id
    and user_id = v_user_id;

  delete from public.forex_cash_transactions
  where id = p_id
    and user_id = v_user_id;
end;
$function$

REVOKE ALL ON FUNCTION public.delete_forex_cash_transaction FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_forex_cash_transaction TO authenticated;

-- Finance Engine, Savings Engine, and atomic backup/restore definitions follow.

-- ============================================================================
-- FINANCE-ENGINE-2 canonical RPC definitions
-- ============================================================================

-- DATA-INTEGRITY-2: server-authoritative validation for client-supplied
-- wallet effects. The RPC signatures stay backward-compatible, but the DB
-- refuses any effect vector that does not match transaction semantics.
CREATE OR REPLACE FUNCTION public.assert_finance_transaction_effects(
  p_type text,
  p_amount numeric,
  p_wallet_id text,
  p_transfer_to_wallet_id text,
  p_transfer_reference_type text,
  p_source_type text,
  p_destination_type text,
  p_effect_wallet_id_1 text,
  p_effect_delta_1 numeric,
  p_effect_wallet_id_2 text,
  p_effect_delta_2 numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_expected_wallet_1 text;
  v_expected_delta_1 numeric;
  v_expected_wallet_2 text;
  v_expected_delta_2 numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_wallet_id IS NULL THEN
    RAISE EXCEPTION 'Invalid transaction effect input' USING ERRCODE = 'MFE04';
  END IF;

  IF p_type = 'income' THEN
    v_expected_wallet_1 := p_wallet_id;
    v_expected_delta_1 := p_amount;
  ELSIF p_type = 'expense' THEN
    v_expected_wallet_1 := p_wallet_id;
    v_expected_delta_1 := -p_amount;
  ELSIF p_type = 'transfer' AND lower(coalesce(p_transfer_reference_type, '')) = 'saving' THEN
    v_expected_wallet_1 := p_wallet_id;
    IF lower(coalesce(p_source_type, '')) = 'wallet'
       AND lower(coalesce(p_destination_type, '')) = 'saving' THEN
      v_expected_delta_1 := -p_amount;
    ELSIF lower(coalesce(p_source_type, '')) = 'saving'
       AND lower(coalesce(p_destination_type, '')) = 'wallet' THEN
      v_expected_delta_1 := p_amount;
    ELSE
      RAISE EXCEPTION 'Invalid saving transfer direction' USING ERRCODE = 'MFE04';
    END IF;
  ELSIF p_type = 'transfer' THEN
    IF p_transfer_to_wallet_id IS NULL OR p_transfer_to_wallet_id = p_wallet_id THEN
      RAISE EXCEPTION 'Invalid wallet transfer destination' USING ERRCODE = 'MFE04';
    END IF;
    v_expected_wallet_1 := p_wallet_id;
    v_expected_delta_1 := -p_amount;
    v_expected_wallet_2 := p_transfer_to_wallet_id;
    v_expected_delta_2 := p_amount;
  ELSE
    RAISE EXCEPTION 'Invalid transaction type' USING ERRCODE = 'MFE04';
  END IF;

  IF p_effect_wallet_id_1 IS DISTINCT FROM v_expected_wallet_1
     OR p_effect_delta_1 IS DISTINCT FROM v_expected_delta_1
     OR p_effect_wallet_id_2 IS DISTINCT FROM v_expected_wallet_2
     OR p_effect_delta_2 IS DISTINCT FROM v_expected_delta_2 THEN
    RAISE EXCEPTION 'Client wallet effects do not match transaction semantics'
      USING ERRCODE = 'MFE04';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_finance_transaction_effects FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_finance_transaction_effects TO authenticated;

CREATE OR REPLACE FUNCTION public.create_finance_transaction(
  p_id text,
  p_type text,
  p_amount numeric,
  p_category_id text,
  p_wallet_id text,
  p_note text,
  p_date date,
  p_effect_wallet_id_1 text,
  p_effect_delta_1 numeric,
  p_transfer_to_wallet_id text DEFAULT NULL,
  p_is_recurring boolean DEFAULT false,
  p_recurrence text DEFAULT NULL,
  p_next_run_date date DEFAULT NULL,
  p_transfer_fee numeric DEFAULT NULL,
  p_exchange_rate numeric DEFAULT NULL,
  p_transfer_reference text DEFAULT NULL,
  p_transfer_reference_type text DEFAULT NULL,
  p_source_type text DEFAULT NULL,
  p_destination_type text DEFAULT NULL,
  p_effect_wallet_id_2 text DEFAULT NULL,
  p_effect_delta_2 numeric DEFAULT NULL
)
RETURNS transactions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_row transactions;
  v_wallet_ids text[];
  v_wallet_count int;
  v_balance_1 numeric;
  v_balance_2 numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFE01';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero' USING ERRCODE = 'MFE04';
  END IF;

  IF p_type NOT IN ('income', 'expense', 'transfer') THEN
    RAISE EXCEPTION 'Invalid transaction type' USING ERRCODE = 'MFE04';
  END IF;

  IF p_effect_wallet_id_1 IS NULL THEN
    RAISE EXCEPTION 'At least one affected wallet is required' USING ERRCODE = 'MFE04';
  END IF;

  -- DATA-INTEGRITY-2: never trust a caller-provided balance delta.
  PERFORM public.assert_finance_transaction_effects(
    p_type, p_amount, p_wallet_id, p_transfer_to_wallet_id,
    p_transfer_reference_type, p_source_type, p_destination_type,
    p_effect_wallet_id_1, p_effect_delta_1,
    p_effect_wallet_id_2, p_effect_delta_2
  );

  IF p_type IN ('income', 'expense') AND NOT EXISTS (
    SELECT 1 FROM categories
    WHERE id = p_category_id AND user_id = v_user_id AND type::text = p_type
  ) THEN
    RAISE EXCEPTION 'Category not found or type mismatch' USING ERRCODE = 'MFE04';
  END IF;

  v_wallet_ids := ARRAY[p_effect_wallet_id_1];
  IF p_effect_wallet_id_2 IS NOT NULL THEN
    v_wallet_ids := array_append(v_wallet_ids, p_effect_wallet_id_2);
  END IF;

  -- Deterministic (id-ascending) lock order: two concurrent opposite-
  -- direction transfers (A->B and B->A) both request their locks lowest-id
  -- first, so neither can ever wait on the other's second lock — no
  -- deadlock possible from this function alone.
  PERFORM 1 FROM wallets
    WHERE id = ANY(v_wallet_ids) AND user_id = v_user_id
    ORDER BY id ASC
    FOR UPDATE;

  SELECT count(*) INTO v_wallet_count
    FROM wallets WHERE id = ANY(v_wallet_ids) AND user_id = v_user_id;
  IF v_wallet_count <> array_length(v_wallet_ids, 1) THEN
    RAISE EXCEPTION 'One or more wallets were not found' USING ERRCODE = 'MFE02';
  END IF;

  -- Authoritative (server-side, post-lock) balance read — never trust a
  -- client-computed "balance was sufficient" check, since it may be based
  -- on a stale read from before another device's concurrent write.
  SELECT balance INTO v_balance_1 FROM wallets
    WHERE id = p_effect_wallet_id_1 AND user_id = v_user_id;
  IF v_balance_1 + p_effect_delta_1 < 0 THEN
    RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFE05';
  END IF;

  IF p_effect_wallet_id_2 IS NOT NULL THEN
    SELECT balance INTO v_balance_2 FROM wallets
      WHERE id = p_effect_wallet_id_2 AND user_id = v_user_id;
    IF v_balance_2 + p_effect_delta_2 < 0 THEN
      RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFE05';
    END IF;
  END IF;

  -- "id" is the primary key: a retried create with the same id (lost
  -- response, client retry) hits this INSERT's unique-violation and aborts
  -- the whole function before any wallet balance is touched — natural,
  -- built-in idempotency with no ON CONFLICT trickery that could otherwise
  -- silently re-apply a wallet effect.
  INSERT INTO transactions (
    id, user_id, type, amount, "categoryId", "walletId", note, date,
    "transferToWalletId", "isRecurring", recurrence, "nextRunDate",
    transfer_fee, exchange_rate, transfer_reference,
    transfer_reference_type, source_type, destination_type
  ) VALUES (
    p_id, v_user_id, p_type::transaction_type, p_amount, p_category_id,
    p_wallet_id, p_note, p_date, p_transfer_to_wallet_id, p_is_recurring,
    p_recurrence::recurrence_freq, p_next_run_date, p_transfer_fee,
    p_exchange_rate, p_transfer_reference, p_transfer_reference_type,
    p_source_type, p_destination_type
  )
  RETURNING * INTO v_row;

  UPDATE wallets SET balance = balance + p_effect_delta_1
    WHERE id = p_effect_wallet_id_1 AND user_id = v_user_id;

  IF p_effect_wallet_id_2 IS NOT NULL THEN
    UPDATE wallets SET balance = balance + p_effect_delta_2
      WHERE id = p_effect_wallet_id_2 AND user_id = v_user_id;
  END IF;

  -- Belt-and-suspenders: the explicit checks above already prevent this,
  -- but the existing wallets_balance_nn CHECK (balance >= 0) constraint is
  -- still the final authority — if it ever fires here, the whole function
  -- (INSERT + both UPDATEs) rolls back atomically.
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_finance_transaction FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_finance_transaction TO authenticated;


-- ─────────────────────────────────────────────────────────────────────────────
-- update_finance_transaction
--
-- Atomically reverses the OLD transaction's wallet effect(s), applies the
-- NEW effect(s), and updates the transaction row — one function call, one
-- implicit Postgres transaction. Old/new effects are both computed by the
-- caller (same reason as create_finance_transaction above).
--
-- Optimistic conflict check: the caller also passes the amount/wallet/type
-- it read the transaction as having (p_expected_*). If another writer
-- changed the row between the caller's read and this call, those fields
-- won't match the current locked row and the whole update is rejected —
-- this closes the TOCTOU window where a stale "old effect" computed by the
-- client could otherwise be reversed against a since-changed transaction.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_finance_transaction(
  p_id text,
  p_type text,
  p_amount numeric,
  p_category_id text,
  p_wallet_id text,
  p_note text,
  p_date date,
  p_expected_amount numeric,
  p_expected_wallet_id text,
  p_expected_type text,
  p_old_effect_wallet_id_1 text,
  p_old_effect_delta_1 numeric,
  p_new_effect_wallet_id_1 text,
  p_new_effect_delta_1 numeric,
  p_expected_transfer_to_wallet_id text DEFAULT NULL,
  p_transfer_to_wallet_id text DEFAULT NULL,
  p_is_recurring boolean DEFAULT false,
  p_recurrence text DEFAULT NULL,
  p_next_run_date date DEFAULT NULL,
  p_transfer_fee numeric DEFAULT NULL,
  p_exchange_rate numeric DEFAULT NULL,
  p_transfer_reference text DEFAULT NULL,
  p_transfer_reference_type text DEFAULT NULL,
  p_source_type text DEFAULT NULL,
  p_destination_type text DEFAULT NULL,
  p_old_effect_wallet_id_2 text DEFAULT NULL,
  p_old_effect_delta_2 numeric DEFAULT NULL,
  p_new_effect_wallet_id_2 text DEFAULT NULL,
  p_new_effect_delta_2 numeric DEFAULT NULL
)
RETURNS transactions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing transactions;
  v_row transactions;
  v_wallet_ids text[] := ARRAY[]::text[];
  v_wallet_count int;
  v_balances jsonb := '{}'::jsonb;
  v_wallet_id text;
  v_balance numeric;
  v_net numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFE01';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero' USING ERRCODE = 'MFE04';
  END IF;

  IF p_type NOT IN ('income', 'expense', 'transfer') THEN
    RAISE EXCEPTION 'Invalid transaction type' USING ERRCODE = 'MFE04';
  END IF;

  IF p_old_effect_wallet_id_1 IS NULL OR p_new_effect_wallet_id_1 IS NULL THEN
    RAISE EXCEPTION 'At least one affected wallet is required' USING ERRCODE = 'MFE04';
  END IF;

  -- Serialize concurrent writers on the same transaction before validating
  -- the caller's expected old state.
  SELECT * INTO v_existing FROM transactions
    WHERE id = p_id AND user_id = v_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = 'MFE03';
  END IF;

  IF v_existing.amount IS DISTINCT FROM p_expected_amount
     OR v_existing."walletId" IS DISTINCT FROM p_expected_wallet_id
     OR v_existing."transferToWalletId" IS DISTINCT FROM p_expected_transfer_to_wallet_id
     OR v_existing.type::text IS DISTINCT FROM p_expected_type THEN
    RAISE EXCEPTION 'Transaction was modified by another request; please reload and retry'
      USING ERRCODE = 'MFE07';
  END IF;

  PERFORM public.assert_finance_transaction_effects(
    v_existing.type::text, v_existing.amount, v_existing."walletId",
    v_existing."transferToWalletId", v_existing.transfer_reference_type,
    v_existing.source_type, v_existing.destination_type,
    p_old_effect_wallet_id_1, p_old_effect_delta_1,
    p_old_effect_wallet_id_2, p_old_effect_delta_2
  );
  PERFORM public.assert_finance_transaction_effects(
    p_type, p_amount, p_wallet_id, p_transfer_to_wallet_id,
    p_transfer_reference_type, p_source_type, p_destination_type,
    p_new_effect_wallet_id_1, p_new_effect_delta_1,
    p_new_effect_wallet_id_2, p_new_effect_delta_2
  );

  IF p_type IN ('income', 'expense') AND NOT EXISTS (
    SELECT 1 FROM categories
    WHERE id = p_category_id AND user_id = v_user_id AND type::text = p_type
  ) THEN
    RAISE EXCEPTION 'Category not found or type mismatch' USING ERRCODE = 'MFE04';
  END IF;

  IF p_old_effect_wallet_id_1 IS NOT NULL THEN
    v_wallet_ids := array_append(v_wallet_ids, p_old_effect_wallet_id_1);
  END IF;
  IF p_old_effect_wallet_id_2 IS NOT NULL THEN
    v_wallet_ids := array_append(v_wallet_ids, p_old_effect_wallet_id_2);
  END IF;
  IF p_new_effect_wallet_id_1 IS NOT NULL THEN
    v_wallet_ids := array_append(v_wallet_ids, p_new_effect_wallet_id_1);
  END IF;
  IF p_new_effect_wallet_id_2 IS NOT NULL THEN
    v_wallet_ids := array_append(v_wallet_ids, p_new_effect_wallet_id_2);
  END IF;
  v_wallet_ids := ARRAY(SELECT DISTINCT unnest(v_wallet_ids) ORDER BY 1);

  -- Deterministic lock order across the union of old/new affected wallets.
  PERFORM 1 FROM wallets
    WHERE id = ANY(v_wallet_ids) AND user_id = v_user_id
    ORDER BY id ASC
    FOR UPDATE;

  SELECT count(*) INTO v_wallet_count
    FROM wallets WHERE id = ANY(v_wallet_ids) AND user_id = v_user_id;
  IF v_wallet_count <> array_length(v_wallet_ids, 1) THEN
    RAISE EXCEPTION 'One or more wallets were not found' USING ERRCODE = 'MFE02';
  END IF;

  -- Build the final per-wallet NET delta:
  --   reverse old effect = -old_delta
  --   apply new effect   = +new_delta
  FOREACH v_wallet_id IN ARRAY v_wallet_ids LOOP
    v_balances := jsonb_set(v_balances, ARRAY[v_wallet_id], '0'::jsonb);
  END LOOP;

  IF p_old_effect_wallet_id_1 IS NOT NULL THEN
    v_balances := jsonb_set(
      v_balances,
      ARRAY[p_old_effect_wallet_id_1],
      to_jsonb((v_balances->>p_old_effect_wallet_id_1)::numeric - p_old_effect_delta_1)
    );
  END IF;
  IF p_old_effect_wallet_id_2 IS NOT NULL THEN
    v_balances := jsonb_set(
      v_balances,
      ARRAY[p_old_effect_wallet_id_2],
      to_jsonb((v_balances->>p_old_effect_wallet_id_2)::numeric - p_old_effect_delta_2)
    );
  END IF;
  IF p_new_effect_wallet_id_1 IS NOT NULL THEN
    v_balances := jsonb_set(
      v_balances,
      ARRAY[p_new_effect_wallet_id_1],
      to_jsonb((v_balances->>p_new_effect_wallet_id_1)::numeric + p_new_effect_delta_1)
    );
  END IF;
  IF p_new_effect_wallet_id_2 IS NOT NULL THEN
    v_balances := jsonb_set(
      v_balances,
      ARRAY[p_new_effect_wallet_id_2],
      to_jsonb((v_balances->>p_new_effect_wallet_id_2)::numeric + p_new_effect_delta_2)
    );
  END IF;

  -- Validate every final balance before mutating any wallet.
  FOREACH v_wallet_id IN ARRAY v_wallet_ids LOOP
    SELECT balance INTO v_balance FROM wallets
      WHERE id = v_wallet_id AND user_id = v_user_id;
    v_net := (v_balances->>v_wallet_id)::numeric;
    IF v_balance + v_net < 0 THEN
      RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFE05';
    END IF;
  END LOOP;

  -- FINANCE-TRANSACTION-EDIT-1: apply exactly one final NET mutation per
  -- affected wallet. A zero-net metadata-only edit skips wallet mutation,
  -- so wallets_balance_nn can never see a false transient negative state.
  FOREACH v_wallet_id IN ARRAY v_wallet_ids LOOP
    v_net := (v_balances->>v_wallet_id)::numeric;
    IF v_net <> 0 THEN
      UPDATE wallets
      SET balance = balance + v_net
      WHERE id = v_wallet_id AND user_id = v_user_id;
    END IF;
  END LOOP;

  UPDATE transactions SET
    type = p_type::transaction_type,
    amount = p_amount,
    "categoryId" = p_category_id,
    "walletId" = p_wallet_id,
    note = p_note,
    date = p_date,
    "transferToWalletId" = p_transfer_to_wallet_id,
    "isRecurring" = p_is_recurring,
    recurrence = p_recurrence::recurrence_freq,
    "nextRunDate" = p_next_run_date,
    transfer_fee = p_transfer_fee,
    exchange_rate = p_exchange_rate,
    transfer_reference = p_transfer_reference,
    transfer_reference_type = p_transfer_reference_type,
    source_type = p_source_type,
    destination_type = p_destination_type
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.update_finance_transaction FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_finance_transaction TO authenticated;


-- ─────────────────────────────────────────────────────────────────────────────
-- delete_finance_transaction
--
-- Atomically reverses the transaction's wallet effect(s) and deletes the
-- row. Same optimistic conflict check as update, for the same reason: the
-- caller's "effects to reverse" were computed from a read that may be
-- stale by the time this call lands.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.delete_finance_transaction(
  p_id text,
  p_expected_amount numeric,
  p_expected_wallet_id text,
  p_expected_type text,
  p_expected_transfer_to_wallet_id text DEFAULT NULL,
  p_effect_wallet_id_1 text DEFAULT NULL,
  p_effect_delta_1 numeric DEFAULT NULL,
  p_effect_wallet_id_2 text DEFAULT NULL,
  p_effect_delta_2 numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing transactions;
  v_wallet_ids text[];
  v_wallet_count int;
  v_balance_1 numeric;
  v_balance_2 numeric;
  v_deleted_id text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFE01';
  END IF;

  -- Lock the transaction row first — see update_finance_transaction's
  -- comment for the update-vs-delete race this serializes.
  SELECT * INTO v_existing FROM transactions
    WHERE id = p_id AND user_id = v_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = 'MFE03';
  END IF;

  IF v_existing.amount IS DISTINCT FROM p_expected_amount
     OR v_existing."walletId" IS DISTINCT FROM p_expected_wallet_id
     OR v_existing."transferToWalletId" IS DISTINCT FROM p_expected_transfer_to_wallet_id
     OR v_existing.type::text IS DISTINCT FROM p_expected_type THEN
    RAISE EXCEPTION 'Transaction was modified by another request; please reload and retry'
      USING ERRCODE = 'MFE07';
  END IF;

  PERFORM public.assert_finance_transaction_effects(
    v_existing.type::text, v_existing.amount, v_existing."walletId",
    v_existing."transferToWalletId", v_existing.transfer_reference_type,
    v_existing.source_type, v_existing.destination_type,
    p_effect_wallet_id_1, p_effect_delta_1,
    p_effect_wallet_id_2, p_effect_delta_2
  );

  IF p_effect_wallet_id_1 IS NOT NULL THEN
    v_wallet_ids := ARRAY[p_effect_wallet_id_1];
    IF p_effect_wallet_id_2 IS NOT NULL THEN
      v_wallet_ids := array_append(v_wallet_ids, p_effect_wallet_id_2);
    END IF;

    PERFORM 1 FROM wallets
      WHERE id = ANY(v_wallet_ids) AND user_id = v_user_id
      ORDER BY id ASC
      FOR UPDATE;

    SELECT count(*) INTO v_wallet_count
      FROM wallets WHERE id = ANY(v_wallet_ids) AND user_id = v_user_id;
    IF v_wallet_count <> array_length(v_wallet_ids, 1) THEN
      RAISE EXCEPTION 'One or more wallets were not found' USING ERRCODE = 'MFE02';
    END IF;

    -- Reversing a delete can legitimately push a wallet negative (e.g. the
    -- income being deleted was already spent elsewhere) — this preserves
    -- the exact business rule the previous JS-side implementation already
    -- enforced (reject the delete rather than allow a negative balance).
    SELECT balance INTO v_balance_1 FROM wallets
      WHERE id = p_effect_wallet_id_1 AND user_id = v_user_id;
    IF v_balance_1 - p_effect_delta_1 < 0 THEN
      RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFE05';
    END IF;

    IF p_effect_wallet_id_2 IS NOT NULL THEN
      SELECT balance INTO v_balance_2 FROM wallets
        WHERE id = p_effect_wallet_id_2 AND user_id = v_user_id;
      IF v_balance_2 - p_effect_delta_2 < 0 THEN
        RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFE05';
      END IF;
    END IF;

    UPDATE wallets SET balance = balance - p_effect_delta_1
      WHERE id = p_effect_wallet_id_1 AND user_id = v_user_id;

    IF p_effect_wallet_id_2 IS NOT NULL THEN
      UPDATE wallets SET balance = balance - p_effect_delta_2
        WHERE id = p_effect_wallet_id_2 AND user_id = v_user_id;
    END IF;
  END IF;

  DELETE FROM transactions WHERE id = p_id AND user_id = v_user_id
    RETURNING id INTO v_deleted_id;
  IF v_deleted_id IS NULL THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = 'MFE03';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_finance_transaction FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_finance_transaction TO authenticated;



-- DATA-INTEGRITY-2: category delete is server-authoritative. Transactions do
-- not carry a physical FK to categories because transfer rows use an empty
-- category id, so the dependency check must live in the same locked DB
-- transaction as the delete.
CREATE OR REPLACE FUNCTION public.delete_category_atomic(p_category_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFC01';
  END IF;

  PERFORM 1 FROM categories
    WHERE id = p_category_id AND user_id = v_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found' USING ERRCODE = 'MFC03';
  END IF;

  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = v_user_id AND "categoryId" = p_category_id
  ) OR EXISTS (
    SELECT 1 FROM budgets
    WHERE user_id = v_user_id AND "categoryId" = p_category_id
  ) THEN
    RAISE EXCEPTION 'Category is still referenced' USING ERRCODE = 'MFC02';
  END IF;

  DELETE FROM categories WHERE id = p_category_id AND user_id = v_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_category_atomic(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_category_atomic(text) TO authenticated;

-- ============================================================================
-- WALLETS-INTEGRITY-2 - Atomic Wallet Delete & Reference Guard
--
-- A client-side `hasWalletReferences()` check is necessarily racy: a new
-- transaction can be created between the check and a direct DELETE. This RPC
-- moves the authoritative check beside the DELETE in the same PostgreSQL
-- transaction. Locking the wallet serializes against Finance/Savings/Forex
-- mutation RPCs, which also lock wallet rows before committing money movement.
-- Foreign keys remain the independent final backstop for direct/legacy writes.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_wallet_atomic(p_wallet_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFW01';
  END IF;

  IF p_wallet_id IS NULL OR trim(p_wallet_id) = '' THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'MFW03';
  END IF;

  -- Authoritative serialization point. A concurrent Finance/Savings/Forex
  -- write that targets this wallet must acquire the same row lock.
  PERFORM 1
  FROM public.wallets
  WHERE id = p_wallet_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'MFW03';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.transactions
    WHERE user_id = v_user_id
      AND ("walletId" = p_wallet_id OR "transferToWalletId" = p_wallet_id)
  ) OR EXISTS (
    SELECT 1 FROM public.forex_cash_transactions
    WHERE user_id = v_user_id AND wallet_id = p_wallet_id
  ) OR EXISTS (
    SELECT 1 FROM public.savings
    WHERE user_id = v_user_id AND wallet_id = p_wallet_id
  ) OR EXISTS (
    SELECT 1 FROM public.saving_transactions
    WHERE user_id = v_user_id AND wallet_id = p_wallet_id
  ) THEN
    RAISE EXCEPTION 'Wallet has financial references' USING ERRCODE = 'MFW02';
  END IF;

  BEGIN
    DELETE FROM public.wallets
    WHERE id = p_wallet_id AND user_id = v_user_id;
  EXCEPTION
    WHEN foreign_key_violation THEN
      -- Covers a concurrent/legacy/otherwise hidden reference not observed by
      -- the explicit UX-oriented queries above. Never cascade financial data.
      RAISE EXCEPTION 'Wallet has financial references' USING ERRCODE = 'MFW02';
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_wallet_atomic(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_wallet_atomic(text) TO authenticated;

-- ============================================================================
-- INVESTMENT-CAPITAL-FLOW-SSOT-1
-- ============================================================================
-- INVESTMENT-CAPITAL-FLOW-SSOT-1
--
-- Portfolio capital flow reuses the existing main transactions ledger instead
-- of adding a second transaction table. The atomic RPC owns all three effects:
-- Wallet balance, Investment invested/current value, and one immutable
-- investment-owned transfer row.
--
-- A capital deposit/withdraw moves investedAmount and currentValue by the same
-- amount, preserving the pre-existing unrealized P/L. Market-value changes
-- remain explicit snapshot edits on Investment.currentValue.
ALTER TABLE public.investments
  DROP CONSTRAINT IF EXISTS investments_invested_positive;
ALTER TABLE public.investments
  DROP CONSTRAINT IF EXISTS investments_invested_nonnegative;
ALTER TABLE public.investments
  ADD CONSTRAINT investments_invested_nonnegative
  CHECK ("investedAmount" >= 0);

CREATE OR REPLACE FUNCTION public.create_investment_capital_movement(
  p_transaction_id text,
  p_investment_id text,
  p_wallet_id text,
  p_type text,
  p_amount numeric,
  p_transaction_date date,
  p_note text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_investment public.investments;
  v_wallet public.wallets;
  v_transaction public.transactions;
  v_note text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFI01';
  END IF;

  IF p_transaction_id IS NULL OR trim(p_transaction_id) = ''
     OR p_investment_id IS NULL OR trim(p_investment_id) = ''
     OR p_wallet_id IS NULL OR trim(p_wallet_id) = ''
     OR p_type NOT IN ('deposit', 'withdraw')
     OR p_amount IS NULL OR p_amount <= 0
     OR p_transaction_date IS NULL THEN
    RAISE EXCEPTION 'Invalid investment capital movement'
      USING ERRCODE = 'MFI04';
  END IF;

  -- Investment first, then Wallet: every movement uses the same lock order.
  SELECT * INTO v_investment
  FROM public.investments
  WHERE id = p_investment_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investment not found' USING ERRCODE = 'MFI02';
  END IF;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE id = p_wallet_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'MFI03';
  END IF;

  IF p_type = 'deposit' AND v_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFI05';
  END IF;

  IF p_type = 'withdraw'
     AND (
       v_investment."investedAmount" < p_amount
       OR v_investment."currentValue" < p_amount
     ) THEN
    RAISE EXCEPTION 'Insufficient investment capital/value'
      USING ERRCODE = 'MFI06';
  END IF;

  UPDATE public.wallets
  SET balance = balance + CASE
    WHEN p_type = 'deposit' THEN -p_amount
    ELSE p_amount
  END
  WHERE id = p_wallet_id AND user_id = v_user_id
  RETURNING * INTO v_wallet;

  UPDATE public.investments
  SET
    "investedAmount" = "investedAmount" + CASE
      WHEN p_type = 'deposit' THEN p_amount
      ELSE -p_amount
    END,
    "currentValue" = "currentValue" + CASE
      WHEN p_type = 'deposit' THEN p_amount
      ELSE -p_amount
    END,
    updated_at = now()
  WHERE id = p_investment_id AND user_id = v_user_id
  RETURNING * INTO v_investment;

  v_note := NULLIF(trim(COALESCE(p_note, '')), '');
  IF v_note IS NULL THEN
    v_note := CASE
      WHEN p_type = 'deposit' THEN 'Nạp vốn '
      ELSE 'Rút vốn '
    END || v_investment.name;
  END IF;

  INSERT INTO public.transactions (
    id,
    user_id,
    type,
    amount,
    "categoryId",
    "walletId",
    note,
    date,
    "transferToWalletId",
    "isRecurring",
    recurrence,
    "nextRunDate",
    transfer_reference,
    transfer_reference_type,
    source_type,
    destination_type
  ) VALUES (
    p_transaction_id,
    v_user_id,
    'transfer'::transaction_type,
    p_amount,
    '',
    p_wallet_id,
    v_note,
    p_transaction_date,
    NULL,
    false,
    NULL,
    NULL,
    p_investment_id,
    'investment',
    CASE WHEN p_type = 'deposit' THEN 'wallet' ELSE 'investment' END,
    CASE WHEN p_type = 'deposit' THEN 'investment' ELSE 'wallet' END
  )
  RETURNING * INTO v_transaction;

  RETURN v_transaction;
END;
$$;

REVOKE ALL ON FUNCTION public.create_investment_capital_movement(
  text, text, text, text, numeric, date, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_investment_capital_movement(
  text, text, text, text, numeric, date, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_investment_snapshot_atomic(
  p_investment_id text,
  p_name text,
  p_type text,
  p_symbol text,
  p_invested_amount numeric,
  p_current_value numeric,
  p_purchase_date date,
  p_notes text
)
RETURNS public.investments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.investments;
  v_row public.investments;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFI01';
  END IF;

  IF p_investment_id IS NULL OR trim(p_investment_id) = ''
     OR p_name IS NULL OR trim(p_name) = ''
     OR p_type NOT IN ('stock', 'crypto', 'fund', 'gold', 'other')
     OR p_invested_amount IS NULL OR p_invested_amount < 0
     OR p_current_value IS NULL OR p_current_value < 0 THEN
    RAISE EXCEPTION 'Invalid investment snapshot'
      USING ERRCODE = 'MFI04';
  END IF;

  SELECT * INTO v_existing
  FROM public.investments
  WHERE id = p_investment_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investment not found' USING ERRCODE = 'MFI02';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.transactions
    WHERE user_id = v_user_id
      AND transfer_reference_type = 'investment'
      AND transfer_reference = p_investment_id
  ) AND p_invested_amount IS DISTINCT FROM v_existing."investedAmount" THEN
    RAISE EXCEPTION 'Investment principal is managed by capital movement history'
      USING ERRCODE = 'MFI08';
  END IF;

  UPDATE public.investments
  SET
    name = trim(p_name),
    type = p_type::investment_type,
    symbol = NULLIF(trim(COALESCE(p_symbol, '')), ''),
    "investedAmount" = p_invested_amount,
    "currentValue" = p_current_value,
    "purchaseDate" = p_purchase_date,
    notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
    updated_at = now()
  WHERE id = p_investment_id AND user_id = v_user_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.update_investment_snapshot_atomic(
  text, text, text, text, numeric, numeric, date, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_investment_snapshot_atomic(
  text, text, text, text, numeric, numeric, date, text
) TO authenticated;
CREATE OR REPLACE FUNCTION public.delete_investment_atomic(
  p_investment_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFI01';
  END IF;

  PERFORM 1
  FROM public.investments
  WHERE id = p_investment_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investment not found' USING ERRCODE = 'MFI02';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.transactions
    WHERE user_id = v_user_id
      AND transfer_reference_type = 'investment'
      AND transfer_reference = p_investment_id
  ) THEN
    RAISE EXCEPTION 'Investment has capital movement history'
      USING ERRCODE = 'MFI07';
  END IF;

  DELETE FROM public.investments
  WHERE id = p_investment_id AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_investment_atomic(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_investment_atomic(text)
  TO authenticated;

-- ============================================================================
-- FINANCE-ENGINE-3 canonical Savings RPC definitions
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_saving_account(
  p_saving_id uuid,
  p_name text,
  p_type text,
  p_balance numeric,
  p_wallet_id text,
  p_saving_transaction_id uuid,
  p_transaction_date date,
  p_interest_rate numeric DEFAULT NULL,
  p_maturity_date date DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (saving savings, wallet wallets, saving_transaction saving_transactions)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet wallets;
  v_saving savings;
  v_saving_transaction saving_transactions;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFS01';
  END IF;

  IF p_name IS NULL OR trim(p_name) = '' THEN
    RAISE EXCEPTION 'Saving name is required' USING ERRCODE = 'MFS04';
  END IF;

  -- Matches the live savings_type CHECK constraint exactly — it does NOT
  -- allow 'other' (confirmed against the real database; the client's
  -- SavingsPage.tsx form also only ever offers these four values, so this
  -- was never reachable through the UI regardless).
  IF p_type NOT IN ('savings_account', 'term_deposit', 'certificate', 'emergency_fund') THEN
    RAISE EXCEPTION 'Invalid saving type' USING ERRCODE = 'MFS04';
  END IF;

  IF p_balance IS NULL OR p_balance <= 0 THEN
    RAISE EXCEPTION 'Initial deposit must be greater than zero' USING ERRCODE = 'MFS04';
  END IF;

  IF p_wallet_id IS NULL THEN
    RAISE EXCEPTION 'A source wallet is required' USING ERRCODE = 'MFS04';
  END IF;

  -- Lock the wallet before reading its balance — see
  -- create_finance_transaction for the same authoritative-post-lock-read
  -- rationale (never trust a client-computed "balance was sufficient").
  SELECT * INTO v_wallet FROM wallets
    WHERE id = p_wallet_id AND user_id = v_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'MFS03';
  END IF;

  IF v_wallet.balance - p_balance < 0 THEN
    RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE = 'MFS05';
  END IF;

  UPDATE wallets SET balance = balance - p_balance, updated_at = now()
    WHERE id = p_wallet_id AND user_id = v_user_id
    RETURNING * INTO v_wallet;

  -- "id" is the primary key: a retried create with the same client-supplied
  -- id (lost response, client retry) hits this INSERT's unique-violation
  -- and aborts the whole function before any further write — this is
  -- duplicate REPLAY PROTECTION, not full idempotency (a true retry would
  -- return/recover the original successful result; here it surfaces a
  -- duplicate-key error instead). Same guarantee create_finance_transaction
  -- already relies on.
  INSERT INTO savings (
    id, user_id, name, type, balance, wallet_id, interest_rate,
    maturity_date, notes
  ) VALUES (
    p_saving_id, v_user_id, trim(p_name), p_type, p_balance, p_wallet_id,
    p_interest_rate, p_maturity_date, p_notes
  )
  RETURNING * INTO v_saving;

  INSERT INTO saving_transactions (
    id, user_id, saving_id, type, amount, wallet_id, transaction_date, note
  ) VALUES (
    p_saving_transaction_id, v_user_id, v_saving.id, 'deposit', p_balance,
    p_wallet_id, p_transaction_date, 'Số dư ban đầu khi tạo khoản tiết kiệm'
  )
  RETURNING * INTO v_saving_transaction;

  RETURN QUERY SELECT v_saving, v_wallet, v_saving_transaction;
END;
$$;

REVOKE ALL ON FUNCTION public.create_saving_account FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_saving_account TO authenticated;


-- ─────────────────────────────────────────────────────────────────────────────
-- create_saving_movement
--
-- Atomically records a deposit, withdrawal, or settlement (full close) on an
-- EXISTING saving: mutates the wallet and inserts the main "transactions"
-- ledger row via create_finance_transaction (nested call, same transaction),
-- mutates savings.balance, and inserts the saving_transactions ledger row.
--
-- Settlement always closes the account for its authoritative, server-locked
-- current balance (v_saving.balance) rather than any client-supplied
-- amount — this closes a latent bug in the previous JS implementation,
-- where a manually edited settlement amount could zero the saving balance
-- while crediting the wallet with a smaller amount, silently destroying the
-- difference. p_amount is ignored when p_type = 'settlement'.
--
-- Wallet ↔ Savings is modeled as a ONE-WALLET transfer: only the wallet
-- side lives in create_finance_transaction's domain (wallets/transactions);
-- the savings side is mutated separately, right below, in this same
-- transaction. This is confirmed valid against create_finance_transaction's
-- actual body (not assumed): it requires only p_effect_wallet_id_1 to be
-- non-null ("At least one affected wallet is required"), and every check
-- involving p_effect_wallet_id_2/p_effect_delta_2 is itself gated behind
-- `IF p_effect_wallet_id_2 IS NOT NULL` — there is no code path that
-- requires a second wallet, a p_transfer_to_wallet_id, or type-specific
-- wallet-count validation for p_type = 'transfer'. Omitting
-- p_effect_wallet_id_2/p_transfer_to_wallet_id below (left at their
-- DEFAULT NULL) is therefore a semantically valid call, not a workaround.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.create_saving_movement(
  p_saving_id uuid,
  p_wallet_id text,
  p_type text,
  p_amount numeric,
  p_note text,
  p_transaction_date date,
  p_saving_transaction_id uuid,
  p_finance_transaction_id text
)
RETURNS TABLE (saving savings, wallet wallets, saving_transaction saving_transactions)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_saving savings;
  v_wallet wallets;
  v_saving_transaction saving_transactions;
  v_finance_transaction transactions;
  v_amount numeric;
  v_transfer_kind text;
  v_source_type text;
  v_destination_type text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFS01';
  END IF;

  IF p_type NOT IN ('deposit', 'withdraw', 'settlement') THEN
    RAISE EXCEPTION 'Invalid saving movement type' USING ERRCODE = 'MFS04';
  END IF;

  IF p_wallet_id IS NULL THEN
    RAISE EXCEPTION 'A wallet is required' USING ERRCODE = 'MFS04';
  END IF;

  -- Lock the saving row before the wallet (create_finance_transaction locks
  -- the wallet below) — a single, consistent savings-then-wallet lock order
  -- across every caller of this function means two concurrent movements can
  -- never deadlock against each other here.
  SELECT * INTO v_saving FROM savings
    WHERE id = p_saving_id AND user_id = v_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Saving account not found' USING ERRCODE = 'MFS03';
  END IF;

  IF p_type = 'settlement' THEN
    v_amount := v_saving.balance;
  ELSE
    v_amount := p_amount;
  END IF;

  IF v_amount IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero' USING ERRCODE = 'MFS04';
  END IF;

  IF p_type IN ('withdraw', 'settlement') AND v_amount > v_saving.balance THEN
    RAISE EXCEPTION 'Insufficient savings balance' USING ERRCODE = 'MFS02';
  END IF;

  IF p_type = 'deposit' THEN
    v_transfer_kind := 'saving_deposit';
    v_source_type := 'wallet';
    v_destination_type := 'saving';
  ELSIF p_type = 'withdraw' THEN
    v_transfer_kind := 'saving_withdraw';
    v_source_type := 'saving';
    v_destination_type := 'wallet';
  ELSE
    v_transfer_kind := 'saving_close';
    v_source_type := 'saving';
    v_destination_type := 'wallet';
  END IF;

  -- Wallet mutation + main "transactions" ledger row are delegated to the
  -- existing FINANCE-ENGINE-2 function. It performs its own wallet lock,
  -- ownership check, and authoritative balance check (raises MFE02/MFE04/
  -- MFE05 as appropriate) — none of that is duplicated here. Because this
  -- is a normal (not autonomous) function call, it executes inside the
  -- SAME transaction as this function, so its insert/update and everything
  -- below either all commit together or all roll back together.
  --
  -- p_category_id => '' matches transactions."categoryId"'s own column
  -- default (TEXT NOT NULL DEFAULT ''), not a workaround — this is the
  -- same value every existing non-categorized transfer already uses.
  -- p_transfer_reference_type/p_source_type/p_destination_type ('saving',
  -- 'wallet') are free-form text columns with no CHECK constraint in
  -- create_finance_transaction's body; the pre-migration client code
  -- already sent these exact values successfully through this same RPC.
  v_finance_transaction := public.create_finance_transaction(
    p_id                      => p_finance_transaction_id,
    p_type                    => 'transfer',
    p_amount                  => v_amount,
    p_category_id             => '',
    p_wallet_id               => p_wallet_id,
    p_note                    => p_note,
    p_date                    => p_transaction_date,
    p_effect_wallet_id_1      => p_wallet_id,
    p_effect_delta_1          => CASE WHEN p_type = 'deposit' THEN -v_amount ELSE v_amount END,
    p_transfer_reference      => v_transfer_kind || ':' || p_saving_id::text || ':' || clock_timestamp()::text,
    p_transfer_reference_type => 'saving',
    p_source_type             => v_source_type,
    p_destination_type        => v_destination_type
  );

  SELECT * INTO v_wallet FROM wallets
    WHERE id = p_wallet_id AND user_id = v_user_id;

  UPDATE savings SET
    balance = CASE
      WHEN p_type = 'settlement' THEN 0
      WHEN p_type = 'deposit' THEN balance + v_amount
      ELSE balance - v_amount
    END,
    maturity_date = CASE
      WHEN p_type = 'settlement' THEN p_transaction_date
      ELSE maturity_date
    END,
    updated_at = now()
  WHERE id = p_saving_id AND user_id = v_user_id
  RETURNING * INTO v_saving;

  INSERT INTO saving_transactions (
    id, user_id, saving_id, type, amount, wallet_id, transaction_date, note
  ) VALUES (
    p_saving_transaction_id, v_user_id, p_saving_id, p_type, v_amount,
    p_wallet_id, p_transaction_date, p_note
  )
  RETURNING * INTO v_saving_transaction;

  RETURN QUERY SELECT v_saving, v_wallet, v_saving_transaction;
END;
$$;

REVOKE ALL ON FUNCTION public.create_saving_movement FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_saving_movement TO authenticated;


-- ─────────────────────────────────────────────────────────────────────────────
-- delete_saving_account
--
-- Atomically deletes a saving account and its saving_transactions history —
-- but ONLY when its authoritative, server-locked balance is exactly zero.
-- This is the actual security/correctness boundary: a saving account with
-- money still in it can never be deleted by any client, no matter what the
-- client believes its own balance check found. SavingsPage.tsx's own
-- `balance > 0` guard is UX convenience only (immediate feedback, no round
-- trip) — this function is the authoritative one.
--
-- Uses `<> 0` rather than `> 0`: even though the live database DOES have
-- `savings_balance_check CHECK (balance >= 0)` (confirmed), rejecting any
-- nonzero balance — not just positive — remains the correct invariant
-- regardless of that constraint, and doesn't depend on it.
--
-- The live saving_transactions.saving_id -> savings.id FK is
-- ON DELETE CASCADE, meaning deleting the "savings" row alone would already
-- delete its saving_transactions history automatically. The explicit
-- `DELETE FROM saving_transactions` below is kept anyway, purely so the
-- ledger deletion is not an invisible side effect of the FK — both
-- statements are inside this one transaction regardless, so this is a
-- readability choice, not a correctness requirement.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.delete_saving_account(
  p_saving_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_saving savings;
  v_deleted_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFS01';
  END IF;

  SELECT * INTO v_saving FROM savings
    WHERE id = p_saving_id AND user_id = v_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Saving account not found' USING ERRCODE = 'MFS03';
  END IF;

  IF v_saving.balance <> 0 THEN
    RAISE EXCEPTION 'Saving balance must be zero before it can be deleted'
      USING ERRCODE = 'MFS06';
  END IF;

  DELETE FROM saving_transactions
    WHERE saving_id = p_saving_id AND user_id = v_user_id;

  DELETE FROM savings WHERE id = p_saving_id AND user_id = v_user_id
    RETURNING id INTO v_deleted_id;
  IF v_deleted_id IS NULL THEN
    RAISE EXCEPTION 'Saving account not found' USING ERRCODE = 'MFS03';
  END IF;

  RETURN v_deleted_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_saving_account FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_saving_account TO authenticated;

-- INVESTMENTS-CORRECTNESS-1
-- Atomic deletion of a Forex account and its linked cash ledger.
--
-- Why this exists:
-- The old client deleted linked forex_cash_transactions one-by-one and only
-- then deleted forex_accounts. If one middle RPC failed, earlier deletions had
-- already committed and wallet balances/history were left partially reversed.
--
-- This wrapper keeps the existing, authoritative
-- delete_forex_cash_transaction() semantics for each cash movement, but invokes
-- every deletion inside ONE outer PostgreSQL function call. PostgreSQL treats
-- the RPC as one transaction: any error rolls back every nested ledger delete,
-- wallet reversal, and the final account delete together.

create or replace function public.delete_forex_account_atomic(
  p_account_id uuid
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_transaction record;
begin
  -- Lock and authorize the account first. RLS remains an independent backstop,
  -- while the explicit user predicate prevents cross-user deletion even if
  -- policies drift later.
  perform 1
  from public.forex_accounts
  where id = p_account_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception using
      errcode = 'MFX01',
      message = 'Không tìm thấy tài khoản Forex.';
  end if;

  -- Lock the exact linked ledger set before mutating it. Each nested function
  -- reverses its own wallet effect using the same production logic already used
  -- by single-transaction deletion. A failure here aborts the OUTER RPC too.
  for v_transaction in
    select id
    from public.forex_cash_transactions
    where forex_account_id = p_account_id
      and user_id = auth.uid()
    order by created_at, id
    for update
  loop
    perform public.delete_forex_cash_transaction(p_id => v_transaction.id);
  end loop;

  delete from public.forex_accounts
  where id = p_account_id
    and user_id = auth.uid();

  if not found then
    raise exception using
      errcode = 'MFX01',
      message = 'Không tìm thấy tài khoản Forex.';
  end if;
end;
$$;

revoke all on function public.delete_forex_account_atomic(uuid) from public;
grant execute on function public.delete_forex_account_atomic(uuid) to authenticated;


-- ============================================================================
-- NETWORTH-HISTORY-1 canonical monthly Net Worth history + backup V3
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.net_worth_snapshots (
  id               uuid          NOT NULL DEFAULT gen_random_uuid(),
  user_id          uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot_month   date          NOT NULL,
  cash_and_wallets numeric       NOT NULL DEFAULT 0,
  savings          numeric       NOT NULL DEFAULT 0,
  investments      numeric       NOT NULL DEFAULT 0,
  forex            numeric       NOT NULL DEFAULT 0,
  total_assets     numeric       NOT NULL DEFAULT 0,
  total_debt       numeric       NOT NULL DEFAULT 0,
  net_worth        numeric       NOT NULL DEFAULT 0,
  captured_at      timestamptz   NOT NULL DEFAULT now(),
  created_at       timestamptz   NOT NULL DEFAULT now(),
  updated_at       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT net_worth_snapshots_pkey PRIMARY KEY (id),
  CONSTRAINT net_worth_snapshots_user_month_key UNIQUE (user_id, snapshot_month),
  CONSTRAINT net_worth_snapshots_month_bucket_check CHECK (
    snapshot_month = date_trunc('month', snapshot_month)::date
  )
);

CREATE INDEX IF NOT EXISTS net_worth_snapshots_user_month_idx
  ON public.net_worth_snapshots (user_id, snapshot_month);

ALTER TABLE public.net_worth_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS net_worth_snapshots_select ON public.net_worth_snapshots;
CREATE POLICY net_worth_snapshots_select ON public.net_worth_snapshots
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Snapshot rows are DB-maintained. Authenticated clients may read them but
-- cannot provide arbitrary component values through direct table writes.
REVOKE ALL ON TABLE public.net_worth_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.net_worth_snapshots TO authenticated;

DROP TRIGGER IF EXISTS trg_net_worth_snapshots_updated_at ON public.net_worth_snapshots;
CREATE TRIGGER trg_net_worth_snapshots_updated_at
BEFORE UPDATE ON public.net_worth_snapshots
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE OR REPLACE FUNCTION public.capture_current_net_worth_snapshot(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request_user_id uuid := auth.uid();
  v_snapshot_month date := date_trunc('month', current_date)::date;
  v_cash_and_wallets numeric := 0;
  v_savings numeric := 0;
  v_investments numeric := 0;
  v_forex numeric := 0;
  v_total_debt numeric := 0;
  v_total_assets numeric := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  -- Direct authenticated calls are limited to the caller's own account.
  -- Migration/trigger execution may have no auth.uid(), which is allowed.
  IF v_request_user_id IS NOT NULL AND v_request_user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Cannot capture Net Worth for another user'
      USING ERRCODE = 'MFW01';
  END IF;

  SELECT COALESCE(sum(w.balance), 0)
  INTO v_cash_and_wallets
  FROM public.wallets w
  WHERE w.user_id = p_user_id;

  SELECT COALESCE(sum(s.balance), 0)
  INTO v_savings
  FROM public.savings s
  WHERE s.user_id = p_user_id;

  SELECT COALESCE(sum(i."currentValue"), 0)
  INTO v_investments
  FROM public.investments i
  WHERE i.user_id = p_user_id;

  SELECT COALESCE(sum(d."remainingAmount"), 0)
  INTO v_total_debt
  FROM public.debts d
  WHERE d.user_id = p_user_id;

  -- Contract-equivalent to getForexAssetValue(): each account contributes
  -- current_equity when present; otherwise that account's net capital:
  -- deposits - withdrawals - all non-negative fees.
  SELECT COALESCE(sum(
    CASE
      WHEN fa.current_equity IS NOT NULL THEN fa.current_equity
      ELSE COALESCE((
        SELECT sum(
          CASE
            WHEN fct.type = 'deposit' THEN fct.amount
            WHEN fct.type = 'withdrawal' THEN -fct.amount
            ELSE 0
          END - GREATEST(COALESCE(fct.fee, 0), 0)
        )
        FROM public.forex_cash_transactions fct
        WHERE fct.user_id = p_user_id
          AND fct.forex_account_id = fa.id
      ), 0)
    END
  ), 0)
  INTO v_forex
  FROM public.forex_accounts fa
  WHERE fa.user_id = p_user_id;

  v_total_assets := v_cash_and_wallets + v_savings + v_investments + v_forex;

  INSERT INTO public.net_worth_snapshots (
    user_id,
    snapshot_month,
    cash_and_wallets,
    savings,
    investments,
    forex,
    total_assets,
    total_debt,
    net_worth,
    captured_at
  ) VALUES (
    p_user_id,
    v_snapshot_month,
    v_cash_and_wallets,
    v_savings,
    v_investments,
    v_forex,
    v_total_assets,
    v_total_debt,
    v_total_assets - v_total_debt,
    now()
  )
  ON CONFLICT (user_id, snapshot_month) DO UPDATE SET
    cash_and_wallets = EXCLUDED.cash_and_wallets,
    savings = EXCLUDED.savings,
    investments = EXCLUDED.investments,
    forex = EXCLUDED.forex,
    total_assets = EXCLUDED.total_assets,
    total_debt = EXCLUDED.total_debt,
    net_worth = EXCLUDED.net_worth,
    captured_at = EXCLUDED.captured_at,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.capture_current_net_worth_snapshot(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.capture_net_worth_snapshot_from_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_user_id := OLD.user_id;
  ELSE
    v_user_id := NEW.user_id;
  END IF;

  PERFORM public.capture_current_net_worth_snapshot(v_user_id);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_net_worth_snapshot_from_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_wallets_capture_net_worth ON public.wallets;
CREATE TRIGGER trg_wallets_capture_net_worth
AFTER INSERT OR UPDATE OR DELETE ON public.wallets
FOR EACH ROW EXECUTE FUNCTION public.capture_net_worth_snapshot_from_change();

DROP TRIGGER IF EXISTS trg_savings_capture_net_worth ON public.savings;
CREATE TRIGGER trg_savings_capture_net_worth
AFTER INSERT OR UPDATE OR DELETE ON public.savings
FOR EACH ROW EXECUTE FUNCTION public.capture_net_worth_snapshot_from_change();

DROP TRIGGER IF EXISTS trg_investments_capture_net_worth ON public.investments;
CREATE TRIGGER trg_investments_capture_net_worth
AFTER INSERT OR UPDATE OR DELETE ON public.investments
FOR EACH ROW EXECUTE FUNCTION public.capture_net_worth_snapshot_from_change();

DROP TRIGGER IF EXISTS trg_debts_capture_net_worth ON public.debts;
CREATE TRIGGER trg_debts_capture_net_worth
AFTER INSERT OR UPDATE OR DELETE ON public.debts
FOR EACH ROW EXECUTE FUNCTION public.capture_net_worth_snapshot_from_change();

DROP TRIGGER IF EXISTS trg_forex_accounts_capture_net_worth ON public.forex_accounts;
CREATE TRIGGER trg_forex_accounts_capture_net_worth
AFTER INSERT OR UPDATE OR DELETE ON public.forex_accounts
FOR EACH ROW EXECUTE FUNCTION public.capture_net_worth_snapshot_from_change();

DROP TRIGGER IF EXISTS trg_forex_cash_transactions_capture_net_worth ON public.forex_cash_transactions;
CREATE TRIGGER trg_forex_cash_transactions_capture_net_worth
AFTER INSERT OR UPDATE OR DELETE ON public.forex_cash_transactions
FOR EACH ROW EXECUTE FUNCTION public.capture_net_worth_snapshot_from_change();

-- One truthful baseline for existing users. No earlier month is synthesized.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT DISTINCT user_id
    FROM (
      SELECT user_id FROM public.wallets
      UNION ALL SELECT user_id FROM public.savings
      UNION ALL SELECT user_id FROM public.investments
      UNION ALL SELECT user_id FROM public.debts
      UNION ALL SELECT user_id FROM public.forex_accounts
      UNION ALL SELECT user_id FROM public.forex_cash_transactions
    ) source_users
    WHERE user_id IS NOT NULL
  LOOP
    PERFORM public.capture_current_net_worth_snapshot(r.user_id);
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- Backup V3: history is persisted user finance data.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.export_finance_backup()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFB01';
  END IF;

  RETURN jsonb_build_object(
    'format', 'myfinance-backup',
    'version', 4,
    'exported_at', now(),
    'data', jsonb_build_object(
      'wallets', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.wallets r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'categories', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.categories r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'transactions', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.transactions r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'debts', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.debts r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'goals', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.goals r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'budgets', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.budgets r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'investments', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.investments r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'savings', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.savings r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'saving_transactions', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.saving_transactions r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'forex_accounts', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.forex_accounts r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'forex_cash_transactions', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'user_id') FROM public.forex_cash_transactions r WHERE r.user_id = v_user_id), '[]'::jsonb),
      'net_worth_snapshots', COALESCE((
        SELECT jsonb_agg(to_jsonb(r) - 'user_id' ORDER BY r.snapshot_month)
        FROM public.net_worth_snapshots r
        WHERE r.user_id = v_user_id
      ), '[]'::jsonb),
      'forex_balance_snapshots', COALESCE((
        SELECT jsonb_agg(to_jsonb(r) - 'user_id' ORDER BY r.captured_at, r.id)
        FROM public.forex_balance_snapshots r
        WHERE r.user_id = v_user_id
      ), '[]'::jsonb)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.export_finance_backup() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_finance_backup() TO authenticated;

CREATE OR REPLACE FUNCTION public.restore_finance_backup(p_backup jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_data jsonb;
  v_restore_data jsonb;
  v_domain text;
  v_exported_at timestamptz;
  v_version integer;
  v_required_domains_v2 constant text[] := ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments',
    'savings','saving_transactions','forex_accounts','forex_cash_transactions'
  ];
  v_required_domains_v3 constant text[] := ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments',
    'savings','saving_transactions','forex_accounts','forex_cash_transactions',
    'net_worth_snapshots'
  ];
  v_required_domains_v4 constant text[] := ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments',
    'savings','saving_transactions','forex_accounts','forex_cash_transactions',
    'net_worth_snapshots','forex_balance_snapshots'
  ];
  v_required_domains text[];
  v_source_counts jsonb;
  v_expected_counts jsonb;
  v_actual_counts jsonb;
  v_expected_snapshot_count bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFB01';
  END IF;

  IF p_backup IS NULL OR jsonb_typeof(p_backup) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid MyFinance backup envelope' USING ERRCODE = 'MFB02';
  END IF;

  IF p_backup ?| ARRAY['pf_wallets','pf_categories','pf_transactions','pf_debts','pf_goals','pf_budgets','pf_investments'] THEN
    RAISE EXCEPTION 'Legacy incomplete backup is not restorable safely' USING ERRCODE = 'MFB04';
  END IF;

  IF p_backup->>'format' IS DISTINCT FROM 'myfinance-backup' THEN
    RAISE EXCEPTION 'Invalid MyFinance backup format' USING ERRCODE = 'MFB02';
  END IF;

  IF jsonb_typeof(p_backup->'version') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Backup version is missing or invalid' USING ERRCODE = 'MFB02';
  END IF;

  v_version := (p_backup->>'version')::integer;
  IF v_version NOT IN (2, 3, 4) THEN
    RAISE EXCEPTION 'Unsupported MyFinance backup version: %', p_backup->>'version' USING ERRCODE = 'MFB03';
  END IF;

  IF jsonb_typeof(p_backup->'exported_at') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'Backup exported_at is missing or invalid' USING ERRCODE = 'MFB02';
  END IF;

  BEGIN
    v_exported_at := (p_backup->>'exported_at')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Backup exported_at is not a valid timestamp' USING ERRCODE = 'MFB02';
  END;

  v_data := p_backup->'data';
  IF jsonb_typeof(v_data) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Backup data object is missing' USING ERRCODE = 'MFB02';
  END IF;

  v_required_domains := CASE
    WHEN v_version = 2 THEN v_required_domains_v2
    WHEN v_version = 3 THEN v_required_domains_v3
    ELSE v_required_domains_v4
  END;

  FOREACH v_domain IN ARRAY v_required_domains
  LOOP
    IF NOT (v_data ? v_domain) OR jsonb_typeof(v_data->v_domain) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Backup domain % is missing or is not an array', v_domain USING ERRCODE = 'MFB02';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_data->v_domain) item(value)
      WHERE jsonb_typeof(item.value) IS DISTINCT FROM 'object'
    ) THEN
      RAISE EXCEPTION 'Backup domain % contains a non-object row', v_domain USING ERRCODE = 'MFB02';
    END IF;
  END LOOP;

  IF v_version = 2 THEN
    v_data := v_data || jsonb_build_object(
      'net_worth_snapshots', '[]'::jsonb,
      'forex_balance_snapshots', '[]'::jsonb
    );
  ELSIF v_version = 3 THEN
    v_data := v_data || jsonb_build_object(
      'forex_balance_snapshots', '[]'::jsonb
    );
  END IF;

  SELECT jsonb_object_agg(
    domain.key,
    COALESCE((
      SELECT jsonb_agg(item.value || jsonb_build_object('user_id', v_user_id))
      FROM jsonb_array_elements(domain.value) item(value)
    ), '[]'::jsonb)
  )
  INTO v_restore_data
  FROM jsonb_each(v_data) domain(key, value);

  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.wallets, v_restore_data->'wallets');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.categories, v_restore_data->'categories');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.transactions, v_restore_data->'transactions');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.debts, v_restore_data->'debts');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.goals, v_restore_data->'goals');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.budgets, v_restore_data->'budgets');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.investments, v_restore_data->'investments');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.savings, v_restore_data->'savings');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.saving_transactions, v_restore_data->'saving_transactions');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.forex_accounts, v_restore_data->'forex_accounts');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.forex_cash_transactions, v_restore_data->'forex_cash_transactions');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.net_worth_snapshots, v_restore_data->'net_worth_snapshots');
  PERFORM 1 FROM jsonb_populate_recordset(NULL::public.forex_balance_snapshots, v_restore_data->'forex_balance_snapshots');

  v_source_counts := jsonb_build_object(
    'wallets', jsonb_array_length(v_data->'wallets'),
    'categories', jsonb_array_length(v_data->'categories'),
    'transactions', jsonb_array_length(v_data->'transactions'),
    'debts', jsonb_array_length(v_data->'debts'),
    'goals', jsonb_array_length(v_data->'goals'),
    'budgets', jsonb_array_length(v_data->'budgets'),
    'investments', jsonb_array_length(v_data->'investments'),
    'savings', jsonb_array_length(v_data->'savings'),
    'saving_transactions', jsonb_array_length(v_data->'saving_transactions'),
    'forex_accounts', jsonb_array_length(v_data->'forex_accounts'),
    'forex_cash_transactions', jsonb_array_length(v_data->'forex_cash_transactions'),
    'net_worth_snapshots', jsonb_array_length(v_data->'net_worth_snapshots'),
    'forex_balance_snapshots', jsonb_array_length(v_data->'forex_balance_snapshots')
  );

  LOCK TABLE
    public.forex_balance_snapshots,
    public.saving_transactions,
    public.forex_cash_transactions,
    public.transactions,
    public.budgets,
    public.categories,
    public.savings,
    public.forex_accounts,
    public.wallets,
    public.debts,
    public.goals,
    public.investments,
    public.net_worth_snapshots
  IN SHARE ROW EXCLUSIVE MODE;

  DELETE FROM public.forex_balance_snapshots WHERE user_id = v_user_id;
  DELETE FROM public.saving_transactions WHERE user_id = v_user_id;
  DELETE FROM public.forex_cash_transactions WHERE user_id = v_user_id;
  DELETE FROM public.transactions WHERE user_id = v_user_id;
  DELETE FROM public.budgets WHERE user_id = v_user_id;
  DELETE FROM public.goals WHERE user_id = v_user_id;
  DELETE FROM public.debts WHERE user_id = v_user_id;
  DELETE FROM public.investments WHERE user_id = v_user_id;
  DELETE FROM public.savings WHERE user_id = v_user_id;
  DELETE FROM public.forex_accounts WHERE user_id = v_user_id;
  DELETE FROM public.categories WHERE user_id = v_user_id;
  DELETE FROM public.wallets WHERE user_id = v_user_id;

  INSERT INTO public.wallets SELECT * FROM jsonb_populate_recordset(NULL::public.wallets, v_restore_data->'wallets');
  INSERT INTO public.categories SELECT * FROM jsonb_populate_recordset(NULL::public.categories, v_restore_data->'categories');
  INSERT INTO public.debts SELECT * FROM jsonb_populate_recordset(NULL::public.debts, v_restore_data->'debts');
  INSERT INTO public.goals SELECT * FROM jsonb_populate_recordset(NULL::public.goals, v_restore_data->'goals');
  INSERT INTO public.budgets SELECT * FROM jsonb_populate_recordset(NULL::public.budgets, v_restore_data->'budgets');
  INSERT INTO public.investments SELECT * FROM jsonb_populate_recordset(NULL::public.investments, v_restore_data->'investments');
  INSERT INTO public.forex_accounts SELECT * FROM jsonb_populate_recordset(NULL::public.forex_accounts, v_restore_data->'forex_accounts');
  INSERT INTO public.savings SELECT * FROM jsonb_populate_recordset(NULL::public.savings, v_restore_data->'savings');
  INSERT INTO public.transactions SELECT * FROM jsonb_populate_recordset(NULL::public.transactions, v_restore_data->'transactions');
  INSERT INTO public.saving_transactions SELECT * FROM jsonb_populate_recordset(NULL::public.saving_transactions, v_restore_data->'saving_transactions');
  INSERT INTO public.forex_cash_transactions SELECT * FROM jsonb_populate_recordset(NULL::public.forex_cash_transactions, v_restore_data->'forex_cash_transactions');
  INSERT INTO public.forex_balance_snapshots
    SELECT * FROM jsonb_populate_recordset(NULL::public.forex_balance_snapshots, v_restore_data->'forex_balance_snapshots');

  DELETE FROM public.net_worth_snapshots WHERE user_id = v_user_id;
  INSERT INTO public.net_worth_snapshots
    SELECT * FROM jsonb_populate_recordset(NULL::public.net_worth_snapshots, v_restore_data->'net_worth_snapshots');

  IF NOT EXISTS (SELECT 1 FROM public.net_worth_snapshots WHERE user_id = v_user_id)
     AND (
       EXISTS (SELECT 1 FROM public.wallets WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.savings WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.investments WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.debts WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.forex_accounts WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.forex_cash_transactions WHERE user_id = v_user_id)
     )
  THEN
    PERFORM public.capture_current_net_worth_snapshot(v_user_id);
  END IF;

  v_expected_snapshot_count := (v_source_counts->>'net_worth_snapshots')::bigint;
  IF v_expected_snapshot_count = 0
     AND (
       EXISTS (SELECT 1 FROM public.wallets WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.savings WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.investments WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.debts WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.forex_accounts WHERE user_id = v_user_id)
       OR EXISTS (SELECT 1 FROM public.forex_cash_transactions WHERE user_id = v_user_id)
     )
  THEN
    v_expected_snapshot_count := 1;
  END IF;

  v_expected_counts := v_source_counts || jsonb_build_object(
    'net_worth_snapshots', v_expected_snapshot_count
  );

  SELECT jsonb_build_object(
    'wallets', (SELECT count(*) FROM public.wallets WHERE user_id = v_user_id),
    'categories', (SELECT count(*) FROM public.categories WHERE user_id = v_user_id),
    'transactions', (SELECT count(*) FROM public.transactions WHERE user_id = v_user_id),
    'debts', (SELECT count(*) FROM public.debts WHERE user_id = v_user_id),
    'goals', (SELECT count(*) FROM public.goals WHERE user_id = v_user_id),
    'budgets', (SELECT count(*) FROM public.budgets WHERE user_id = v_user_id),
    'investments', (SELECT count(*) FROM public.investments WHERE user_id = v_user_id),
    'savings', (SELECT count(*) FROM public.savings WHERE user_id = v_user_id),
    'saving_transactions', (SELECT count(*) FROM public.saving_transactions WHERE user_id = v_user_id),
    'forex_accounts', (SELECT count(*) FROM public.forex_accounts WHERE user_id = v_user_id),
    'forex_cash_transactions', (SELECT count(*) FROM public.forex_cash_transactions WHERE user_id = v_user_id),
    'net_worth_snapshots', (SELECT count(*) FROM public.net_worth_snapshots WHERE user_id = v_user_id),
    'forex_balance_snapshots', (SELECT count(*) FROM public.forex_balance_snapshots WHERE user_id = v_user_id)
  )
  INTO v_actual_counts;

  IF v_actual_counts IS DISTINCT FROM v_expected_counts THEN
    RAISE EXCEPTION 'Restore verification failed. expected=%, actual=%',
      v_expected_counts, v_actual_counts
      USING ERRCODE = 'MFB05';
  END IF;

  RETURN jsonb_build_object(
    'restored', true,
    'verified', true,
    'source_version', v_version,
    'source_exported_at', v_exported_at,
    'source_counts', v_source_counts,
    'counts', v_actual_counts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.restore_finance_backup(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_finance_backup(jsonb) TO authenticated;

-- --------------------------------------------------------------------------
-- Demo seed fail-closed: snapshot history proves prior finance usage.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_finance_demo_data(p_seed jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_category_count bigint;
  v_default_category_shape_count bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated'
      USING ERRCODE = 'MFD01';
  END IF;

  -- Serialize competing first-login/page-mount seed calls for this user.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('myfinance-demo-seed:' || v_user_id::text, 0)
  );

  -- Auto-seed is a rare first-login operation. Freeze the complete finance
  -- write surface for the short authoritative check + atomic restore window.
  LOCK TABLE
    public.saving_transactions,
    public.forex_cash_transactions,
    public.transactions,
    public.budgets,
    public.categories,
    public.savings,
    public.forex_accounts,
    public.wallets,
    public.debts,
    public.goals,
    public.investments
  IN SHARE ROW EXCLUSIVE MODE;

  -- Any persisted finance row outside Categories proves that this is not a
  -- pristine first-login bootstrap. Fail closed and preserve the user's data.
  IF EXISTS (SELECT 1 FROM public.net_worth_snapshots WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.wallets WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.transactions WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.debts WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.goals WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.budgets WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.investments WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.savings WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.saving_transactions WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.forex_accounts WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.forex_cash_transactions WHERE user_id = v_user_id)
  THEN
    RETURN false;
  END IF;

  -- DB-SSOT-1 creates 15 default categories synchronously from the auth.users
  -- signup trigger. Those rows are bootstrap scaffolding, not user-entered
  -- finance data. Preserve historical first-login demo behavior ONLY when the
  -- Categories table is either empty or is exactly that untouched baseline.
  SELECT count(*)
  INTO v_category_count
  FROM public.categories
  WHERE user_id = v_user_id;

  IF v_category_count > 0 THEN
    IF v_category_count <> 15 THEN
      RETURN false;
    END IF;

    -- Every row must match one canonical signup tuple and remain untouched in
    -- every mutable/default field. A renamed, reclassified, recurring, or
    -- otherwise edited category makes the account ineligible for auto-seed.
    IF EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.user_id = v_user_id
        AND (
          c.financial_group IS NOT NULL
          OR c.is_recurring IS DISTINCT FROM false
          OR c.recurrence IS NOT NULL
          OR c.default_amount IS NOT NULL
          OR c.default_wallet_id IS NOT NULL
          OR c.next_run_date IS NOT NULL
          OR NOT EXISTS (
            SELECT 1
            FROM (
              VALUES
                ('Lương',         'income',  'income'),
                ('Thưởng',        'income',  'income'),
                ('Freelance',      'income',  'income'),
                ('Đầu tư',        'income',  'income'),
                ('Thu nhập khác', 'income',  'income'),
                ('Ăn uống',       'expense', 'variable'),
                ('Nhà ở',         'expense', 'fixed'),
                ('Di chuyển',     'expense', 'variable'),
                ('Mua sắm',       'expense', 'variable'),
                ('Sức khỏe',      'expense', 'variable'),
                ('Giáo dục',      'expense', 'fixed'),
                ('Giải trí',      'expense', 'variable'),
                ('Hóa đơn & phí', 'expense', 'fixed'),
                ('Tiết kiệm',     'expense', 'saving'),
                ('Khác',          'expense', 'variable')
            ) AS expected(name, type, planning_group)
            WHERE expected.name = c.name
              AND expected.type = c.type::text
              AND expected.planning_group IS NOT DISTINCT FROM c.planning_group
          )
        )
    ) THEN
      RETURN false;
    END IF;

    -- Count alone plus "each row is allowed" would still permit duplicates
    -- replacing a missing default tuple. Require all 15 canonical shapes.
    SELECT count(
      DISTINCT (c.name, c.type::text, c.planning_group)
    )
    INTO v_default_category_shape_count
    FROM public.categories c
    WHERE c.user_id = v_user_id;

    IF v_default_category_shape_count <> 15 THEN
      RETURN false;
    END IF;
  END IF;

  -- NETWORTH-HISTORY-1/FINANCE-DATA-2 validates the versioned envelope and all mandatory arrays before
  -- its first destructive write. Nested in this same transaction, any later
  -- error rolls back every seeded domain together.
  PERFORM public.restore_finance_backup(p_seed);

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_finance_demo_data(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_finance_demo_data(jsonb) TO authenticated;


CREATE OR REPLACE FUNCTION public.clone_previous_month_budgets_atomic(
  p_target_month text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_target_date date;
  v_source_month text;
  v_source public.budgets%ROWTYPE;
  v_new_id public.budgets.id%TYPE;
  v_cloned integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFBG1';
  END IF;

  IF p_target_month IS NULL
     OR p_target_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Invalid target month' USING ERRCODE = 'MFBG2';
  END IF;

  v_target_date := to_date(p_target_month || '-01', 'YYYY-MM-DD');
  v_source_month := to_char(v_target_date - interval '1 month', 'YYYY-MM');

  -- Normal INSERT/UPDATE/DELETE obtains ROW EXCLUSIVE. SHARE ROW EXCLUSIVE
  -- conflicts with it, giving this low-frequency bulk clone a stable target
  -- snapshot and preventing a concurrent manual budget write from racing the
  -- NOT EXISTS check. RLS remains active because this is SECURITY INVOKER.
  LOCK TABLE public.budgets IN SHARE ROW EXCLUSIVE MODE;

  FOR v_source IN
    SELECT source_budget.*
    FROM public.budgets AS source_budget
    WHERE source_budget.user_id = v_user_id
      AND source_budget.month = v_source_month
      AND NOT EXISTS (
        SELECT 1
        FROM public.budgets AS target_budget
        WHERE target_budget.user_id = v_user_id
          AND target_budget.month = p_target_month
          AND target_budget."categoryId" = source_budget."categoryId"
      )
    ORDER BY source_budget.created_at, source_budget.id
  LOOP
    -- %TYPE keeps this assignment valid whether the canonical id column is
    -- text or uuid. PL/pgSQL applies the destination-column assignment cast.
    v_new_id := gen_random_uuid();

    INSERT INTO public.budgets (
      id,
      user_id,
      "categoryId",
      month,
      "limitAmount",
      "rolloverAmount"
    )
    VALUES (
      v_new_id,
      v_user_id,
      v_source."categoryId",
      p_target_month,
      v_source."limitAmount",
      0
    );

    v_cloned := v_cloned + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'cloned', v_cloned,
    'source_month', v_source_month,
    'target_month', p_target_month,
    'verified', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.clone_previous_month_budgets_atomic(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clone_previous_month_budgets_atomic(text)
  TO authenticated;


-- End of canonical schema.

-- BEGIN HOUSEHOLD-IDENTITY-1 CANONICAL OVERLAY
-- Fresh-install parity for the production forward migration.
-- ---------------------------------------------------------------------------
-- Household identity core
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.households (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid        NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name          text        NOT NULL DEFAULT 'Gia đình MyFinance',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT households_name_nonempty CHECK (trim(name) <> '')
);

CREATE TABLE IF NOT EXISTS public.household_members (
  household_id uuid        NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id      uuid        NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role         text        NOT NULL,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, user_id),
  CONSTRAINT household_members_role_check CHECK (role IN ('owner','member','viewer'))
);

CREATE TABLE IF NOT EXISTS public.household_invites (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid        NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  email        text        NOT NULL,
  role         text        NOT NULL DEFAULT 'member',
  status       text        NOT NULL DEFAULT 'pending',
  invited_by   uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accepted_by  uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at  timestamptz,
  expires_at   timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT household_invites_email_nonempty CHECK (trim(email) <> ''),
  CONSTRAINT household_invites_role_check CHECK (role IN ('member','viewer')),
  CONSTRAINT household_invites_status_check CHECK (status IN ('pending','accepted','revoked','expired'))
);

CREATE UNIQUE INDEX IF NOT EXISTS household_invites_one_pending_email_idx
  ON public.household_invites (household_id, lower(email))
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS household_members_user_idx
  ON public.household_members (user_id);
CREATE INDEX IF NOT EXISTS household_invites_email_status_idx
  ON public.household_invites (lower(email), status, expires_at DESC);

DROP TRIGGER IF EXISTS trg_households_updated_at ON public.households;
CREATE TRIGGER trg_households_updated_at
BEFORE UPDATE ON public.households
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS trg_household_invites_updated_at ON public.household_invites;
CREATE TRIGGER trg_household_invites_updated_at
BEFORE UPDATE ON public.household_invites
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE OR REPLACE FUNCTION public.current_household_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT hm.household_id
  FROM public.household_members hm
  WHERE hm.user_id = auth.uid()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_household_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT hm.role
  FROM public.household_members hm
  WHERE hm.user_id = auth.uid()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_finance_scope_owner_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = auth.uid()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_finance_write_owner_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = auth.uid()
    AND hm.role IN ('owner','member')
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_finance_admin_owner_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = auth.uid()
    AND hm.role = 'owner'
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_household_can_write()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.current_finance_write_owner_user_id() IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION public.current_household_is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.current_finance_admin_owner_user_id() IS NOT NULL
$$;

REVOKE ALL ON FUNCTION public.current_household_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_household_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_finance_scope_owner_user_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_finance_write_owner_user_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_finance_admin_owner_user_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_household_can_write() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_household_is_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_household_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_household_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_finance_scope_owner_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_finance_write_owner_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_finance_admin_owner_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_household_can_write() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_household_is_owner() TO authenticated;

-- ---------------------------------------------------------------------------
-- Bootstrap helpers and existing-user migration
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_categories_for_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR EXISTS (SELECT 1 FROM public.categories WHERE user_id = p_user_id) THEN
    RETURN;
  END IF;

  INSERT INTO public.categories (id, user_id, name, type, planning_group) VALUES
    (gen_random_uuid()::text, p_user_id, 'Lương',          'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Thưởng',         'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Freelance',       'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Đầu tư',         'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Thu nhập khác',  'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Ăn uống',        'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Nhà ở',          'expense', 'fixed'),
    (gen_random_uuid()::text, p_user_id, 'Di chuyển',      'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Mua sắm',        'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Sức khỏe',       'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Giáo dục',       'expense', 'fixed'),
    (gen_random_uuid()::text, p_user_id, 'Giải trí',       'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Hóa đơn & phí', 'expense', 'fixed'),
    (gen_random_uuid()::text, p_user_id, 'Tiết kiệm',      'expense', 'saving'),
    (gen_random_uuid()::text, p_user_id, 'Khác',           'expense', 'variable');
END;
$$;
REVOKE ALL ON FUNCTION public.seed_default_categories_for_user(uuid) FROM PUBLIC, anon, authenticated;

INSERT INTO public.households (owner_user_id, name)
SELECT
  u.id,
  COALESCE(NULLIF(trim(u.raw_user_meta_data->>'name'), ''), NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''), 'Gia đình MyFinance')
FROM auth.users u
ON CONFLICT (owner_user_id) DO NOTHING;

INSERT INTO public.household_members (household_id, user_id, role)
SELECT h.id, h.owner_user_id, 'owner'
FROM public.households h
LEFT JOIN public.household_members hm ON hm.user_id = h.owner_user_id
WHERE hm.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_current_household()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_household_id uuid;
  v_name text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  SELECT hm.household_id
  INTO v_household_id
  FROM public.household_members hm
  WHERE hm.user_id = v_user_id
  LIMIT 1;

  IF v_household_id IS NOT NULL THEN
    RETURN v_household_id;
  END IF;

  SELECT COALESCE(
    NULLIF(trim(u.raw_user_meta_data->>'name'), ''),
    NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
    'Gia đình MyFinance'
  )
  INTO v_name
  FROM auth.users u
  WHERE u.id = v_user_id;

  INSERT INTO public.households (owner_user_id, name)
  VALUES (v_user_id, COALESCE(v_name, 'Gia đình MyFinance'))
  ON CONFLICT (owner_user_id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id
  RETURNING id INTO v_household_id;

  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_household_id, v_user_id, 'owner')
  ON CONFLICT (user_id) DO UPDATE
    SET household_id = EXCLUDED.household_id, role = 'owner';

  PERFORM public.seed_default_categories_for_user(v_user_id);
  RETURN v_household_id;
END;
$$;
REVOKE ALL ON FUNCTION public.ensure_current_household() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_current_household() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_finance_scope_owner_user_id()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_owner_user_id uuid;
BEGIN
  v_household_id := public.ensure_current_household();
  SELECT h.owner_user_id INTO v_owner_user_id
  FROM public.households h
  WHERE h.id = v_household_id;
  RETURN v_owner_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.get_finance_scope_owner_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_scope_owner_user_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_current_household_context()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_household_id uuid;
  v_role text;
  v_email text;
  v_context jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  v_household_id := public.ensure_current_household();
  SELECT hm.role INTO v_role
  FROM public.household_members hm
  WHERE hm.household_id = v_household_id AND hm.user_id = v_user_id;
  SELECT lower(COALESCE(u.email, '')) INTO v_email FROM auth.users u WHERE u.id = v_user_id;

  SELECT jsonb_build_object(
    'household', jsonb_build_object(
      'id', h.id,
      'name', h.name,
      'owner_user_id', h.owner_user_id,
      'created_at', h.created_at,
      'updated_at', h.updated_at
    ),
    'role', v_role,
    'finance_owner_user_id', h.owner_user_id,
    'members', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', hm.user_id,
        'email', COALESCE(u.email, ''),
        'role', hm.role,
        'joined_at', hm.joined_at
      ) ORDER BY CASE hm.role WHEN 'owner' THEN 0 WHEN 'member' THEN 1 ELSE 2 END, hm.joined_at)
      FROM public.household_members hm
      LEFT JOIN auth.users u ON u.id = hm.user_id
      WHERE hm.household_id = h.id
    ), '[]'::jsonb),
    'invites', CASE WHEN v_role = 'owner' THEN COALESCE((
      SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at DESC)
      FROM public.household_invites i
      WHERE i.household_id = h.id AND i.status = 'pending' AND i.expires_at > now()
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'pending_invite', (
      SELECT to_jsonb(i)
      FROM public.household_invites i
      WHERE lower(i.email) = v_email
        AND i.status = 'pending'
        AND i.expires_at > now()
        AND i.household_id <> h.id
      ORDER BY i.created_at DESC
      LIMIT 1
    )
  )
  INTO v_context
  FROM public.households h
  WHERE h.id = v_household_id;

  RETURN v_context;
END;
$$;
REVOKE ALL ON FUNCTION public.get_current_household_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_current_household_context() TO authenticated;

CREATE OR REPLACE FUNCTION public.create_household_invite(p_email text, p_role text DEFAULT 'member')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_household_id uuid;
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_invite public.household_invites%rowtype;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;
  IF NOT public.current_household_is_owner() THEN
    RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04';
  END IF;
  IF v_email = '' OR position('@' IN v_email) <= 1 THEN
    RAISE EXCEPTION 'Invalid invite email' USING ERRCODE = 'MFH05';
  END IF;
  IF p_role NOT IN ('member','viewer') THEN
    RAISE EXCEPTION 'Invalid household role' USING ERRCODE = 'MFH03';
  END IF;

  v_household_id := public.current_household_id();
  IF EXISTS (
    SELECT 1
    FROM public.household_members hm
    JOIN auth.users u ON u.id = hm.user_id
    WHERE hm.household_id = v_household_id AND lower(COALESCE(u.email, '')) = v_email
  ) THEN
    RAISE EXCEPTION 'User is already a household member' USING ERRCODE = 'MFH06';
  END IF;

  UPDATE public.household_invites
  SET status = 'expired', updated_at = now()
  WHERE household_id = v_household_id
    AND lower(email) = v_email
    AND status = 'pending'
    AND expires_at <= now();

  INSERT INTO public.household_invites (household_id, email, role, status, invited_by)
  VALUES (v_household_id, v_email, p_role, 'pending', v_user_id)
  ON CONFLICT (household_id, lower(email)) WHERE status = 'pending'
  DO UPDATE SET
    role = EXCLUDED.role,
    invited_by = EXCLUDED.invited_by,
    expires_at = now() + interval '14 days',
    updated_at = now()
  RETURNING * INTO v_invite;

  RETURN to_jsonb(v_invite);
END;
$$;
REVOKE ALL ON FUNCTION public.create_household_invite(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_household_invite(text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_current_household_invite()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_email_confirmed_at timestamptz;
  v_invite public.household_invites%rowtype;
  v_current_household_id uuid;
  v_current_role text;
  v_current_owner uuid;
  v_member_count bigint;
  v_category_count bigint;
  v_distinct_category_count bigint;
  v_non_default_category_count bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;
  SELECT lower(COALESCE(u.email, '')), u.email_confirmed_at
  INTO v_email, v_email_confirmed_at
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_email = '' OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Confirmed email required' USING ERRCODE = 'MFH10';
  END IF;

  SELECT * INTO v_invite
  FROM public.household_invites i
  WHERE lower(i.email) = v_email
    AND i.status = 'pending'
    AND i.expires_at > now()
  ORDER BY i.created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending household invite not found' USING ERRCODE = 'MFH07';
  END IF;

  SELECT hm.household_id, hm.role, h.owner_user_id
  INTO v_current_household_id, v_current_role, v_current_owner
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = v_user_id
  LIMIT 1;

  IF v_current_household_id = v_invite.household_id THEN
    UPDATE public.household_invites
    SET status = 'accepted', accepted_by = v_user_id, accepted_at = now(), updated_at = now()
    WHERE id = v_invite.id;
    RETURN jsonb_build_object('accepted', true, 'household_id', v_invite.household_id);
  END IF;

  -- Fail closed: automatic joining is only allowed from the pristine personal
  -- bootstrap workspace. HOUSEHOLD-IDENTITY-1 deliberately does not invent a
  -- merge algorithm for two independent finance histories.
  IF v_current_household_id IS NULL
     OR v_current_role <> 'owner'
     OR v_current_owner IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Existing workspace cannot be auto-merged' USING ERRCODE = 'MFH08';
  END IF;

  SELECT count(*) INTO v_member_count
  FROM public.household_members hm
  WHERE hm.household_id = v_current_household_id;
  IF v_member_count <> 1 THEN
    RAISE EXCEPTION 'Existing workspace cannot be auto-merged' USING ERRCODE = 'MFH08';
  END IF;

  IF EXISTS (SELECT 1 FROM public.wallets WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.transactions WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.debts WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.goals WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.budgets WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.investments WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.savings WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.saving_transactions WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.forex_accounts WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.forex_cash_transactions WHERE user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.net_worth_snapshots WHERE user_id = v_user_id)
  THEN
    RAISE EXCEPTION 'Existing workspace contains finance data' USING ERRCODE = 'MFH08';
  END IF;

  SELECT count(*), count(DISTINCT c.name)
  INTO v_category_count, v_distinct_category_count
  FROM public.categories c
  WHERE c.user_id = v_user_id;

  SELECT count(*) INTO v_non_default_category_count
  FROM public.categories c
  WHERE c.user_id = v_user_id
    AND NOT (
      (c.name = 'Lương' AND c.type = 'income' AND c.planning_group = 'income') OR
      (c.name = 'Thưởng' AND c.type = 'income' AND c.planning_group = 'income') OR
      (c.name = 'Freelance' AND c.type = 'income' AND c.planning_group = 'income') OR
      (c.name = 'Đầu tư' AND c.type = 'income' AND c.planning_group = 'income') OR
      (c.name = 'Thu nhập khác' AND c.type = 'income' AND c.planning_group = 'income') OR
      (c.name = 'Ăn uống' AND c.type = 'expense' AND c.planning_group = 'variable') OR
      (c.name = 'Nhà ở' AND c.type = 'expense' AND c.planning_group = 'fixed') OR
      (c.name = 'Di chuyển' AND c.type = 'expense' AND c.planning_group = 'variable') OR
      (c.name = 'Mua sắm' AND c.type = 'expense' AND c.planning_group = 'variable') OR
      (c.name = 'Sức khỏe' AND c.type = 'expense' AND c.planning_group = 'variable') OR
      (c.name = 'Giáo dục' AND c.type = 'expense' AND c.planning_group = 'fixed') OR
      (c.name = 'Giải trí' AND c.type = 'expense' AND c.planning_group = 'variable') OR
      (c.name = 'Hóa đơn & phí' AND c.type = 'expense' AND c.planning_group = 'fixed') OR
      (c.name = 'Tiết kiệm' AND c.type = 'expense' AND c.planning_group = 'saving') OR
      (c.name = 'Khác' AND c.type = 'expense' AND c.planning_group = 'variable')
    )
    OR c.financial_group IS NOT NULL
    OR c.is_recurring IS DISTINCT FROM false
    OR c.recurrence IS NOT NULL
    OR c.default_amount IS NOT NULL
    OR c.default_wallet_id IS NOT NULL
    OR c.next_run_date IS NOT NULL;

  IF v_category_count <> 15
     OR v_distinct_category_count <> 15
     OR v_non_default_category_count > 0 THEN
    RAISE EXCEPTION 'Existing workspace contains custom categories' USING ERRCODE = 'MFH08';
  END IF;

  DELETE FROM public.categories WHERE user_id = v_user_id;
  DELETE FROM public.household_members WHERE user_id = v_user_id;
  DELETE FROM public.households WHERE id = v_current_household_id;

  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_invite.household_id, v_user_id, v_invite.role)
  ON CONFLICT (user_id) DO UPDATE
    SET household_id = EXCLUDED.household_id, role = EXCLUDED.role, joined_at = now();

  UPDATE public.household_invites
  SET status = 'accepted', accepted_by = v_user_id, accepted_at = now(), updated_at = now()
  WHERE id = v_invite.id;

  RETURN jsonb_build_object('accepted', true, 'household_id', v_invite.household_id);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_current_household_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_current_household_invite() TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_household_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01'; END IF;
  IF NOT public.current_household_is_owner() THEN RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04'; END IF;
  v_household_id := public.current_household_id();
  UPDATE public.household_invites
  SET status = 'revoked', updated_at = now()
  WHERE id = p_invite_id AND household_id = v_household_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite not found' USING ERRCODE = 'MFH07'; END IF;
  RETURN jsonb_build_object('revoked', true, 'invite_id', p_invite_id);
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_household_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_household_invite(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_household_member(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_owner_user_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01'; END IF;
  IF NOT public.current_household_is_owner() THEN RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04'; END IF;
  SELECT h.id, h.owner_user_id INTO v_household_id, v_owner_user_id
  FROM public.households h WHERE h.id = public.current_household_id();
  IF p_user_id IS NULL OR p_user_id = v_owner_user_id THEN
    RAISE EXCEPTION 'Household owner cannot be removed' USING ERRCODE = 'MFH09';
  END IF;
  DELETE FROM public.household_members WHERE household_id = v_household_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'MFH02'; END IF;
  RETURN jsonb_build_object('removed', true, 'user_id', p_user_id);
END;
$$;
REVOKE ALL ON FUNCTION public.remove_household_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_household_member(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_household_member_role(p_user_id uuid, p_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_owner_user_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01'; END IF;
  IF NOT public.current_household_is_owner() THEN RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04'; END IF;
  IF p_role NOT IN ('member','viewer') THEN RAISE EXCEPTION 'Invalid household role' USING ERRCODE = 'MFH03'; END IF;
  SELECT h.id, h.owner_user_id INTO v_household_id, v_owner_user_id
  FROM public.households h WHERE h.id = public.current_household_id();
  IF p_user_id IS NULL OR p_user_id = v_owner_user_id THEN
    RAISE EXCEPTION 'Household owner role cannot be changed' USING ERRCODE = 'MFH09';
  END IF;
  UPDATE public.household_members SET role = p_role
  WHERE household_id = v_household_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'MFH02'; END IF;
  RETURN jsonb_build_object('updated', true, 'user_id', p_user_id, 'role', p_role);
END;
$$;
REVOKE ALL ON FUNCTION public.set_household_member_role(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_household_member_role(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rename_current_household(p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := trim(COALESCE(p_name, ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01'; END IF;
  IF NOT public.current_household_is_owner() THEN RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04'; END IF;
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Invalid household name' USING ERRCODE = 'MFH05'; END IF;
  UPDATE public.households SET name = v_name WHERE id = public.current_household_id();
  RETURN jsonb_build_object('updated', true, 'name', v_name);
END;
$$;
REVOKE ALL ON FUNCTION public.rename_current_household(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rename_current_household(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Household and finance RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_invites ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('households','household_members','household_invites')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

CREATE POLICY households_select ON public.households
  FOR SELECT TO authenticated
  USING (id = public.current_household_id());
CREATE POLICY household_members_select ON public.household_members
  FOR SELECT TO authenticated
  USING (household_id = public.current_household_id());
CREATE POLICY household_invites_select ON public.household_invites
  FOR SELECT TO authenticated
  USING (household_id = public.current_household_id() AND public.current_household_is_owner());

REVOKE ALL ON TABLE public.households, public.household_members, public.household_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.households, public.household_members TO authenticated;

DO $$
DECLARE
  t text;
  r record;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'wallets','categories','transactions','debts','goals','budgets','investments',
    'savings','saving_transactions','forex_accounts','forex_cash_transactions'
  ]
  LOOP
    FOR r IN
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, t);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (user_id = public.current_finance_scope_owner_user_id())',
      t || '_household_select', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = public.current_finance_write_owner_user_id())',
      t || '_household_insert', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (user_id = public.current_finance_write_owner_user_id()) WITH CHECK (user_id = public.current_finance_write_owner_user_id())',
      t || '_household_update', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (user_id = public.current_finance_write_owner_user_id())',
      t || '_household_delete', t
    );
  END LOOP;
END $$;

-- Preserve the stricter referenced-owner checks for the two ledger tables.
DROP POLICY IF EXISTS saving_transactions_household_insert ON public.saving_transactions;
CREATE POLICY saving_transactions_household_insert ON public.saving_transactions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = public.current_finance_write_owner_user_id()
    AND EXISTS (
      SELECT 1 FROM public.savings s
      WHERE s.id = saving_transactions.saving_id
        AND s.user_id = public.current_finance_write_owner_user_id()
    )
  );
DROP POLICY IF EXISTS saving_transactions_household_update ON public.saving_transactions;
CREATE POLICY saving_transactions_household_update ON public.saving_transactions
  FOR UPDATE TO authenticated
  USING (user_id = public.current_finance_write_owner_user_id())
  WITH CHECK (
    user_id = public.current_finance_write_owner_user_id()
    AND EXISTS (
      SELECT 1 FROM public.savings s
      WHERE s.id = saving_transactions.saving_id
        AND s.user_id = public.current_finance_write_owner_user_id()
    )
  );

DROP POLICY IF EXISTS forex_cash_transactions_household_insert ON public.forex_cash_transactions;
CREATE POLICY forex_cash_transactions_household_insert ON public.forex_cash_transactions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = public.current_finance_write_owner_user_id()
    AND EXISTS (
      SELECT 1 FROM public.forex_accounts account
      WHERE account.id = forex_cash_transactions.forex_account_id
        AND account.user_id = public.current_finance_write_owner_user_id()
    )
  );
DROP POLICY IF EXISTS forex_cash_transactions_household_update ON public.forex_cash_transactions;
CREATE POLICY forex_cash_transactions_household_update ON public.forex_cash_transactions
  FOR UPDATE TO authenticated
  USING (user_id = public.current_finance_write_owner_user_id())
  WITH CHECK (
    user_id = public.current_finance_write_owner_user_id()
    AND EXISTS (
      SELECT 1 FROM public.forex_accounts account
      WHERE account.id = forex_cash_transactions.forex_account_id
        AND account.user_id = public.current_finance_write_owner_user_id()
    )
  );

DROP POLICY IF EXISTS net_worth_snapshots_select ON public.net_worth_snapshots;
CREATE POLICY net_worth_snapshots_select ON public.net_worth_snapshots
  FOR SELECT TO authenticated
  USING (user_id = public.current_finance_scope_owner_user_id());

-- ---------------------------------------------------------------------------
-- Signup bootstrap: every auth identity starts in a personal household.
-- A shared-household invite is accepted explicitly after login and confirmed
-- email verification, so an unverified signup can never claim an invite by
-- matching an email string alone.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_categories()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_name text;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Gia đình MyFinance'
  );
  INSERT INTO public.households (owner_user_id, name)
  VALUES (NEW.id, v_name)
  ON CONFLICT (owner_user_id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id
  RETURNING id INTO v_household_id;
  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_household_id, NEW.id, 'owner')
  ON CONFLICT (user_id) DO NOTHING;
  PERFORM public.seed_default_categories_for_user(NEW.id);
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Adapt existing finance RPC ownership without duplicating their business
-- logic. Historical finance user_id remains the household owner's stable scope.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  v_definition text;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY (ARRAY[
        'create_finance_transaction','update_finance_transaction','delete_finance_transaction',
        'delete_wallet_atomic','create_saving_account','create_saving_movement','delete_saving_account',
        'delete_category_atomic','create_forex_cash_transaction','update_forex_cash_transaction',
        'delete_forex_cash_transaction','delete_forex_account_atomic','clone_previous_month_budgets_atomic'
      ])
  LOOP
    v_definition := pg_get_functiondef(r.oid);
    v_definition := replace(v_definition, 'auth.uid()', 'public.current_finance_write_owner_user_id()');
    EXECUTE v_definition;
  END LOOP;

  FOR r IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'export_finance_backup'
  LOOP
    v_definition := pg_get_functiondef(r.oid);
    v_definition := replace(v_definition, 'auth.uid()', 'public.current_finance_scope_owner_user_id()');
    EXECUTE v_definition;
  END LOOP;

  FOR r IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY (ARRAY['restore_finance_backup','seed_finance_demo_data'])
  LOOP
    v_definition := pg_get_functiondef(r.oid);
    v_definition := replace(v_definition, 'auth.uid()', 'public.current_finance_admin_owner_user_id()');
    EXECUTE v_definition;
  END LOOP;

  SELECT pg_get_functiondef(p.oid) INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'capture_current_net_worth_snapshot'
  LIMIT 1;
  IF v_definition IS NOT NULL THEN
    v_definition := replace(
      v_definition,
      'v_request_user_id IS NOT NULL AND v_request_user_id IS DISTINCT FROM p_user_id',
      'v_request_user_id IS NOT NULL AND public.current_finance_scope_owner_user_id() IS DISTINCT FROM p_user_id'
    );
    EXECUTE v_definition;
  END IF;
END $$;

-- Keep the household RPC surface authenticated-only. The underlying membership
-- tables are not directly writable by clients.
REVOKE ALL ON FUNCTION public.get_finance_scope_owner_user_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_current_household_context() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_household_invite(text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_current_household_invite() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_household_invite(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_household_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_household_member_role(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rename_current_household(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_scope_owner_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_current_household_context() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_household_invite(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_current_household_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_household_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_household_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_household_member_role(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rename_current_household(text) TO authenticated;
-- END HOUSEHOLD-IDENTITY-1 CANONICAL OVERLAY

-- BEGIN AUDIT-TRAIL-1 CANONICAL OVERLAY
-- Fresh-install parity for the production AUDIT-TRAIL-1 forward migration.
-- BEGIN AUDIT-TRAIL-1 SHARED BODY
CREATE TABLE IF NOT EXISTS public.finance_audit_log (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id          uuid        NOT NULL,
  finance_owner_user_id uuid        NOT NULL,
  actor_user_id         uuid        NOT NULL,
  actor_email           text,
  actor_role            text        NOT NULL,
  entity_type           text        NOT NULL,
  entity_id             text,
  action                text        NOT NULL,
  before_data           jsonb,
  after_data            jsonb,
  metadata              jsonb       NOT NULL DEFAULT '{}'::jsonb,
  request_id            uuid,
  transaction_id        bigint      NOT NULL DEFAULT txid_current(),
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_audit_log_actor_role_check
    CHECK (actor_role IN ('owner','member','viewer')),
  CONSTRAINT finance_audit_log_entity_type_nonempty
    CHECK (trim(entity_type) <> ''),
  CONSTRAINT finance_audit_log_action_nonempty
    CHECK (trim(action) <> ''),
  CONSTRAINT finance_audit_log_metadata_object
    CHECK (jsonb_typeof(metadata) = 'object'),
  CONSTRAINT finance_audit_log_payload_present
    CHECK (
      before_data IS NOT NULL
      OR after_data IS NOT NULL
      OR metadata <> '{}'::jsonb
    )
);

COMMENT ON TABLE public.finance_audit_log IS
  'Append-only household finance audit event store. Identity columns are server-stamped from auth.uid() and household membership. Actor/household identifiers intentionally remain snapshots rather than cascading foreign keys so historical attribution survives identity lifecycle changes.';

CREATE INDEX IF NOT EXISTS finance_audit_log_household_created_idx
  ON public.finance_audit_log (household_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS finance_audit_log_actor_created_idx
  ON public.finance_audit_log (household_id, actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS finance_audit_log_entity_created_idx
  ON public.finance_audit_log (household_id, entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS finance_audit_log_transaction_idx
  ON public.finance_audit_log (household_id, transaction_id);
CREATE INDEX IF NOT EXISTS finance_audit_log_request_idx
  ON public.finance_audit_log (household_id, request_id)
  WHERE request_id IS NOT NULL;

-- Server-authoritative identity stamping. Even privileged internal insert paths
-- cannot choose another actor, role, household or historical timestamp while a
-- user request is executing; those values come from auth.uid() + membership.
CREATE OR REPLACE FUNCTION public.stamp_finance_audit_log_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_user_id uuid := auth.uid();
  v_household_id uuid;
  v_finance_owner_user_id uuid;
  v_actor_role text;
  v_actor_email text;
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Finance audit requires an authenticated actor'
      USING ERRCODE = 'MFA01';
  END IF;

  SELECT
    hm.household_id,
    h.owner_user_id,
    hm.role,
    lower(NULLIF(trim(COALESCE(u.email, '')), ''))
  INTO
    v_household_id,
    v_finance_owner_user_id,
    v_actor_role,
    v_actor_email
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  LEFT JOIN auth.users u ON u.id = hm.user_id
  WHERE hm.user_id = v_actor_user_id
  LIMIT 1;

  IF v_household_id IS NULL
     OR v_finance_owner_user_id IS NULL
     OR v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Finance audit actor is not a household member'
      USING ERRCODE = 'MFA02';
  END IF;

  NEW.household_id := v_household_id;
  NEW.finance_owner_user_id := v_finance_owner_user_id;
  NEW.actor_user_id := v_actor_user_id;
  NEW.actor_email := v_actor_email;
  NEW.actor_role := v_actor_role;
  NEW.created_at := clock_timestamp();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_finance_audit_log_insert()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_finance_audit_log_stamp_insert
  ON public.finance_audit_log;
CREATE TRIGGER trg_finance_audit_log_stamp_insert
BEFORE INSERT ON public.finance_audit_log
FOR EACH ROW
EXECUTE FUNCTION public.stamp_finance_audit_log_insert();

-- Defense in depth for append-only semantics. RLS/table grants already deny
-- application UPDATE/DELETE, and this trigger also blocks privileged accidental
-- mutation paths that still fire normal triggers.
CREATE OR REPLACE FUNCTION public.reject_finance_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Finance audit log is append-only'
    USING ERRCODE = 'MFA03';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_finance_audit_log_mutation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_finance_audit_log_append_only_guard
  ON public.finance_audit_log;
CREATE TRIGGER trg_finance_audit_log_append_only_guard
BEFORE UPDATE OR DELETE ON public.finance_audit_log
FOR EACH ROW
EXECUTE FUNCTION public.reject_finance_audit_log_mutation();

-- Reusable row-trigger implementation for AUDIT-MUTATION-1. It performs the
-- audit INSERT directly and deliberately has no exception-swallowing block, so
-- once attached to a finance mutation, an audit failure aborts that same SQL
-- transaction instead of allowing unaudited state to commit.
CREATE OR REPLACE FUNCTION public.capture_finance_audit_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_entity_id text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public'
     OR NOT (
       TG_TABLE_NAME = ANY (ARRAY[
         'wallets','categories','transactions','debts','goals','budgets','investments',
         'savings','saving_transactions','forex_accounts','forex_cash_transactions'
       ])
     ) THEN
    RAISE EXCEPTION 'Unsupported finance audit source table: %.%',
      TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'MFA04';
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_before := NULL;
    v_after := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
  ELSIF TG_OP = 'DELETE' THEN
    v_before := to_jsonb(OLD);
    v_after := NULL;
  ELSE
    RAISE EXCEPTION 'Unsupported finance audit operation: %', TG_OP
      USING ERRCODE = 'MFA05';
  END IF;

  v_entity_id := COALESCE(v_after->>'id', v_before->>'id');

  INSERT INTO public.finance_audit_log (
    entity_type,
    entity_id,
    action,
    before_data,
    after_data,
    metadata
  )
  VALUES (
    TG_TABLE_NAME,
    v_entity_id,
    lower(TG_OP),
    v_before,
    v_after,
    jsonb_build_object(
      'source', 'row_trigger',
      'table', TG_TABLE_NAME,
      'operation', TG_OP
    )
  );

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_finance_audit_row()
  FROM PUBLIC, anon, authenticated;

ALTER TABLE public.finance_audit_log ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'finance_audit_log'
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.finance_audit_log',
      r.policyname
    );
  END LOOP;
END $$;

CREATE POLICY finance_audit_log_household_select
ON public.finance_audit_log
FOR SELECT TO authenticated
USING (household_id = public.current_household_id());

-- Clients may read their current household history but cannot manufacture,
-- modify or remove audit events. Future finance mutation triggers write through
-- the SECURITY DEFINER capture function in the same transaction.
REVOKE ALL ON TABLE public.finance_audit_log
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.finance_audit_log
  TO authenticated, service_role;
-- END AUDIT-TRAIL-1 SHARED BODY
-- END AUDIT-TRAIL-1 CANONICAL OVERLAY

-- BEGIN AUDIT-MUTATION-1 CANONICAL OVERLAY
-- Fresh-install parity for the AUDIT-MUTATION-1 forward migration.
-- BEGIN AUDIT-MUTATION-1 SHARED BODY
-- Default categories are system bootstrap scaffolding, not a user finance
-- mutation. The auth.users signup trigger can execute without an authenticated
-- JWT, so mark only this private bootstrap path with a transaction-local audit
-- mode. All other unauthenticated finance writes remain fail-closed.
CREATE OR REPLACE FUNCTION public.seed_default_categories_for_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_previous_audit_mode text := current_setting('myfinance.audit_mode', true);
BEGIN
  IF p_user_id IS NULL
     OR EXISTS (SELECT 1 FROM public.categories WHERE user_id = p_user_id) THEN
    RETURN;
  END IF;

  PERFORM set_config(
    'myfinance.audit_mode',
    'bootstrap_default_categories',
    true
  );

  INSERT INTO public.categories (id, user_id, name, type, planning_group)
  VALUES
    (gen_random_uuid()::text, p_user_id, 'Lương',          'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Thưởng',        'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Freelance',     'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Đầu tư',        'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Thu nhập khác', 'income',  'income'),
    (gen_random_uuid()::text, p_user_id, 'Ăn uống',       'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Nhà ở',         'expense', 'fixed'),
    (gen_random_uuid()::text, p_user_id, 'Di chuyển',     'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Mua sắm',       'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Sức khỏe',      'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Giáo dục',      'expense', 'fixed'),
    (gen_random_uuid()::text, p_user_id, 'Giải trí',      'expense', 'variable'),
    (gen_random_uuid()::text, p_user_id, 'Hóa đơn & phí', 'expense', 'fixed'),
    (gen_random_uuid()::text, p_user_id, 'Tiết kiệm',     'expense', 'saving'),
    (gen_random_uuid()::text, p_user_id, 'Khác',          'expense', 'variable');

  PERFORM set_config(
    'myfinance.audit_mode',
    COALESCE(v_previous_audit_mode, ''),
    true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.seed_default_categories_for_user(uuid)
  FROM PUBLIC, anon, authenticated;

-- Harden the reusable AUDIT-TRAIL-1 trigger primitive before attaching it.
-- The row's stable finance owner must match the authenticated actor's current
-- household finance scope. This prevents a privileged/incorrect mutation path
-- from writing another household's row and then stamping it as the actor's
-- household in the audit log.
CREATE OR REPLACE FUNCTION public.capture_finance_audit_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_entity_id text;
  v_row_user_id uuid;
  v_finance_owner_user_id uuid;
  v_audit_mode text := current_setting('myfinance.audit_mode', true);
BEGIN
  IF TG_TABLE_SCHEMA <> 'public'
     OR NOT (
       TG_TABLE_NAME = ANY (ARRAY[
         'wallets','categories','transactions','debts','goals','budgets','investments',
         'savings','saving_transactions','forex_accounts','forex_cash_transactions'
       ])
     ) THEN
    RAISE EXCEPTION 'Unsupported finance audit source table: %.%',
      TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'MFA04';
  END IF;

  -- The only intentional non-audited write is the private default-category
  -- bootstrap path above. Never allow this transaction-local mode to suppress
  -- any other table or operation.
  IF v_audit_mode = 'bootstrap_default_categories' THEN
    IF TG_TABLE_NAME <> 'categories' OR TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Invalid finance audit suppression scope'
        USING ERRCODE = 'MFA07';
    END IF;
    RETURN NULL;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Finance mutation audit requires an authenticated actor'
      USING ERRCODE = 'MFA01';
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_before := NULL;
    v_after := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
  ELSIF TG_OP = 'DELETE' THEN
    v_before := to_jsonb(OLD);
    v_after := NULL;
  ELSE
    RAISE EXCEPTION 'Unsupported finance audit operation: %', TG_OP
      USING ERRCODE = 'MFA05';
  END IF;

  v_entity_id := COALESCE(v_after->>'id', v_before->>'id');
  v_row_user_id := NULLIF(
    COALESCE(v_after->>'user_id', v_before->>'user_id'),
    ''
  )::uuid;
  v_finance_owner_user_id := public.current_finance_scope_owner_user_id();

  IF v_row_user_id IS NULL
     OR v_finance_owner_user_id IS NULL
     OR v_row_user_id IS DISTINCT FROM v_finance_owner_user_id THEN
    RAISE EXCEPTION 'Finance mutation row is outside the actor household scope'
      USING ERRCODE = 'MFA06';
  END IF;

  INSERT INTO public.finance_audit_log (
    entity_type,
    entity_id,
    action,
    before_data,
    after_data,
    metadata
  )
  VALUES (
    TG_TABLE_NAME,
    v_entity_id,
    lower(TG_OP),
    v_before,
    v_after,
    jsonb_build_object(
      'source', 'row_trigger',
      'table', TG_TABLE_NAME,
      'operation', TG_OP
    )
  );

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_finance_audit_row()
  FROM PUBLIC, anon, authenticated;

-- Attach one AFTER ROW trigger to every persisted finance mutation table.
-- AFTER timing means before_data/after_data reflect the row that PostgreSQL
-- actually accepted. Trigger exceptions still abort the containing statement
-- and transaction, preserving mutation + audit atomicity.
DROP TRIGGER IF EXISTS trg_wallets_finance_audit ON public.wallets;
CREATE TRIGGER trg_wallets_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.wallets
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_categories_finance_audit ON public.categories;
CREATE TRIGGER trg_categories_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_transactions_finance_audit ON public.transactions;
CREATE TRIGGER trg_transactions_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_debts_finance_audit ON public.debts;
CREATE TRIGGER trg_debts_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.debts
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_goals_finance_audit ON public.goals;
CREATE TRIGGER trg_goals_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.goals
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_budgets_finance_audit ON public.budgets;
CREATE TRIGGER trg_budgets_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.budgets
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_investments_finance_audit ON public.investments;
CREATE TRIGGER trg_investments_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.investments
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_savings_finance_audit ON public.savings;
CREATE TRIGGER trg_savings_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.savings
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_saving_transactions_finance_audit ON public.saving_transactions;
CREATE TRIGGER trg_saving_transactions_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.saving_transactions
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_forex_accounts_finance_audit ON public.forex_accounts;
CREATE TRIGGER trg_forex_accounts_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.forex_accounts
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();

DROP TRIGGER IF EXISTS trg_forex_cash_transactions_finance_audit ON public.forex_cash_transactions;
CREATE TRIGGER trg_forex_cash_transactions_finance_audit
AFTER INSERT OR UPDATE OR DELETE ON public.forex_cash_transactions
FOR EACH ROW EXECUTE FUNCTION public.capture_finance_audit_row();
-- END AUDIT-MUTATION-1 SHARED BODY
-- END AUDIT-MUTATION-1 CANONICAL OVERLAY

-- HOUSEHOLD-WORKSPACE-1 CANONICAL OVERLAY - Fresh-install parity for the production forward migration.
-- ---------------------------------------------------------------------------
-- Multi-workspace membership + active workspace preference
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_constraint name;
BEGIN
  SELECT c.conname
  INTO v_constraint
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'household_members'
    AND c.contype = 'u'
    AND pg_get_constraintdef(c.oid) = 'UNIQUE (user_id)'
  LIMIT 1;

  IF v_constraint IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.household_members DROP CONSTRAINT %I',
      v_constraint
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS household_members_user_idx
  ON public.household_members (user_id);

ALTER TABLE public.household_invites
  DROP CONSTRAINT IF EXISTS household_invites_status_check;
ALTER TABLE public.household_invites
  ADD CONSTRAINT household_invites_status_check
  CHECK (status IN ('pending','accepted','revoked','expired','declined'));

CREATE TABLE IF NOT EXISTS public.finance_workspace_preferences (
  user_id             uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active_household_id uuid        REFERENCES public.households(id) ON DELETE SET NULL,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finance_workspace_preferences_active_idx
  ON public.finance_workspace_preferences (active_household_id);

DROP TRIGGER IF EXISTS trg_finance_workspace_preferences_updated_at
  ON public.finance_workspace_preferences;
CREATE TRIGGER trg_finance_workspace_preferences_updated_at
BEFORE UPDATE ON public.finance_workspace_preferences
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.finance_workspace_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_workspace_preferences
  FROM PUBLIC, anon, authenticated;

-- Invite rows are readable only by the active household owner or by the
-- authenticated account whose JWT email exactly matches the invited email.
-- This narrow SELECT surface enables an in-app Realtime notification without
-- exposing invitation rows to unrelated accounts.
DROP POLICY IF EXISTS household_invites_select ON public.household_invites;
CREATE POLICY household_invites_select ON public.household_invites
  FOR SELECT TO authenticated
  USING (
    (
      household_id = public.current_household_id()
      AND public.current_household_is_owner()
    )
    OR lower(email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );
GRANT SELECT ON TABLE public.household_invites TO authenticated;

-- Supabase projects normally expose a supabase_realtime publication. Add the
-- invitation table once when that publication is table-scoped; if a project
-- uses FOR ALL TABLES (or no publication), no change is required here.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_publication p
    WHERE p.pubname = 'supabase_realtime'
      AND NOT p.puballtables
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables pt
    WHERE pt.pubname = 'supabase_realtime'
      AND pt.schemaname = 'public'
      AND pt.tablename = 'household_invites'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.household_invites;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Private personal-workspace repair/bootstrap helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_personal_household_for_user(p_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_name text;
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Auth identity not found' USING ERRCODE = 'MFH01';
  END IF;

  SELECT h.id
  INTO v_household_id
  FROM public.households h
  WHERE h.owner_user_id = p_user_id
  LIMIT 1;

  IF v_household_id IS NULL THEN
    SELECT COALESCE(
      NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''),
      NULLIF(trim(u.raw_user_meta_data->>'name'), ''),
      NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
      'Gia đình MyFinance'
    )
    INTO v_name
    FROM auth.users u
    WHERE u.id = p_user_id;

    INSERT INTO public.households (owner_user_id, name)
    VALUES (p_user_id, COALESCE(v_name, 'Gia đình MyFinance'))
    ON CONFLICT (owner_user_id) DO UPDATE
      SET owner_user_id = EXCLUDED.owner_user_id
    RETURNING id INTO v_household_id;
  END IF;

  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_household_id, p_user_id, 'owner')
  ON CONFLICT (household_id, user_id) DO UPDATE
    SET role = 'owner';

  PERFORM public.seed_default_categories_for_user(p_user_id);
  RETURN v_household_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_personal_household_for_user(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ensure_personal_household()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;
  RETURN public.ensure_personal_household_for_user(v_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_personal_household()
  FROM PUBLIC, anon, authenticated;

-- Existing HOUSEHOLD-IDENTITY-1 invitees may have had their pristine personal
-- bootstrap household removed. Recreate one for every identity without
-- touching any finance history. Default categories are seeded only when absent.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT u.id FROM auth.users u LOOP
    PERFORM public.ensure_personal_household_for_user(r.id);
  END LOOP;
END $$;

-- Preserve the old shared workspace as active for users who were already
-- joined under the one-membership model; everyone else starts on personal.
INSERT INTO public.finance_workspace_preferences (user_id, active_household_id)
SELECT
  u.id,
  COALESCE(
    (
      SELECT hm.household_id
      FROM public.household_members hm
      JOIN public.households h ON h.id = hm.household_id
      WHERE hm.user_id = u.id
        AND h.owner_user_id IS DISTINCT FROM u.id
      ORDER BY hm.joined_at ASC, hm.household_id
      LIMIT 1
    ),
    (
      SELECT h.id
      FROM public.households h
      WHERE h.owner_user_id = u.id
      LIMIT 1
    )
  )
FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Canonical active-workspace scope helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_household_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT p.active_household_id
      FROM public.finance_workspace_preferences p
      WHERE p.user_id = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.household_members hm
          WHERE hm.user_id = auth.uid()
            AND hm.household_id = p.active_household_id
        )
      LIMIT 1
    ),
    (
      SELECT h.id
      FROM public.households h
      JOIN public.household_members hm
        ON hm.household_id = h.id
       AND hm.user_id = auth.uid()
      WHERE h.owner_user_id = auth.uid()
      ORDER BY h.created_at ASC, h.id
      LIMIT 1
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.current_household_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT hm.role
  FROM public.household_members hm
  WHERE hm.user_id = auth.uid()
    AND hm.household_id = public.current_household_id()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_finance_scope_owner_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = auth.uid()
    AND hm.household_id = public.current_household_id()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_finance_write_owner_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = auth.uid()
    AND hm.household_id = public.current_household_id()
    AND hm.role IN ('owner','member')
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_finance_admin_owner_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = auth.uid()
    AND hm.household_id = public.current_household_id()
    AND hm.role = 'owner'
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.current_household_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_household_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_finance_scope_owner_user_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_finance_write_owner_user_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_finance_admin_owner_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_household_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_household_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_finance_scope_owner_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_finance_write_owner_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_finance_admin_owner_user_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.ensure_current_household()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_personal_household_id uuid;
  v_active_household_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  v_personal_household_id := public.ensure_personal_household_for_user(v_user_id);

  SELECT p.active_household_id
  INTO v_active_household_id
  FROM public.finance_workspace_preferences p
  WHERE p.user_id = v_user_id
    AND EXISTS (
      SELECT 1
      FROM public.household_members hm
      WHERE hm.user_id = v_user_id
        AND hm.household_id = p.active_household_id
    )
  LIMIT 1;

  IF v_active_household_id IS NULL THEN
    v_active_household_id := v_personal_household_id;
    INSERT INTO public.finance_workspace_preferences (user_id, active_household_id)
    VALUES (v_user_id, v_active_household_id)
    ON CONFLICT (user_id) DO UPDATE
      SET active_household_id = EXCLUDED.active_household_id,
          updated_at = now();
  END IF;

  RETURN v_active_household_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_current_household() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_current_household() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_finance_scope_owner_user_id()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_owner_user_id uuid;
BEGIN
  v_household_id := public.ensure_current_household();
  SELECT h.owner_user_id
  INTO v_owner_user_id
  FROM public.households h
  JOIN public.household_members hm
    ON hm.household_id = h.id
   AND hm.user_id = auth.uid()
  WHERE h.id = v_household_id;

  IF v_owner_user_id IS NULL THEN
    RAISE EXCEPTION 'Active workspace membership not found' USING ERRCODE = 'MFH11';
  END IF;
  RETURN v_owner_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_finance_scope_owner_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_scope_owner_user_id() TO authenticated;

-- ---------------------------------------------------------------------------
-- Context + workspace switching
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_current_household_context()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_household_id uuid;
  v_personal_household_id uuid;
  v_role text;
  v_email text;
  v_context jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  v_personal_household_id := public.ensure_personal_household_for_user(v_user_id);
  v_household_id := public.ensure_current_household();

  SELECT hm.role
  INTO v_role
  FROM public.household_members hm
  WHERE hm.household_id = v_household_id
    AND hm.user_id = v_user_id;

  SELECT lower(COALESCE(u.email, ''))
  INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  SELECT jsonb_build_object(
    'household', jsonb_build_object(
      'id', h.id,
      'name', h.name,
      'owner_user_id', h.owner_user_id,
      'created_at', h.created_at,
      'updated_at', h.updated_at
    ),
    'role', v_role,
    'finance_owner_user_id', h.owner_user_id,
    'active_household_id', v_household_id,
    'personal_household_id', v_personal_household_id,
    'workspaces', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'household_id', wh.id,
          'name', wh.name,
          'owner_user_id', wh.owner_user_id,
          'finance_owner_user_id', wh.owner_user_id,
          'role', wm.role,
          'is_personal', wh.owner_user_id = v_user_id,
          'is_active', wh.id = v_household_id,
          'member_count', (
            SELECT count(*)
            FROM public.household_members count_member
            WHERE count_member.household_id = wh.id
          )
        )
        ORDER BY
          CASE WHEN wh.owner_user_id = v_user_id THEN 0 ELSE 1 END,
          lower(wh.name),
          wm.joined_at
      )
      FROM public.household_members wm
      JOIN public.households wh ON wh.id = wm.household_id
      WHERE wm.user_id = v_user_id
    ), '[]'::jsonb),
    'members', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', hm.user_id,
          'email', COALESCE(u.email, ''),
          'role', hm.role,
          'joined_at', hm.joined_at
        )
        ORDER BY
          CASE hm.role WHEN 'owner' THEN 0 WHEN 'member' THEN 1 ELSE 2 END,
          hm.joined_at
      )
      FROM public.household_members hm
      LEFT JOIN auth.users u ON u.id = hm.user_id
      WHERE hm.household_id = h.id
    ), '[]'::jsonb),
    'invites', CASE WHEN v_role = 'owner' THEN COALESCE((
      SELECT jsonb_agg(
        to_jsonb(i) || jsonb_build_object(
          'household_name', h.name,
          'invited_by_email', COALESCE(inviter.email, '')
        )
        ORDER BY i.created_at DESC
      )
      FROM public.household_invites i
      LEFT JOIN auth.users inviter ON inviter.id = i.invited_by
      WHERE i.household_id = h.id
        AND i.status = 'pending'
        AND i.expires_at > now()
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'pending_invites', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(i) || jsonb_build_object(
          'household_name', invited_household.name,
          'invited_by_email', COALESCE(inviter.email, '')
        )
        ORDER BY i.created_at DESC
      )
      FROM public.household_invites i
      JOIN public.households invited_household ON invited_household.id = i.household_id
      LEFT JOIN auth.users inviter ON inviter.id = i.invited_by
      WHERE lower(i.email) = v_email
        AND i.status = 'pending'
        AND i.expires_at > now()
        AND NOT EXISTS (
          SELECT 1
          FROM public.household_members existing_member
          WHERE existing_member.household_id = i.household_id
            AND existing_member.user_id = v_user_id
        )
    ), '[]'::jsonb),
    'pending_invite', (
      SELECT to_jsonb(i) || jsonb_build_object(
        'household_name', invited_household.name,
        'invited_by_email', COALESCE(inviter.email, '')
      )
      FROM public.household_invites i
      JOIN public.households invited_household ON invited_household.id = i.household_id
      LEFT JOIN auth.users inviter ON inviter.id = i.invited_by
      WHERE lower(i.email) = v_email
        AND i.status = 'pending'
        AND i.expires_at > now()
        AND NOT EXISTS (
          SELECT 1
          FROM public.household_members existing_member
          WHERE existing_member.household_id = i.household_id
            AND existing_member.user_id = v_user_id
        )
      ORDER BY i.created_at DESC
      LIMIT 1
    )
  )
  INTO v_context
  FROM public.households h
  WHERE h.id = v_household_id;

  RETURN v_context;
END;
$$;

REVOKE ALL ON FUNCTION public.get_current_household_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_current_household_context() TO authenticated;

CREATE OR REPLACE FUNCTION public.switch_finance_workspace(p_household_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_user_id uuid;
  v_role text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;
  PERFORM public.ensure_personal_household_for_user(v_user_id);

  SELECT h.owner_user_id, hm.role
  INTO v_owner_user_id, v_role
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = v_user_id
    AND hm.household_id = p_household_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace membership not found' USING ERRCODE = 'MFH11';
  END IF;

  INSERT INTO public.finance_workspace_preferences (user_id, active_household_id)
  VALUES (v_user_id, p_household_id)
  ON CONFLICT (user_id) DO UPDATE
    SET active_household_id = EXCLUDED.active_household_id,
        updated_at = now();

  RETURN jsonb_build_object(
    'switched', true,
    'household_id', p_household_id,
    'finance_owner_user_id', v_owner_user_id,
    'role', v_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.switch_finance_workspace(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.switch_finance_workspace(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- In-app invitation acceptance / decline
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_household_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_invite public.household_invites%rowtype;
  v_personal_household_id uuid;
  v_active_household_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  SELECT lower(COALESCE(u.email, ''))
  INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_email = '' THEN
    RAISE EXCEPTION 'Authenticated email required' USING ERRCODE = 'MFH05';
  END IF;

  v_personal_household_id := public.ensure_personal_household_for_user(v_user_id);
  v_active_household_id := public.ensure_current_household();

  SELECT *
  INTO v_invite
  FROM public.household_invites i
  WHERE i.id = p_invite_id
    AND lower(i.email) = v_email
    AND i.status = 'pending'
    AND i.expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending household invite not found' USING ERRCODE = 'MFH07';
  END IF;

  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_invite.household_id, v_user_id, v_invite.role)
  ON CONFLICT (household_id, user_id) DO UPDATE
    SET role = CASE
      WHEN public.household_members.role = 'owner' THEN 'owner'
      ELSE EXCLUDED.role
    END;

  UPDATE public.household_invites
  SET status = 'accepted',
      accepted_by = v_user_id,
      accepted_at = now(),
      updated_at = now()
  WHERE id = v_invite.id;

  -- Intentionally do not switch active_household_id here. Acceptance grants
  -- membership only; the user explicitly chooses Personal or Family in-app.
  RETURN jsonb_build_object(
    'accepted', true,
    'household_id', v_invite.household_id,
    'active_household_id', v_active_household_id,
    'personal_household_id', v_personal_household_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_household_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_household_invite(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_current_household_invite()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_invite_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  SELECT lower(COALESCE(u.email, ''))
  INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  SELECT i.id
  INTO v_invite_id
  FROM public.household_invites i
  WHERE lower(i.email) = v_email
    AND i.status = 'pending'
    AND i.expires_at > now()
    AND NOT EXISTS (
      SELECT 1
      FROM public.household_members hm
      WHERE hm.household_id = i.household_id
        AND hm.user_id = v_user_id
    )
  ORDER BY i.created_at DESC
  LIMIT 1;

  IF v_invite_id IS NULL THEN
    RAISE EXCEPTION 'Pending household invite not found' USING ERRCODE = 'MFH07';
  END IF;

  RETURN public.accept_household_invite(v_invite_id);
END;
$$;

REVOKE ALL ON FUNCTION public.accept_current_household_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_current_household_invite() TO authenticated;

CREATE OR REPLACE FUNCTION public.decline_household_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  SELECT lower(COALESCE(u.email, ''))
  INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  UPDATE public.household_invites
  SET status = 'declined', updated_at = now()
  WHERE id = p_invite_id
    AND lower(email) = v_email
    AND status = 'pending'
    AND expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending household invite not found' USING ERRCODE = 'MFH07';
  END IF;

  RETURN jsonb_build_object('declined', true, 'invite_id', p_invite_id);
END;
$$;

REVOKE ALL ON FUNCTION public.decline_household_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_household_invite(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Safe leave / owner removal
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leave_household(p_household_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_personal_household_id uuid;
  v_role text;
  v_owner_user_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  v_personal_household_id := public.ensure_personal_household_for_user(v_user_id);

  SELECT hm.role, h.owner_user_id
  INTO v_role, v_owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.household_id = p_household_id
    AND hm.user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Household membership not found' USING ERRCODE = 'MFH02';
  END IF;

  IF p_household_id = v_personal_household_id
     OR v_role = 'owner'
     OR v_owner_user_id = v_user_id THEN
    RAISE EXCEPTION 'Owned personal workspace cannot be left' USING ERRCODE = 'MFH12';
  END IF;

  DELETE FROM public.household_members
  WHERE household_id = p_household_id
    AND user_id = v_user_id;

  UPDATE public.finance_workspace_preferences
  SET active_household_id = v_personal_household_id,
      updated_at = now()
  WHERE user_id = v_user_id
    AND active_household_id = p_household_id;

  RETURN jsonb_build_object(
    'left', true,
    'household_id', p_household_id,
    'active_household_id', COALESCE(public.current_household_id(), v_personal_household_id),
    'personal_household_id', v_personal_household_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.leave_household(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_household(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_household_member(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_owner_user_id uuid;
  v_target_personal_household_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;
  IF NOT public.current_household_is_owner() THEN
    RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04';
  END IF;

  SELECT h.id, h.owner_user_id
  INTO v_household_id, v_owner_user_id
  FROM public.households h
  WHERE h.id = public.current_household_id();

  IF p_user_id IS NULL OR p_user_id = v_owner_user_id THEN
    RAISE EXCEPTION 'Household owner cannot be removed' USING ERRCODE = 'MFH09';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.household_members hm
    WHERE hm.household_id = v_household_id
      AND hm.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'MFH02';
  END IF;

  v_target_personal_household_id :=
    public.ensure_personal_household_for_user(p_user_id);

  DELETE FROM public.household_members
  WHERE household_id = v_household_id
    AND user_id = p_user_id;

  UPDATE public.finance_workspace_preferences
  SET active_household_id = v_target_personal_household_id,
      updated_at = now()
  WHERE user_id = p_user_id
    AND active_household_id = v_household_id;

  RETURN jsonb_build_object(
    'removed', true,
    'user_id', p_user_id,
    'personal_household_id', v_target_personal_household_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_household_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_household_member(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Signup bootstrap under composite membership
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_categories()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
BEGIN
  v_household_id := public.ensure_personal_household_for_user(NEW.id);

  INSERT INTO public.finance_workspace_preferences (user_id, active_household_id)
  VALUES (NEW.id, v_household_id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- RPC surface is authenticated-only. Active workspace never grants authority
-- by itself: all finance RLS continues to resolve through membership-aware
-- current_finance_* helpers above.
REVOKE ALL ON FUNCTION public.switch_finance_workspace(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_household_invite(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_current_household_invite() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decline_household_invite(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_household(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.switch_finance_workspace(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_household_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_current_household_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_household_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_household(uuid) TO authenticated;
-- END HOUSEHOLD-WORKSPACE-1 CANONICAL OVERLAY

-- BEGIN HOUSEHOLD-MEMBERSHIP-1 CANONICAL OVERLAY
-- ---------------------------------------------------------------------------
-- Active-workspace preference integrity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_finance_workspace_preference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'Workspace preference requires a user'
      USING ERRCODE = 'MFH13';
  END IF;

  IF NEW.active_household_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.household_members hm
       WHERE hm.user_id = NEW.user_id
         AND hm.household_id = NEW.active_household_id
     ) THEN
    RAISE EXCEPTION 'Active workspace must be one of the user memberships'
      USING ERRCODE = 'MFH13';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_finance_workspace_preference()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_finance_workspace_preferences_membership_guard
  ON public.finance_workspace_preferences;
CREATE TRIGGER trg_finance_workspace_preferences_membership_guard
BEFORE INSERT OR UPDATE OF user_id, active_household_id
ON public.finance_workspace_preferences
FOR EACH ROW
EXECUTE FUNCTION public.validate_finance_workspace_preference();

-- Defense in depth for privileged/direct membership deletion. Normal app RPCs
-- repair the preference before DELETE; this trigger prevents an out-of-band
-- delete from leaving active_household_id pointed at a membership that no
-- longer exists. Prefer the remaining owned personal workspace; only choose a
-- non-personal workspace when it is the sole remaining membership.
CREATE OR REPLACE FUNCTION public.reconcile_finance_workspace_after_membership_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_replacement_household_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.finance_workspace_preferences p
    WHERE p.user_id = OLD.user_id
      AND p.active_household_id = OLD.household_id
  ) THEN
    RETURN OLD;
  END IF;

  SELECT h.id
  INTO v_replacement_household_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.user_id = OLD.user_id
    AND h.owner_user_id = OLD.user_id
  ORDER BY h.created_at ASC, h.id
  LIMIT 1;

  IF v_replacement_household_id IS NULL THEN
    SELECT hm.household_id
    INTO v_replacement_household_id
    FROM public.household_members hm
    WHERE hm.user_id = OLD.user_id
      AND (
        SELECT count(*)
        FROM public.household_members remaining_member
        WHERE remaining_member.user_id = OLD.user_id
      ) = 1
    LIMIT 1;
  END IF;

  UPDATE public.finance_workspace_preferences
  SET active_household_id = v_replacement_household_id,
      updated_at = now()
  WHERE user_id = OLD.user_id
    AND active_household_id = OLD.household_id;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_finance_workspace_after_membership_delete()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_household_members_reconcile_active_workspace
  ON public.household_members;
CREATE TRIGGER trg_household_members_reconcile_active_workspace
AFTER DELETE ON public.household_members
FOR EACH ROW
EXECUTE FUNCTION public.reconcile_finance_workspace_after_membership_delete();

-- Repair only invalid/missing preferences. Valid active choices are preserved,
-- including already-selected family workspaces. The personal workspace is the
-- deterministic safe recovery target because it is owned by the same auth user.
DO $$
DECLARE
  r record;
  v_personal_household_id uuid;
BEGIN
  FOR r IN SELECT u.id AS user_id FROM auth.users u LOOP
    v_personal_household_id :=
      public.ensure_personal_household_for_user(r.user_id);

    IF NOT EXISTS (
      SELECT 1
      FROM public.finance_workspace_preferences p
      JOIN public.household_members hm
        ON hm.user_id = p.user_id
       AND hm.household_id = p.active_household_id
      WHERE p.user_id = r.user_id
    ) THEN
      INSERT INTO public.finance_workspace_preferences (
        user_id,
        active_household_id
      )
      VALUES (
        r.user_id,
        v_personal_household_id
      )
      ON CONFLICT (user_id) DO UPDATE
        SET active_household_id = EXCLUDED.active_household_id,
            updated_at = now();
    END IF;
  END LOOP;
END $$;

-- Pure scope helper: preference wins only while it is backed by membership.
-- A single membership can safely bootstrap legacy users. With multiple
-- memberships and no valid preference, return NULL rather than guessing.
CREATE OR REPLACE FUNCTION public.current_household_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT p.active_household_id
      FROM public.finance_workspace_preferences p
      WHERE p.user_id = auth.uid()
        AND p.active_household_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.household_members hm
          WHERE hm.user_id = auth.uid()
            AND hm.household_id = p.active_household_id
        )
      LIMIT 1
    ),
    (
      SELECT hm.household_id
      FROM public.household_members hm
      WHERE hm.user_id = auth.uid()
        AND (
          SELECT count(*)
          FROM public.household_members member_count
          WHERE member_count.user_id = auth.uid()
        ) = 1
      LIMIT 1
    )
  )
$$;

REVOKE ALL ON FUNCTION public.current_household_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_household_id() TO authenticated;

-- Mutating bootstrap/repair helper. Unlike current_household_id(), this helper
-- may deliberately recover an invalid preference to the owned personal
-- workspace, guaranteeing a valid active row before application context loads.
CREATE OR REPLACE FUNCTION public.ensure_current_household()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_personal_household_id uuid;
  v_active_household_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  v_personal_household_id :=
    public.ensure_personal_household_for_user(v_user_id);

  SELECT p.active_household_id
  INTO v_active_household_id
  FROM public.finance_workspace_preferences p
  WHERE p.user_id = v_user_id
    AND p.active_household_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.household_members hm
      WHERE hm.user_id = v_user_id
        AND hm.household_id = p.active_household_id
    )
  LIMIT 1;

  IF v_active_household_id IS NULL THEN
    v_active_household_id := v_personal_household_id;

    INSERT INTO public.finance_workspace_preferences (
      user_id,
      active_household_id
    )
    VALUES (
      v_user_id,
      v_active_household_id
    )
    ON CONFLICT (user_id) DO UPDATE
      SET active_household_id = EXCLUDED.active_household_id,
          updated_at = now();
  END IF;

  RETURN v_active_household_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_current_household()
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Invite acceptance: membership + active preference are one transaction
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_household_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_invite public.household_invites%rowtype;
  v_personal_household_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  SELECT lower(COALESCE(u.email, ''))
  INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_email = '' THEN
    RAISE EXCEPTION 'Authenticated email required' USING ERRCODE = 'MFH05';
  END IF;

  v_personal_household_id :=
    public.ensure_personal_household_for_user(v_user_id);

  SELECT *
  INTO v_invite
  FROM public.household_invites i
  WHERE i.id = p_invite_id
    AND lower(i.email) = v_email
    AND i.status = 'pending'
    AND i.expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending household invite not found' USING ERRCODE = 'MFH07';
  END IF;

  INSERT INTO public.household_members (
    household_id,
    user_id,
    role
  )
  VALUES (
    v_invite.household_id,
    v_user_id,
    v_invite.role
  )
  ON CONFLICT (household_id, user_id) DO UPDATE
    SET role = CASE
      WHEN public.household_members.role = 'owner' THEN 'owner'
      ELSE EXCLUDED.role
    END;

  -- Joining a family is an explicit user action. Make that joined workspace the
  -- active finance scope in the same transaction. Personal rows remain intact
  -- and can still be selected later through switch_finance_workspace().
  INSERT INTO public.finance_workspace_preferences (
    user_id,
    active_household_id
  )
  VALUES (
    v_user_id,
    v_invite.household_id
  )
  ON CONFLICT (user_id) DO UPDATE
    SET active_household_id = EXCLUDED.active_household_id,
        updated_at = now();

  UPDATE public.household_invites
  SET status = 'accepted',
      accepted_by = v_user_id,
      accepted_at = now(),
      updated_at = now()
  WHERE id = v_invite.id;

  RETURN jsonb_build_object(
    'accepted', true,
    'household_id', v_invite.household_id,
    'active_household_id', v_invite.household_id,
    'personal_household_id', v_personal_household_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_household_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_household_invite(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Membership removal: repair active preference before deleting membership
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leave_household(p_household_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_personal_household_id uuid;
  v_role text;
  v_owner_user_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  v_personal_household_id :=
    public.ensure_personal_household_for_user(v_user_id);

  SELECT hm.role, h.owner_user_id
  INTO v_role, v_owner_user_id
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  WHERE hm.household_id = p_household_id
    AND hm.user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Household membership not found' USING ERRCODE = 'MFH02';
  END IF;

  IF p_household_id = v_personal_household_id
     OR v_role = 'owner'
     OR v_owner_user_id = v_user_id THEN
    RAISE EXCEPTION 'Owned personal workspace cannot be left' USING ERRCODE = 'MFH12';
  END IF;

  UPDATE public.finance_workspace_preferences
  SET active_household_id = v_personal_household_id,
      updated_at = now()
  WHERE user_id = v_user_id
    AND active_household_id = p_household_id;

  DELETE FROM public.household_members
  WHERE household_id = p_household_id
    AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'left', true,
    'household_id', p_household_id,
    'active_household_id', public.ensure_current_household(),
    'personal_household_id', v_personal_household_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.leave_household(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_household(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_household_member(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_household_id uuid;
  v_owner_user_id uuid;
  v_target_personal_household_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFH01';
  END IF;

  IF NOT public.current_household_is_owner() THEN
    RAISE EXCEPTION 'Household owner required' USING ERRCODE = 'MFH04';
  END IF;

  SELECT h.id, h.owner_user_id
  INTO v_household_id, v_owner_user_id
  FROM public.households h
  WHERE h.id = public.current_household_id();

  IF p_user_id IS NULL OR p_user_id = v_owner_user_id THEN
    RAISE EXCEPTION 'Household owner cannot be removed' USING ERRCODE = 'MFH09';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.household_members hm
    WHERE hm.household_id = v_household_id
      AND hm.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'MFH02';
  END IF;

  v_target_personal_household_id :=
    public.ensure_personal_household_for_user(p_user_id);

  UPDATE public.finance_workspace_preferences
  SET active_household_id = v_target_personal_household_id,
      updated_at = now()
  WHERE user_id = p_user_id
    AND active_household_id = v_household_id;

  DELETE FROM public.household_members
  WHERE household_id = v_household_id
    AND user_id = p_user_id;

  RETURN jsonb_build_object(
    'removed', true,
    'user_id', p_user_id,
    'personal_household_id', v_target_personal_household_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_household_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_household_member(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Audit attribution must use the exact same active workspace resolver
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stamp_finance_audit_log_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_user_id uuid := auth.uid();
  v_household_id uuid;
  v_finance_owner_user_id uuid;
  v_actor_role text;
  v_actor_email text;
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Finance audit requires an authenticated actor'
      USING ERRCODE = 'MFA01';
  END IF;

  v_household_id := public.current_household_id();

  IF v_household_id IS NULL THEN
    RAISE EXCEPTION 'Finance audit actor has no valid active household'
      USING ERRCODE = 'MFA02';
  END IF;

  SELECT
    h.owner_user_id,
    hm.role,
    lower(NULLIF(trim(COALESCE(u.email, '')), ''))
  INTO
    v_finance_owner_user_id,
    v_actor_role,
    v_actor_email
  FROM public.household_members hm
  JOIN public.households h ON h.id = hm.household_id
  LEFT JOIN auth.users u ON u.id = hm.user_id
  WHERE hm.user_id = v_actor_user_id
    AND hm.household_id = v_household_id;

  IF v_finance_owner_user_id IS NULL
     OR v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Finance audit actor is not a member of the active household'
      USING ERRCODE = 'MFA02';
  END IF;

  NEW.household_id := v_household_id;
  NEW.finance_owner_user_id := v_finance_owner_user_id;
  NEW.actor_user_id := v_actor_user_id;
  NEW.actor_email := v_actor_email;
  NEW.actor_role := v_actor_role;
  NEW.created_at := clock_timestamp();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_finance_audit_log_insert()
  FROM PUBLIC, anon, authenticated;
-- END HOUSEHOLD-MEMBERSHIP-1 CANONICAL OVERLAY

-- BEGIN FOREX-BALANCE-CASHFLOW-SSOT-1 CANONICAL OVERLAY

CREATE OR REPLACE FUNCTION public.create_forex_cash_transaction(
  p_id uuid,
  p_forex_account_id uuid,
  p_wallet_id text,
  p_type text,
  p_amount numeric,
  p_currency text,
  p_fee numeric,
  p_transaction_date date,
  p_transaction_time time without time zone,
  p_notes text
)
RETURNS public.forex_cash_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_wallet public.wallets%rowtype;
  v_account public.forex_accounts%rowtype;
  v_result public.forex_cash_transactions%rowtype;
  v_amount numeric := COALESCE(p_amount, 0);
  v_fee numeric := COALESCE(p_fee, 0);
  v_wallet_delta numeric;
  v_balance_delta numeric;
  v_account_balance numeric;
  v_new_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Không có quyền ghi dữ liệu tài chính.';
  END IF;

  IF p_type NOT IN ('deposit', 'withdrawal') THEN
    RAISE EXCEPTION 'Loại giao dịch Forex không hợp lệ.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Số tiền phải lớn hơn 0.';
  END IF;

  IF v_fee < 0 THEN
    RAISE EXCEPTION 'Phí không được nhỏ hơn 0.';
  END IF;

  IF p_type = 'withdrawal' AND v_fee >= v_amount THEN
    RAISE EXCEPTION 'Phí rút phải nhỏ hơn số tiền rút.';
  END IF;

  IF upper(COALESCE(p_currency, 'VND')) <> 'VND' THEN
    RAISE EXCEPTION 'Forex Cash chỉ hỗ trợ VND.';
  END IF;

  SELECT *
  INTO v_account
  FROM public.forex_accounts
  WHERE id = p_forex_account_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy tài khoản Forex.';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.wallets
  WHERE id = p_wallet_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy ví liên kết.';
  END IF;

  IF v_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = p_forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_account_balance := v_account.current_equity;
  END IF;

  v_balance_delta := CASE
    WHEN p_type = 'deposit' THEN v_amount
    ELSE -v_amount
  END;
  v_new_balance := v_account_balance + v_balance_delta;

  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'Balance Forex không đủ để thực hiện giao dịch rút.';
  END IF;

  IF p_type = 'deposit' THEN
    v_wallet_delta := -(v_amount + v_fee);
  ELSE
    v_wallet_delta := v_amount - v_fee;
  END IF;

  IF v_wallet.balance + v_wallet_delta < 0 THEN
    RAISE EXCEPTION 'Số dư ví không đủ để thực hiện giao dịch Forex.';
  END IF;

  UPDATE public.forex_accounts
  SET current_equity = v_new_balance,
      updated_at = now()
  WHERE id = p_forex_account_id
    AND user_id = v_user_id;

  UPDATE public.wallets
  SET balance = balance + v_wallet_delta,
      updated_at = now()
  WHERE id = p_wallet_id
    AND user_id = v_user_id;

  INSERT INTO public.forex_cash_transactions (
    id,
    user_id,
    forex_account_id,
    wallet_id,
    type,
    amount,
    currency,
    fee,
    transaction_date,
    transaction_time,
    notes
  )
  VALUES (
    p_id,
    v_user_id,
    p_forex_account_id,
    p_wallet_id,
    p_type,
    v_amount,
    'VND',
    v_fee,
    p_transaction_date,
    COALESCE(p_transaction_time, localtime),
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_forex_cash_transaction(
  p_id uuid,
  p_forex_account_id uuid,
  p_wallet_id text,
  p_type text,
  p_amount numeric,
  p_currency text,
  p_fee numeric,
  p_transaction_date date,
  p_transaction_time time without time zone,
  p_notes text
)
RETURNS public.forex_cash_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_old public.forex_cash_transactions%rowtype;
  v_old_account public.forex_accounts%rowtype;
  v_new_account public.forex_accounts%rowtype;
  v_old_wallet public.wallets%rowtype;
  v_new_wallet public.wallets%rowtype;
  v_result public.forex_cash_transactions%rowtype;
  v_amount numeric := COALESCE(p_amount, 0);
  v_fee numeric := COALESCE(p_fee, 0);
  v_reverse_old_wallet_delta numeric;
  v_apply_new_wallet_delta numeric;
  v_reverse_old_balance_delta numeric;
  v_apply_new_balance_delta numeric;
  v_old_account_balance numeric;
  v_new_account_balance numeric;
  v_same_account_balance numeric;
  v_same_wallet_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Không có quyền ghi dữ liệu tài chính.';
  END IF;

  IF p_type NOT IN ('deposit', 'withdrawal') THEN
    RAISE EXCEPTION 'Loại giao dịch Forex không hợp lệ.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Số tiền phải lớn hơn 0.';
  END IF;

  IF v_fee < 0 THEN
    RAISE EXCEPTION 'Phí không được nhỏ hơn 0.';
  END IF;

  IF p_type = 'withdrawal' AND v_fee >= v_amount THEN
    RAISE EXCEPTION 'Phí rút phải nhỏ hơn số tiền rút.';
  END IF;

  IF upper(COALESCE(p_currency, 'VND')) <> 'VND' THEN
    RAISE EXCEPTION 'Forex Cash chỉ hỗ trợ VND.';
  END IF;

  SELECT *
  INTO v_old
  FROM public.forex_cash_transactions
  WHERE id = p_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy giao dịch Forex cần cập nhật.';
  END IF;

  -- Lock both affected accounts in deterministic UUID order so concurrent
  -- cross-account edits cannot deadlock by taking the same rows oppositely.
  PERFORM 1
  FROM public.forex_accounts
  WHERE user_id = v_user_id
    AND id IN (v_old.forex_account_id, p_forex_account_id)
  ORDER BY id
  FOR UPDATE;

  SELECT *
  INTO v_old_account
  FROM public.forex_accounts
  WHERE id = v_old.forex_account_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy tài khoản Forex cũ.';
  END IF;

  SELECT *
  INTO v_new_account
  FROM public.forex_accounts
  WHERE id = p_forex_account_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy tài khoản Forex mới.';
  END IF;

  -- Lock both wallets in deterministic text-id order for the same reason.
  PERFORM 1
  FROM public.wallets
  WHERE user_id = v_user_id
    AND id IN (v_old.wallet_id, p_wallet_id)
  ORDER BY id
  FOR UPDATE;

  SELECT *
  INTO v_old_wallet
  FROM public.wallets
  WHERE id = v_old.wallet_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy ví cũ của giao dịch.';
  END IF;

  SELECT *
  INTO v_new_wallet
  FROM public.wallets
  WHERE id = p_wallet_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy ví mới của giao dịch.';
  END IF;

  IF v_old_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_old_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = v_old.forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_old_account_balance := v_old_account.current_equity;
  END IF;

  IF p_forex_account_id = v_old.forex_account_id THEN
    v_new_account_balance := v_old_account_balance;
  ELSIF v_new_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_new_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = p_forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_new_account_balance := v_new_account.current_equity;
  END IF;

  v_reverse_old_balance_delta := CASE
    WHEN v_old.type = 'deposit' THEN -v_old.amount
    ELSE v_old.amount
  END;
  v_apply_new_balance_delta := CASE
    WHEN p_type = 'deposit' THEN v_amount
    ELSE -v_amount
  END;

  IF p_forex_account_id = v_old.forex_account_id THEN
    v_same_account_balance :=
      v_old_account_balance +
      v_reverse_old_balance_delta +
      v_apply_new_balance_delta;

    IF v_same_account_balance < 0 THEN
      RAISE EXCEPTION 'Balance Forex không đủ để cập nhật giao dịch.';
    END IF;
  ELSE
    IF v_old_account_balance + v_reverse_old_balance_delta < 0 THEN
      RAISE EXCEPTION 'Không thể hoàn nguyên Balance của tài khoản Forex cũ.';
    END IF;

    IF v_new_account_balance + v_apply_new_balance_delta < 0 THEN
      RAISE EXCEPTION 'Balance Forex mới không đủ để cập nhật giao dịch.';
    END IF;
  END IF;

  IF v_old.type = 'deposit' THEN
    v_reverse_old_wallet_delta :=
      COALESCE(v_old.amount, 0) + COALESCE(v_old.fee, 0);
  ELSE
    v_reverse_old_wallet_delta :=
      -(COALESCE(v_old.amount, 0) - COALESCE(v_old.fee, 0));
  END IF;

  IF p_type = 'deposit' THEN
    v_apply_new_wallet_delta := -(v_amount + v_fee);
  ELSE
    v_apply_new_wallet_delta := v_amount - v_fee;
  END IF;

  IF p_wallet_id = v_old.wallet_id THEN
    v_same_wallet_balance :=
      v_old_wallet.balance +
      v_reverse_old_wallet_delta +
      v_apply_new_wallet_delta;

    IF v_same_wallet_balance < 0 THEN
      RAISE EXCEPTION 'Số dư ví không đủ để cập nhật giao dịch Forex.';
    END IF;
  ELSE
    IF v_old_wallet.balance + v_reverse_old_wallet_delta < 0 THEN
      RAISE EXCEPTION 'Không thể hoàn nguyên số dư ví cũ.';
    END IF;

    IF v_new_wallet.balance + v_apply_new_wallet_delta < 0 THEN
      RAISE EXCEPTION 'Số dư ví mới không đủ để cập nhật giao dịch Forex.';
    END IF;
  END IF;

  IF p_forex_account_id = v_old.forex_account_id THEN
    UPDATE public.forex_accounts
    SET current_equity = v_same_account_balance,
        updated_at = now()
    WHERE id = p_forex_account_id
      AND user_id = v_user_id;
  ELSE
    UPDATE public.forex_accounts
    SET current_equity = v_old_account_balance + v_reverse_old_balance_delta,
        updated_at = now()
    WHERE id = v_old.forex_account_id
      AND user_id = v_user_id;

    UPDATE public.forex_accounts
    SET current_equity = v_new_account_balance + v_apply_new_balance_delta,
        updated_at = now()
    WHERE id = p_forex_account_id
      AND user_id = v_user_id;
  END IF;

  IF p_wallet_id = v_old.wallet_id THEN
    UPDATE public.wallets
    SET balance = v_same_wallet_balance,
        updated_at = now()
    WHERE id = p_wallet_id
      AND user_id = v_user_id;
  ELSE
    UPDATE public.wallets
    SET balance = balance + v_reverse_old_wallet_delta,
        updated_at = now()
    WHERE id = v_old.wallet_id
      AND user_id = v_user_id;

    UPDATE public.wallets
    SET balance = balance + v_apply_new_wallet_delta,
        updated_at = now()
    WHERE id = p_wallet_id
      AND user_id = v_user_id;
  END IF;

  UPDATE public.forex_cash_transactions
  SET forex_account_id = p_forex_account_id,
      wallet_id = p_wallet_id,
      type = p_type,
      amount = v_amount,
      currency = 'VND',
      fee = v_fee,
      transaction_date = p_transaction_date,
      transaction_time = COALESCE(p_transaction_time, localtime),
      notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
      updated_at = now()
  WHERE id = p_id
    AND user_id = v_user_id
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_forex_cash_transaction(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_transaction public.forex_cash_transactions%rowtype;
  v_account public.forex_accounts%rowtype;
  v_wallet public.wallets%rowtype;
  v_account_balance numeric;
  v_reverse_balance_delta numeric;
  v_reverse_wallet_delta numeric;
  v_new_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Không có quyền ghi dữ liệu tài chính.';
  END IF;

  SELECT *
  INTO v_transaction
  FROM public.forex_cash_transactions
  WHERE id = p_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy giao dịch Forex cần xóa.';
  END IF;

  SELECT *
  INTO v_account
  FROM public.forex_accounts
  WHERE id = v_transaction.forex_account_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy tài khoản Forex liên kết.';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.wallets
  WHERE id = v_transaction.wallet_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy ví liên kết.';
  END IF;

  IF v_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = v_transaction.forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_account_balance := v_account.current_equity;
  END IF;

  v_reverse_balance_delta := CASE
    WHEN v_transaction.type = 'deposit' THEN -v_transaction.amount
    ELSE v_transaction.amount
  END;
  v_new_balance := v_account_balance + v_reverse_balance_delta;

  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'Không thể hoàn nguyên Balance Forex về số âm.';
  END IF;

  IF v_transaction.type = 'deposit' THEN
    v_reverse_wallet_delta :=
      COALESCE(v_transaction.amount, 0) + COALESCE(v_transaction.fee, 0);
  ELSE
    v_reverse_wallet_delta :=
      -(COALESCE(v_transaction.amount, 0) - COALESCE(v_transaction.fee, 0));
  END IF;

  IF v_wallet.balance + v_reverse_wallet_delta < 0 THEN
    RAISE EXCEPTION 'Số dư ví không đủ để hoàn nguyên giao dịch Forex.';
  END IF;

  UPDATE public.forex_accounts
  SET current_equity = v_new_balance,
      updated_at = now()
  WHERE id = v_transaction.forex_account_id
    AND user_id = v_user_id;

  UPDATE public.wallets
  SET balance = balance + v_reverse_wallet_delta,
      updated_at = now()
  WHERE id = v_transaction.wallet_id
    AND user_id = v_user_id;

  DELETE FROM public.forex_cash_transactions
  WHERE id = p_id
    AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_forex_cash_transaction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_forex_cash_transaction(uuid) TO authenticated;

-- END FOREX-BALANCE-CASHFLOW-SSOT-1 CANONICAL OVERLAY


-- BEGIN FOREX-BALANCE-ASOF-1 CANONICAL OVERLAY
-- FOREX-BALANCE-ASOF-1
-- Persist observed broker Balance snapshots so historical Forex performance is
-- based on recorded facts, never reconstructed from today's Balance.
BEGIN;

CREATE TABLE IF NOT EXISTS public.forex_balance_snapshots (
  id                    uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id               uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  forex_account_id      uuid        NOT NULL REFERENCES public.forex_accounts(id) ON DELETE CASCADE,
  balance               numeric     NOT NULL,
  source                text        NOT NULL,
  source_transaction_id uuid        REFERENCES public.forex_cash_transactions(id) ON DELETE SET NULL,
  captured_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT forex_balance_snapshots_pkey PRIMARY KEY (id),
  CONSTRAINT forex_balance_snapshots_balance_check CHECK (balance >= 0),
  CONSTRAINT forex_balance_snapshots_source_check CHECK (
    source IN ('manual','deposit','withdrawal','backfill')
  )
);

CREATE INDEX IF NOT EXISTS forex_balance_snapshots_user_account_captured_idx
  ON public.forex_balance_snapshots (user_id, forex_account_id, captured_at DESC, id DESC);

ALTER TABLE public.forex_balance_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS forex_balance_snapshots_household_select
  ON public.forex_balance_snapshots;
CREATE POLICY forex_balance_snapshots_household_select
  ON public.forex_balance_snapshots
  FOR SELECT TO authenticated
  USING (user_id = public.current_finance_scope_owner_user_id());

-- Snapshot history is append-only and DB-maintained. Browser clients may read
-- it, but future manual/cash mutations must write snapshots inside their
-- server-authoritative PostgreSQL transaction boundary.
REVOKE ALL ON TABLE public.forex_balance_snapshots
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.forex_balance_snapshots TO authenticated;

-- Deployment baseline: record the Balance that is authoritative at cutover.
-- This intentionally does not fabricate older history. Accounts without an
-- entered Balance remain unknown historically until a real snapshot exists.
INSERT INTO public.forex_balance_snapshots (
  user_id,
  forex_account_id,
  balance,
  source,
  captured_at
)
SELECT
  fa.user_id,
  fa.id,
  fa.current_equity,
  'backfill',
  now()
FROM public.forex_accounts fa
WHERE fa.current_equity IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.forex_balance_snapshots existing
    WHERE existing.user_id = fa.user_id
      AND existing.forex_account_id = fa.id
  );

COMMIT;
-- END FOREX-BALANCE-ASOF-1 CANONICAL OVERLAY

-- BEGIN FOREX-BALANCE-ASOF-1B CANONICAL OVERLAY
DO $$
BEGIN
  IF to_regclass('public.forex_balance_snapshots') IS NULL THEN
    RAISE EXCEPTION 'FOREX-BALANCE-ASOF-1 must be applied before FOREX-BALANCE-ASOF-1B.';
  END IF;
END;
$$;

-- Snapshot history must survive deletion of the cash-ledger row that caused
-- it. Remove the old FK shape regardless of whether 1A used the default name,
-- then recreate the relationship as nullable ON DELETE SET NULL.
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN unnest(con.conkey) WITH ORDINALITY AS cols(attnum, ordinality) ON true
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = cols.attnum
    WHERE con.contype = 'f'
      AND nsp.nspname = 'public'
      AND rel.relname = 'forex_balance_snapshots'
      AND att.attname = 'source_transaction_id'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.forex_balance_snapshots DROP CONSTRAINT %I',
      v_constraint
    );
  END LOOP;
END;
$$;

ALTER TABLE public.forex_balance_snapshots
  ADD CONSTRAINT forex_balance_snapshots_source_transaction_id_fkey
  FOREIGN KEY (source_transaction_id)
  REFERENCES public.forex_cash_transactions(id)
  ON DELETE SET NULL;

-- Reassert the client contract: authenticated clients can read snapshot
-- history, but only trusted database functions can append it.
ALTER TABLE public.forex_balance_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.forex_balance_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.forex_balance_snapshots TO authenticated;

CREATE OR REPLACE FUNCTION public.capture_forex_balance_snapshot(
  p_user_id uuid,
  p_forex_account_id uuid,
  p_balance numeric,
  p_source text,
  p_source_transaction_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Snapshot owner is required.';
  END IF;

  IF p_balance IS NULL OR p_balance < 0 THEN
    RAISE EXCEPTION 'Snapshot Balance must be a non-negative number.';
  END IF;

  IF p_source NOT IN ('manual', 'deposit', 'withdrawal', 'backfill') THEN
    RAISE EXCEPTION 'Unsupported Forex Balance snapshot source.';
  END IF;

  IF p_source IN ('manual', 'backfill') AND p_source_transaction_id IS NOT NULL THEN
    RAISE EXCEPTION 'Manual/backfill snapshots cannot reference a cash transaction.';
  END IF;

  IF p_source IN ('deposit', 'withdrawal') AND p_source_transaction_id IS NULL THEN
    RAISE EXCEPTION 'Cash-flow snapshots require a source transaction.';
  END IF;

  PERFORM 1
  FROM public.forex_accounts
  WHERE id = p_forex_account_id
    AND user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Forex account does not belong to the finance owner.';
  END IF;

  IF p_source_transaction_id IS NOT NULL THEN
    PERFORM 1
    FROM public.forex_cash_transactions
    WHERE id = p_source_transaction_id
      AND user_id = p_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Source Forex cash transaction does not belong to the finance owner.';
    END IF;
  END IF;

  INSERT INTO public.forex_balance_snapshots (
    id,
    user_id,
    forex_account_id,
    balance,
    source,
    source_transaction_id,
    captured_at
  )
  VALUES (
    gen_random_uuid(),
    p_user_id,
    p_forex_account_id,
    p_balance,
    p_source,
    p_source_transaction_id,
    now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.capture_forex_balance_snapshot(uuid,uuid,numeric,text,uuid) FROM PUBLIC, anon, authenticated;

-- New accounts with an initial Balance must also receive their first manual
-- snapshot; otherwise 1C would incorrectly report missing Balance history.
CREATE OR REPLACE FUNCTION public.create_forex_account_atomic(
  p_id uuid,
  p_name text,
  p_broker text,
  p_account_number text,
  p_currency text,
  p_status text,
  p_opened_at date,
  p_notes text,
  p_current_equity numeric
)
RETURNS public.forex_accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_result public.forex_accounts%rowtype;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No finance write permission.';
  END IF;

  IF NULLIF(trim(COALESCE(p_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Forex account name is required.';
  END IF;

  IF NULLIF(trim(COALESCE(p_broker, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Forex broker is required.';
  END IF;

  IF p_status NOT IN ('active', 'inactive', 'archived') THEN
    RAISE EXCEPTION 'Invalid Forex account status.';
  END IF;

  IF upper(COALESCE(p_currency, 'VND')) <> 'VND' THEN
    RAISE EXCEPTION 'Forex accounts currently support VND only.';
  END IF;

  IF p_current_equity IS NOT NULL AND p_current_equity < 0 THEN
    RAISE EXCEPTION 'Forex Balance cannot be negative.';
  END IF;

  INSERT INTO public.forex_accounts (
    id,
    user_id,
    name,
    broker,
    account_number,
    currency,
    status,
    opened_at,
    notes,
    current_equity
  )
  VALUES (
    p_id,
    v_user_id,
    trim(p_name),
    trim(p_broker),
    NULLIF(trim(COALESCE(p_account_number, '')), ''),
    'VND',
    p_status,
    p_opened_at,
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    p_current_equity
  )
  RETURNING * INTO v_result;

  IF p_current_equity IS NOT NULL THEN
    PERFORM public.capture_forex_balance_snapshot(
      v_user_id,
      p_id,
      p_current_equity,
      'manual',
      NULL
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_forex_account_atomic(uuid,text,text,text,text,text,date,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_forex_account_atomic(uuid,text,text,text,text,text,date,text,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_forex_account_atomic(
  p_id uuid,
  p_name text,
  p_broker text,
  p_account_number text,
  p_currency text,
  p_status text,
  p_opened_at date,
  p_notes text,
  p_current_equity numeric
)
RETURNS public.forex_accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_old public.forex_accounts%rowtype;
  v_result public.forex_accounts%rowtype;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No finance write permission.';
  END IF;

  IF NULLIF(trim(COALESCE(p_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Forex account name is required.';
  END IF;

  IF NULLIF(trim(COALESCE(p_broker, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Forex broker is required.';
  END IF;

  IF p_status NOT IN ('active', 'inactive', 'archived') THEN
    RAISE EXCEPTION 'Invalid Forex account status.';
  END IF;

  IF upper(COALESCE(p_currency, 'VND')) <> 'VND' THEN
    RAISE EXCEPTION 'Forex accounts currently support VND only.';
  END IF;

  IF p_current_equity IS NOT NULL AND p_current_equity < 0 THEN
    RAISE EXCEPTION 'Forex Balance cannot be negative.';
  END IF;

  SELECT *
  INTO v_old
  FROM public.forex_accounts
  WHERE id = p_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Forex account not found.';
  END IF;

  -- A non-null historical observation cannot be represented as "unknown" in
  -- the append-only snapshot model because Balance snapshots are intentionally
  -- NOT NULL. Fail closed instead of silently leaving a stale latest snapshot.
  IF v_old.current_equity IS NOT NULL AND p_current_equity IS NULL THEN
    RAISE EXCEPTION 'Existing Forex Balance cannot be cleared once history exists.';
  END IF;

  UPDATE public.forex_accounts
  SET name = trim(p_name),
      broker = trim(p_broker),
      account_number = NULLIF(trim(COALESCE(p_account_number, '')), ''),
      currency = 'VND',
      status = p_status,
      opened_at = p_opened_at,
      notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
      current_equity = p_current_equity,
      updated_at = now()
  WHERE id = p_id
    AND user_id = v_user_id
  RETURNING * INTO v_result;

  IF p_current_equity IS NOT NULL
     AND p_current_equity IS DISTINCT FROM v_old.current_equity THEN
    PERFORM public.capture_forex_balance_snapshot(
      v_user_id,
      p_id,
      p_current_equity,
      'manual',
      NULL
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_forex_account_atomic(uuid,text,text,text,text,text,date,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_forex_account_atomic(uuid,text,text,text,text,text,date,text,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_forex_cash_transaction(
  p_id uuid,
  p_forex_account_id uuid,
  p_wallet_id text,
  p_type text,
  p_amount numeric,
  p_currency text,
  p_fee numeric,
  p_transaction_date date,
  p_transaction_time time without time zone,
  p_notes text
)
RETURNS public.forex_cash_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_wallet public.wallets%rowtype;
  v_account public.forex_accounts%rowtype;
  v_result public.forex_cash_transactions%rowtype;
  v_amount numeric := COALESCE(p_amount, 0);
  v_fee numeric := COALESCE(p_fee, 0);
  v_wallet_delta numeric;
  v_balance_delta numeric;
  v_account_balance numeric;
  v_new_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No finance write permission.';
  END IF;

  IF p_type NOT IN ('deposit', 'withdrawal') THEN
    RAISE EXCEPTION 'Invalid Forex cash transaction type.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero.';
  END IF;

  IF v_fee < 0 THEN
    RAISE EXCEPTION 'Fee cannot be negative.';
  END IF;

  IF p_type = 'withdrawal' AND v_fee >= v_amount THEN
    RAISE EXCEPTION 'Withdrawal fee must be less than the withdrawal amount.';
  END IF;

  IF upper(COALESCE(p_currency, 'VND')) <> 'VND' THEN
    RAISE EXCEPTION 'Forex Cash only supports VND.';
  END IF;

  SELECT *
  INTO v_account
  FROM public.forex_accounts
  WHERE id = p_forex_account_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Forex account not found.';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.wallets
  WHERE id = p_wallet_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked wallet not found.';
  END IF;

  IF v_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = p_forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_account_balance := v_account.current_equity;
  END IF;

  v_balance_delta := CASE
    WHEN p_type = 'deposit' THEN v_amount
    ELSE -v_amount
  END;
  v_new_balance := v_account_balance + v_balance_delta;

  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'Forex Balance is insufficient for this withdrawal.';
  END IF;

  IF p_type = 'deposit' THEN
    v_wallet_delta := -(v_amount + v_fee);
  ELSE
    v_wallet_delta := v_amount - v_fee;
  END IF;

  IF v_wallet.balance + v_wallet_delta < 0 THEN
    RAISE EXCEPTION 'Wallet balance is insufficient for this Forex transaction.';
  END IF;

  INSERT INTO public.forex_cash_transactions (
    id,
    user_id,
    forex_account_id,
    wallet_id,
    type,
    amount,
    currency,
    fee,
    transaction_date,
    transaction_time,
    notes
  )
  VALUES (
    p_id,
    v_user_id,
    p_forex_account_id,
    p_wallet_id,
    p_type,
    v_amount,
    'VND',
    v_fee,
    p_transaction_date,
    COALESCE(p_transaction_time, localtime),
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_result;

  UPDATE public.forex_accounts
  SET current_equity = v_new_balance,
      updated_at = now()
  WHERE id = p_forex_account_id
    AND user_id = v_user_id;

  UPDATE public.wallets
  SET balance = balance + v_wallet_delta,
      updated_at = now()
  WHERE id = p_wallet_id
    AND user_id = v_user_id;

  PERFORM public.capture_forex_balance_snapshot(
    v_user_id,
    p_forex_account_id,
    v_new_balance,
    p_type,
    v_result.id
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_forex_cash_transaction(
  p_id uuid,
  p_forex_account_id uuid,
  p_wallet_id text,
  p_type text,
  p_amount numeric,
  p_currency text,
  p_fee numeric,
  p_transaction_date date,
  p_transaction_time time without time zone,
  p_notes text
)
RETURNS public.forex_cash_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_old public.forex_cash_transactions%rowtype;
  v_old_account public.forex_accounts%rowtype;
  v_new_account public.forex_accounts%rowtype;
  v_old_wallet public.wallets%rowtype;
  v_new_wallet public.wallets%rowtype;
  v_result public.forex_cash_transactions%rowtype;
  v_amount numeric := COALESCE(p_amount, 0);
  v_fee numeric := COALESCE(p_fee, 0);
  v_reverse_old_wallet_delta numeric;
  v_apply_new_wallet_delta numeric;
  v_reverse_old_balance_delta numeric;
  v_apply_new_balance_delta numeric;
  v_old_account_balance numeric;
  v_new_account_balance numeric;
  v_same_account_balance numeric;
  v_same_wallet_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No finance write permission.';
  END IF;

  IF p_type NOT IN ('deposit', 'withdrawal') THEN
    RAISE EXCEPTION 'Invalid Forex cash transaction type.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero.';
  END IF;

  IF v_fee < 0 THEN
    RAISE EXCEPTION 'Fee cannot be negative.';
  END IF;

  IF p_type = 'withdrawal' AND v_fee >= v_amount THEN
    RAISE EXCEPTION 'Withdrawal fee must be less than the withdrawal amount.';
  END IF;

  IF upper(COALESCE(p_currency, 'VND')) <> 'VND' THEN
    RAISE EXCEPTION 'Forex Cash only supports VND.';
  END IF;

  SELECT *
  INTO v_old
  FROM public.forex_cash_transactions
  WHERE id = p_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Forex transaction to update was not found.';
  END IF;

  PERFORM 1
  FROM public.forex_accounts
  WHERE user_id = v_user_id
    AND id IN (v_old.forex_account_id, p_forex_account_id)
  ORDER BY id
  FOR UPDATE;

  SELECT *
  INTO v_old_account
  FROM public.forex_accounts
  WHERE id = v_old.forex_account_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Old Forex account was not found.';
  END IF;

  SELECT *
  INTO v_new_account
  FROM public.forex_accounts
  WHERE id = p_forex_account_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'New Forex account was not found.';
  END IF;

  PERFORM 1
  FROM public.wallets
  WHERE user_id = v_user_id
    AND id IN (v_old.wallet_id, p_wallet_id)
  ORDER BY id
  FOR UPDATE;

  SELECT *
  INTO v_old_wallet
  FROM public.wallets
  WHERE id = v_old.wallet_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Old wallet was not found.';
  END IF;

  SELECT *
  INTO v_new_wallet
  FROM public.wallets
  WHERE id = p_wallet_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'New wallet was not found.';
  END IF;

  IF v_old_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_old_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = v_old.forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_old_account_balance := v_old_account.current_equity;
  END IF;

  IF p_forex_account_id = v_old.forex_account_id THEN
    v_new_account_balance := v_old_account_balance;
  ELSIF v_new_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_new_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = p_forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_new_account_balance := v_new_account.current_equity;
  END IF;

  v_reverse_old_balance_delta := CASE
    WHEN v_old.type = 'deposit' THEN -v_old.amount
    ELSE v_old.amount
  END;
  v_apply_new_balance_delta := CASE
    WHEN p_type = 'deposit' THEN v_amount
    ELSE -v_amount
  END;

  IF p_forex_account_id = v_old.forex_account_id THEN
    v_same_account_balance :=
      v_old_account_balance +
      v_reverse_old_balance_delta +
      v_apply_new_balance_delta;

    IF v_same_account_balance < 0 THEN
      RAISE EXCEPTION 'Forex Balance is insufficient to update this transaction.';
    END IF;
  ELSE
    IF v_old_account_balance + v_reverse_old_balance_delta < 0 THEN
      RAISE EXCEPTION 'Cannot reverse the old Forex account Balance below zero.';
    END IF;

    IF v_new_account_balance + v_apply_new_balance_delta < 0 THEN
      RAISE EXCEPTION 'New Forex account Balance is insufficient.';
    END IF;
  END IF;

  IF v_old.type = 'deposit' THEN
    v_reverse_old_wallet_delta :=
      COALESCE(v_old.amount, 0) + COALESCE(v_old.fee, 0);
  ELSE
    v_reverse_old_wallet_delta :=
      -(COALESCE(v_old.amount, 0) - COALESCE(v_old.fee, 0));
  END IF;

  IF p_type = 'deposit' THEN
    v_apply_new_wallet_delta := -(v_amount + v_fee);
  ELSE
    v_apply_new_wallet_delta := v_amount - v_fee;
  END IF;

  IF p_wallet_id = v_old.wallet_id THEN
    v_same_wallet_balance :=
      v_old_wallet.balance +
      v_reverse_old_wallet_delta +
      v_apply_new_wallet_delta;

    IF v_same_wallet_balance < 0 THEN
      RAISE EXCEPTION 'Wallet balance is insufficient to update this Forex transaction.';
    END IF;
  ELSE
    IF v_old_wallet.balance + v_reverse_old_wallet_delta < 0 THEN
      RAISE EXCEPTION 'Cannot reverse the old wallet below zero.';
    END IF;

    IF v_new_wallet.balance + v_apply_new_wallet_delta < 0 THEN
      RAISE EXCEPTION 'New wallet balance is insufficient.';
    END IF;
  END IF;

  IF p_forex_account_id = v_old.forex_account_id THEN
    UPDATE public.forex_accounts
    SET current_equity = v_same_account_balance,
        updated_at = now()
    WHERE id = p_forex_account_id
      AND user_id = v_user_id;
  ELSE
    UPDATE public.forex_accounts
    SET current_equity = v_old_account_balance + v_reverse_old_balance_delta,
        updated_at = now()
    WHERE id = v_old.forex_account_id
      AND user_id = v_user_id;

    UPDATE public.forex_accounts
    SET current_equity = v_new_account_balance + v_apply_new_balance_delta,
        updated_at = now()
    WHERE id = p_forex_account_id
      AND user_id = v_user_id;
  END IF;

  IF p_wallet_id = v_old.wallet_id THEN
    UPDATE public.wallets
    SET balance = v_same_wallet_balance,
        updated_at = now()
    WHERE id = p_wallet_id
      AND user_id = v_user_id;
  ELSE
    UPDATE public.wallets
    SET balance = balance + v_reverse_old_wallet_delta,
        updated_at = now()
    WHERE id = v_old.wallet_id
      AND user_id = v_user_id;

    UPDATE public.wallets
    SET balance = balance + v_apply_new_wallet_delta,
        updated_at = now()
    WHERE id = p_wallet_id
      AND user_id = v_user_id;
  END IF;

  UPDATE public.forex_cash_transactions
  SET forex_account_id = p_forex_account_id,
      wallet_id = p_wallet_id,
      type = p_type,
      amount = v_amount,
      currency = 'VND',
      fee = v_fee,
      transaction_date = p_transaction_date,
      transaction_time = COALESCE(p_transaction_time, localtime),
      notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
      updated_at = now()
  WHERE id = p_id
    AND user_id = v_user_id
  RETURNING * INTO v_result;

  IF p_forex_account_id = v_old.forex_account_id THEN
    PERFORM public.capture_forex_balance_snapshot(
      v_user_id,
      p_forex_account_id,
      v_same_account_balance,
      p_type,
      p_id
    );
  ELSE
    PERFORM public.capture_forex_balance_snapshot(
      v_user_id,
      v_old.forex_account_id,
      v_old_account_balance + v_reverse_old_balance_delta,
      v_old.type,
      p_id
    );

    PERFORM public.capture_forex_balance_snapshot(
      v_user_id,
      p_forex_account_id,
      v_new_account_balance + v_apply_new_balance_delta,
      p_type,
      p_id
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_forex_cash_transaction(uuid,uuid,text,text,numeric,text,numeric,date,time without time zone,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_forex_cash_transaction(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := public.current_finance_write_owner_user_id();
  v_transaction public.forex_cash_transactions%rowtype;
  v_account public.forex_accounts%rowtype;
  v_wallet public.wallets%rowtype;
  v_account_balance numeric;
  v_reverse_balance_delta numeric;
  v_reverse_wallet_delta numeric;
  v_new_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No finance write permission.';
  END IF;

  SELECT *
  INTO v_transaction
  FROM public.forex_cash_transactions
  WHERE id = p_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Forex transaction to delete was not found.';
  END IF;

  SELECT *
  INTO v_account
  FROM public.forex_accounts
  WHERE id = v_transaction.forex_account_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked Forex account was not found.';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.wallets
  WHERE id = v_transaction.wallet_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked wallet was not found.';
  END IF;

  IF v_account.current_equity IS NULL THEN
    SELECT COALESCE(
      SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END),
      0
    )
    INTO v_account_balance
    FROM public.forex_cash_transactions
    WHERE forex_account_id = v_transaction.forex_account_id
      AND user_id = v_user_id;
  ELSE
    v_account_balance := v_account.current_equity;
  END IF;

  v_reverse_balance_delta := CASE
    WHEN v_transaction.type = 'deposit' THEN -v_transaction.amount
    ELSE v_transaction.amount
  END;
  v_new_balance := v_account_balance + v_reverse_balance_delta;

  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'Cannot reverse Forex Balance below zero.';
  END IF;

  IF v_transaction.type = 'deposit' THEN
    v_reverse_wallet_delta :=
      COALESCE(v_transaction.amount, 0) + COALESCE(v_transaction.fee, 0);
  ELSE
    v_reverse_wallet_delta :=
      -(COALESCE(v_transaction.amount, 0) - COALESCE(v_transaction.fee, 0));
  END IF;

  IF v_wallet.balance + v_reverse_wallet_delta < 0 THEN
    RAISE EXCEPTION 'Wallet balance is insufficient to reverse this Forex transaction.';
  END IF;

  UPDATE public.forex_accounts
  SET current_equity = v_new_balance,
      updated_at = now()
  WHERE id = v_transaction.forex_account_id
    AND user_id = v_user_id;

  UPDATE public.wallets
  SET balance = balance + v_reverse_wallet_delta,
      updated_at = now()
  WHERE id = v_transaction.wallet_id
    AND user_id = v_user_id;

  -- Capture before deleting the source row. ON DELETE SET NULL preserves the
  -- immutable snapshot while clearing the now-dead ledger reference.
  PERFORM public.capture_forex_balance_snapshot(
    v_user_id,
    v_transaction.forex_account_id,
    v_new_balance,
    v_transaction.type,
    v_transaction.id
  );

  DELETE FROM public.forex_cash_transactions
  WHERE id = p_id
    AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_forex_cash_transaction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_forex_cash_transaction(uuid) TO authenticated;
-- END FOREX-BALANCE-ASOF-1B CANONICAL OVERLAY

-- WALLET-RECONCILIATION-CENTER-1
-- Durable, atomic wallet reconciliation receipts.
-- Reconciliation updates wallet.balance without creating synthetic cash-flow transactions.

CREATE TABLE IF NOT EXISTS public.wallet_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  wallet_id text NOT NULL REFERENCES public.wallets(id) ON DELETE RESTRICT,
  expected_balance numeric NOT NULL,
  actual_balance numeric NOT NULL,
  difference numeric GENERATED ALWAYS AS (actual_balance - expected_balance) STORED,
  balance_revision bigint,
  note text,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reconciled_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallet_reconciliations_actual_nonnegative CHECK (actual_balance >= 0),
  CONSTRAINT wallet_reconciliations_note_length CHECK (note IS NULL OR char_length(note) <= 500)
);

CREATE INDEX IF NOT EXISTS wallet_reconciliations_user_reconciled_idx
  ON public.wallet_reconciliations (user_id, reconciled_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS wallet_reconciliations_wallet_reconciled_idx
  ON public.wallet_reconciliations (wallet_id, reconciled_at DESC, id DESC);

ALTER TABLE public.wallet_reconciliations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wallet_reconciliations_select ON public.wallet_reconciliations;
CREATE POLICY wallet_reconciliations_select
ON public.wallet_reconciliations
FOR SELECT
TO authenticated
USING (user_id = public.current_finance_scope_owner_user_id());

REVOKE ALL ON TABLE public.wallet_reconciliations FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.wallet_reconciliations FROM authenticated;
GRANT SELECT ON TABLE public.wallet_reconciliations TO authenticated;

-- WALLET-RECONCILIATION-STATUS-UX-1: version only actual balance mutations.
-- This avoids false "needs review" after editing wallet name/type and preserves
-- an immutable check marker even when a balance later returns to its old value.
CREATE OR REPLACE FUNCTION public.wallet_balance_revision_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.balance_revision := 0;
  ELSIF NEW.balance IS DISTINCT FROM OLD.balance THEN
    NEW.balance_revision := OLD.balance_revision + 1;
  ELSE
    NEW.balance_revision := OLD.balance_revision;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_balance_revision_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_wallet_balance_revision ON public.wallets;
CREATE TRIGGER trg_wallet_balance_revision
BEFORE INSERT OR UPDATE ON public.wallets
FOR EACH ROW EXECUTE FUNCTION public.wallet_balance_revision_guard();

CREATE OR REPLACE FUNCTION public.reconcile_wallet_balance_atomic(
  p_wallet_id text,
  p_expected_balance numeric,
  p_actual_balance numeric,
  p_note text DEFAULT NULL
)
RETURNS SETOF public.wallet_reconciliations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_user_id uuid := auth.uid();
  v_owner_user_id uuid;
  v_wallet public.wallets%rowtype;
  v_note text := NULLIF(trim(COALESCE(p_note, '')), '');
  v_balance_revision bigint;
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MFR01';
  END IF;

  v_owner_user_id := public.current_finance_write_owner_user_id();
  IF v_owner_user_id IS NULL THEN
    RAISE EXCEPTION 'Write permission required' USING ERRCODE = 'MFR06';
  END IF;

  IF p_wallet_id IS NULL OR trim(p_wallet_id) = '' OR
     p_expected_balance IS NULL OR p_actual_balance IS NULL OR
     p_actual_balance < 0 THEN
    RAISE EXCEPTION 'Invalid reconciliation input' USING ERRCODE = 'MFR04';
  END IF;

  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'Reconciliation note too long' USING ERRCODE = 'MFR07';
  END IF;

  SELECT *
    INTO v_wallet
  FROM public.wallets
  WHERE id = p_wallet_id
    AND user_id = v_owner_user_id
    AND type <> 'investment'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'MFR03';
  END IF;

  IF v_wallet.balance IS DISTINCT FROM p_expected_balance THEN
    RAISE EXCEPTION 'Wallet balance changed' USING ERRCODE = 'MFR02';
  END IF;

  v_balance_revision := v_wallet.balance_revision;
  IF p_actual_balance IS DISTINCT FROM p_expected_balance THEN
    UPDATE public.wallets
    SET balance = p_actual_balance
    WHERE id = v_wallet.id
      AND user_id = v_owner_user_id
    RETURNING balance_revision INTO v_balance_revision;
  END IF;

  RETURN QUERY
  INSERT INTO public.wallet_reconciliations (
    user_id,
    wallet_id,
    expected_balance,
    actual_balance,
    note,
    actor_user_id,
    balance_revision
  )
  VALUES (
    v_owner_user_id,
    v_wallet.id,
    p_expected_balance,
    p_actual_balance,
    v_note,
    v_actor_user_id,
    v_balance_revision
  )
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_wallet_balance_atomic(text,numeric,numeric,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_wallet_balance_atomic(text,numeric,numeric,text)
  TO authenticated;

COMMENT ON TABLE public.wallet_reconciliations IS
  'Durable receipts for manual wallet balance reconciliation. These records are operational/audit provenance and do not represent cash-flow transactions.';

-- WALLET-RECONCILIATION-COVERAGE-SSOT-1
-- One authoritative latest reconciliation receipt per Wallet.
-- Recent history limits are presentation-only and must not define coverage.

CREATE OR REPLACE FUNCTION public.get_wallet_reconciliation_coverage()
RETURNS SETOF public.wallet_reconciliations
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT ON (wr.wallet_id) wr.*
  FROM public.wallet_reconciliations AS wr
  WHERE wr.user_id = public.current_finance_scope_owner_user_id()
  ORDER BY wr.wallet_id, wr.reconciled_at DESC, wr.id DESC;
$$;

REVOKE ALL ON FUNCTION public.get_wallet_reconciliation_coverage()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_wallet_reconciliation_coverage() TO authenticated;

COMMENT ON FUNCTION public.get_wallet_reconciliation_coverage() IS
  'Returns the latest reconciliation receipt per wallet for the active finance scope; uncapped coverage read model.';

-- TRANSACTION-RULES-1
-- User-configurable, household-scoped transaction classification/routing rules.
-- Rules never write transactions by themselves. Manual entry requires explicit
-- "Apply suggestion"; CSV rules are materialized only in preview before import.

CREATE TABLE IF NOT EXISTS public.transaction_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 100,
  transaction_type text NOT NULL,
  note_contains text,
  wallet_id text REFERENCES public.wallets(id) ON DELETE RESTRICT,
  amount_min numeric,
  amount_max numeric,
  action_category_id text REFERENCES public.categories(id) ON DELETE RESTRICT,
  action_wallet_id text REFERENCES public.wallets(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transaction_rules_name_nonempty CHECK (trim(name) <> ''),
  CONSTRAINT transaction_rules_name_length CHECK (char_length(name) <= 80),
  CONSTRAINT transaction_rules_priority_check CHECK (priority BETWEEN 0 AND 9999),
  CONSTRAINT transaction_rules_type_check CHECK (transaction_type IN ('income','expense')),
  CONSTRAINT transaction_rules_amount_min_check CHECK (amount_min IS NULL OR amount_min >= 0),
  CONSTRAINT transaction_rules_amount_max_check CHECK (amount_max IS NULL OR amount_max >= 0),
  CONSTRAINT transaction_rules_amount_range_check CHECK (
    amount_min IS NULL OR amount_max IS NULL OR amount_min <= amount_max
  ),
  CONSTRAINT transaction_rules_action_check CHECK (
    action_category_id IS NOT NULL OR action_wallet_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS transaction_rules_user_priority_idx
  ON public.transaction_rules (user_id, enabled DESC, priority ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS transaction_rules_wallet_idx
  ON public.transaction_rules (wallet_id)
  WHERE wallet_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_transaction_rules_updated_at ON public.transaction_rules;
CREATE TRIGGER trg_transaction_rules_updated_at
BEFORE UPDATE ON public.transaction_rules
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.transaction_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transaction_rules_select ON public.transaction_rules;
DROP POLICY IF EXISTS transaction_rules_insert ON public.transaction_rules;
DROP POLICY IF EXISTS transaction_rules_update ON public.transaction_rules;
DROP POLICY IF EXISTS transaction_rules_delete ON public.transaction_rules;

CREATE POLICY transaction_rules_select
ON public.transaction_rules
FOR SELECT TO authenticated
USING (user_id = public.current_finance_scope_owner_user_id());

CREATE POLICY transaction_rules_insert
ON public.transaction_rules
FOR INSERT TO authenticated
WITH CHECK (user_id = public.current_finance_write_owner_user_id());

CREATE POLICY transaction_rules_update
ON public.transaction_rules
FOR UPDATE TO authenticated
USING (user_id = public.current_finance_write_owner_user_id())
WITH CHECK (user_id = public.current_finance_write_owner_user_id());

CREATE POLICY transaction_rules_delete
ON public.transaction_rules
FOR DELETE TO authenticated
USING (user_id = public.current_finance_write_owner_user_id());

REVOKE ALL ON TABLE public.transaction_rules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.transaction_rules TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.transaction_rules;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON TABLE public.transaction_rules IS
  'Household-scoped transaction suggestion rules. Rules are advisory until explicitly applied/confirmed by the user.';

-- FINANCE-REVIEW-INBOX-2
-- Durable, household-scoped review acknowledgement receipts.
-- Acknowledgements are keyed by transaction fingerprint so any edit to the
-- transaction naturally invalidates an old acknowledgement without deleting
-- provenance.

CREATE TABLE IF NOT EXISTS public.transaction_review_acknowledgements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id text NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  reason text NOT NULL,
  fingerprint text NOT NULL,
  actor_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transaction_review_ack_reason_check CHECK (
    reason IN (
      'uncategorized',
      'possible-duplicate',
      'unusual-expense',
      'category-type-mismatch'
    )
  ),
  CONSTRAINT transaction_review_ack_fingerprint_nonempty CHECK (
    char_length(trim(fingerprint)) > 0
  ),
  CONSTRAINT transaction_review_ack_unique
    UNIQUE (user_id, transaction_id, reason, fingerprint)
);

CREATE INDEX IF NOT EXISTS transaction_review_ack_user_created_idx
  ON public.transaction_review_acknowledgements (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS transaction_review_ack_transaction_idx
  ON public.transaction_review_acknowledgements (transaction_id, created_at DESC);

ALTER TABLE public.transaction_review_acknowledgements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transaction_review_ack_select
  ON public.transaction_review_acknowledgements;
DROP POLICY IF EXISTS transaction_review_ack_insert
  ON public.transaction_review_acknowledgements;
DROP POLICY IF EXISTS transaction_review_ack_delete
  ON public.transaction_review_acknowledgements;

CREATE POLICY transaction_review_ack_select
ON public.transaction_review_acknowledgements
FOR SELECT TO authenticated
USING (user_id = public.current_finance_scope_owner_user_id());

CREATE POLICY transaction_review_ack_insert
ON public.transaction_review_acknowledgements
FOR INSERT TO authenticated
WITH CHECK (
  user_id = public.current_finance_write_owner_user_id()
  AND actor_user_id = auth.uid()
);

CREATE POLICY transaction_review_ack_delete
ON public.transaction_review_acknowledgements
FOR DELETE TO authenticated
USING (user_id = public.current_finance_write_owner_user_id());

REVOKE ALL ON TABLE public.transaction_review_acknowledgements
  FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE
  ON TABLE public.transaction_review_acknowledgements
  TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime
    ADD TABLE public.transaction_review_acknowledgements;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON TABLE public.transaction_review_acknowledgements IS
  'Durable Finance Review Inbox acknowledgement receipts. Fingerprints make stale acknowledgements self-invalidating after transaction edits.';

-- MYFINANCE-P0.3 BEGIN RECURRING ATOMIC IDEMPOTENCY
-- Reviewed additive package; never run against Production without explicit approval.
BEGIN;

-- A receipt is an immutable execution tombstone, not another finance ledger.
-- Deliberately no FK to transactions/categories: deletion of a realized row
-- must not turn an old timed-out request into a new wallet mutation.
CREATE TABLE IF NOT EXISTS public.recurring_occurrence_receipts (
  idempotency_key text PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id text NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('income','expense')),
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end > period_start),
  transaction_id text NOT NULL UNIQUE,
  request_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recurring_occurrence_period_unique UNIQUE
    (owner_user_id, category_id, transaction_type, period_start, period_end)
);
CREATE INDEX IF NOT EXISTS recurring_occurrence_receipts_scope_idx
  ON public.recurring_occurrence_receipts
  (owner_user_id, category_id, transaction_type, period_start, period_end);
ALTER TABLE public.recurring_occurrence_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.recurring_occurrence_receipts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_recurring_occurrence_atomic(
  p_expected_owner_user_id uuid,
  p_source text,
  p_source_id text,
  p_category_id text,
  p_expected_type text,
  p_expected_recurrence text,
  p_expected_anchor date,
  p_due_date date,
  p_amount numeric,
  p_wallet_id text,
  p_actual_date date,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET DateStyle = 'ISO, YMD'
AS $$
DECLARE
  v_owner uuid;
  v_category public.categories%ROWTYPE;
  v_source public.transactions%ROWTYPE;
  v_receipt public.recurring_occurrence_receipts%ROWTYPE;
  v_created public.transactions%ROWTYPE;
  v_start date;
  v_end date;
  v_month_start date;
  v_month_end date;
  v_expected_due date;
  v_key text;
  v_fingerprint text;
  v_tx_id text;
  v_category_valid boolean;
  v_category_mirror boolean;
  v_legacy_count integer;
  v_existing_count bigint;
  v_existing_id text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'MFR01';
  END IF;
  v_owner := public.current_finance_write_owner_user_id();
  IF v_owner IS NULL OR v_owner IS DISTINCT FROM p_expected_owner_user_id
     OR v_owner IS DISTINCT FROM public.current_finance_scope_owner_user_id() THEN
    RAISE EXCEPTION 'Finance write scope changed or denied' USING ERRCODE = 'MFR01';
  END IF;

  IF p_source IS NULL OR p_source NOT IN ('category','transaction')
     OR p_source_id IS NULL OR btrim(p_source_id) = '' OR length(p_source_id) > 512
     OR p_category_id IS NULL OR btrim(p_category_id) = '' OR length(p_category_id) > 512
     OR p_expected_type IS NULL OR p_expected_type NOT IN ('income','expense')
     OR p_expected_recurrence IS NULL OR p_expected_recurrence NOT IN ('daily','weekly','monthly','yearly')
     OR p_expected_anchor IS NULL OR p_due_date IS NULL OR p_actual_date IS NULL
     OR NOT isfinite(p_expected_anchor) OR NOT isfinite(p_due_date) OR NOT isfinite(p_actual_date)
     OR p_expected_anchor < DATE '1900-01-01' OR p_due_date > DATE '9998-12-31'
     OR p_due_date < p_expected_anchor
     OR p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity')
     OR p_amount <= 0 OR p_amount > 9999999999999.99 OR round(p_amount, 2) <> p_amount
     OR p_wallet_id IS NULL OR btrim(p_wallet_id) = '' OR length(p_wallet_id) > 512
     OR p_note IS NULL OR length(p_note) > 4000 THEN
    RAISE EXCEPTION 'Invalid recurring occurrence request' USING ERRCODE = 'MFR02';
  END IF;

  -- Match the canonical UI calendar semantics, including clamped month-end
  -- and leap-year anchors. Identity is the reconciliation window, not the
  -- editable actual date, amount, note, wallet or random client request ID.
  v_month_start := date_trunc('month', p_due_date::timestamp)::date;
  v_month_end := (v_month_start + interval '1 month')::date;
  IF p_expected_recurrence = 'daily' THEN
    v_start := p_due_date; v_end := p_due_date + 1;
  ELSIF p_expected_recurrence = 'weekly' THEN
    IF (p_due_date - p_expected_anchor) % 7 <> 0 THEN
      RAISE EXCEPTION 'Invalid weekly occurrence' USING ERRCODE = 'MFR02';
    END IF;
    v_start := p_due_date; v_end := p_due_date + 7;
  ELSE
    v_expected_due := least(v_month_start + (extract(day FROM p_expected_anchor)::integer - 1), v_month_end - 1);
    IF p_due_date <> v_expected_due OR
       (p_expected_recurrence = 'yearly' AND extract(month FROM p_due_date) <> extract(month FROM p_expected_anchor)) THEN
      RAISE EXCEPTION 'Invalid calendar occurrence' USING ERRCODE = 'MFR02';
    END IF;
    v_start := v_month_start; v_end := v_month_end;
  END IF;
  IF p_actual_date < v_start OR p_actual_date >= v_end THEN
    RAISE EXCEPTION 'Actual date is outside occurrence' USING ERRCODE = 'MFR02';
  END IF;

  v_key := encode(digest(convert_to(jsonb_build_array(
    'myfinance-recurring-v1', v_owner, p_category_id, p_expected_type, v_start, v_end
  )::text, 'UTF8'), 'sha256'), 'hex');
  v_tx_id := 'recurring-v1:' || v_key;
  v_fingerprint := encode(digest(convert_to(jsonb_build_array(
    p_source, p_source_id, p_expected_recurrence, p_expected_anchor, p_due_date,
    p_amount::text, p_wallet_id, p_actual_date, p_note
  )::text, 'UTF8'), 'sha256'), 'hex');

  -- All recurring writers in this RPC serialize at category/type scope,
  -- including aliases and changed frequency/anchor windows. Hash collisions
  -- only serialize unrelated categories; they cannot merge their receipts.
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(
    'myfinance-recurring-v1', v_owner, p_category_id, p_expected_type
  )::text, 0));

  -- Recheck permission after the potentially blocking lock.
  IF public.current_finance_write_owner_user_id() IS DISTINCT FROM v_owner
     OR public.current_finance_scope_owner_user_id() IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'Finance scope changed' USING ERRCODE = 'MFR01';
  END IF;

  SELECT * INTO v_receipt FROM public.recurring_occurrence_receipts
    WHERE owner_user_id = v_owner AND category_id = p_category_id
      AND transaction_type = p_expected_type
      AND period_start < v_end AND period_end > v_start
    ORDER BY period_start, idempotency_key LIMIT 1;
  IF FOUND THEN
    IF v_receipt.idempotency_key <> v_key OR v_receipt.request_fingerprint <> v_fingerprint THEN
      RETURN jsonb_build_object('status','conflict','transactionId',v_receipt.transaction_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.transactions
      WHERE id = v_receipt.transaction_id AND user_id = v_owner) THEN
      RETURN jsonb_build_object('status','removed','transactionId',v_receipt.transaction_id);
    END IF;
    RETURN jsonb_build_object('status','replayed','transactionId',v_receipt.transaction_id);
  END IF;

  -- Authoritative source validation: caller cannot choose arbitrary category,
  -- recurrence, anchor, type or an out-of-scope source. Category edits are
  -- serialized by its row lock. This is additive and does not rewrite anchors.
  SELECT * INTO v_category FROM public.categories
    WHERE id = p_category_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND OR v_category.type::text <> p_expected_type THEN
    RAISE EXCEPTION 'Recurring category not found or changed' USING ERRCODE = 'MFR03';
  END IF;

  v_category_valid := COALESCE(v_category.default_amount > 0, false)
    AND COALESCE(v_category.recurrence IN ('daily','weekly','monthly','yearly'), false)
    AND v_category.next_run_date IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.wallets
      WHERE id = v_category.default_wallet_id AND user_id = v_owner);

  IF p_source = 'category' THEN
    IF p_source_id <> p_category_id OR NOT v_category.is_recurring OR NOT v_category_valid
       OR v_category.recurrence IS DISTINCT FROM p_expected_recurrence
       OR v_category.next_run_date IS DISTINCT FROM p_expected_anchor THEN
      RAISE EXCEPTION 'Recurring schedule changed or is disabled' USING ERRCODE = 'MFR03';
    END IF;
  ELSE
    SELECT * INTO v_source FROM public.transactions
      WHERE id = p_source_id AND user_id = v_owner FOR UPDATE;
    IF NOT FOUND OR NOT v_source."isRecurring"
       OR v_source.type::text <> p_expected_type OR v_source."categoryId" <> p_category_id
       OR v_source.recurrence::text IS DISTINCT FROM p_expected_recurrence
       OR v_source."nextRunDate" IS DISTINCT FROM p_expected_anchor
       OR NOT EXISTS (SELECT 1 FROM public.wallets WHERE id = v_source."walletId" AND user_id = v_owner) THEN
      RAISE EXCEPTION 'Legacy recurring schedule changed or is disabled' USING ERRCODE = 'MFR03';
    END IF;
    v_category_mirror := v_category_valid
      AND round(v_category.default_amount) = round(v_source.amount)
      AND v_category.default_wallet_id = v_source."walletId"
      AND v_category.recurrence = v_source.recurrence::text
      AND v_category.next_run_date = v_source."nextRunDate";
    -- A valid category is authoritative even when paused if it mirrors the legacy source.
    IF v_category_mirror OR (v_category_valid AND v_category.is_recurring) THEN
      RAISE EXCEPTION 'Legacy schedule is shadowed or ambiguous' USING ERRCODE = 'MFR04';
    END IF;
  END IF;

  SELECT count(*) INTO v_legacy_count FROM public.transactions t
    WHERE t.user_id = v_owner AND t."categoryId" = p_category_id
      AND t.type::text = p_expected_type AND t."isRecurring"
      AND t.amount > 0 AND t.recurrence IS NOT NULL AND t."nextRunDate" IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = t."walletId" AND w.user_id = v_owner)
      AND NOT (v_category_valid
        AND round(v_category.default_amount) = round(t.amount)
        AND v_category.default_wallet_id = t."walletId"
        AND v_category.recurrence = t.recurrence::text
        AND v_category.next_run_date = t."nextRunDate");
  IF (p_source = 'category' AND v_legacy_count > 0)
     OR (p_source = 'transaction' AND v_legacy_count <> 1) THEN
    RAISE EXCEPTION 'Ambiguous recurring schedules' USING ERRCODE = 'MFR04';
  END IF;

  -- Historical/manual transactions have no reliable schedule ID. Preserve
  -- existing category/type/window reconciliation; never infer a receipt or
  -- write another transaction when any historical match already exists.
  SELECT count(*), min(id) INTO v_existing_count, v_existing_id
    FROM public.transactions WHERE user_id = v_owner AND type::text = p_expected_type
      AND "categoryId" = p_category_id AND amount > 0 AND date >= v_start AND date < v_end;
  IF v_existing_count > 0 THEN
    RETURN jsonb_build_object('status','already_recorded','transactionId',
      CASE WHEN v_existing_count = 1 THEN v_existing_id ELSE NULL END);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.wallets WHERE id = p_wallet_id AND user_id = v_owner) THEN
    RAISE EXCEPTION 'Wallet not found in finance scope' USING ERRCODE = 'MFR03';
  END IF;

  -- Reserve the identity and apply the existing authoritative Finance Engine
  -- in ONE transaction. The nested RPC computes/validates the wallet effect
  -- and emits existing audit triggers. Any exception rolls back the receipt.
  INSERT INTO public.recurring_occurrence_receipts
    (idempotency_key, owner_user_id, category_id, transaction_type, period_start,
     period_end, transaction_id, request_fingerprint)
    VALUES (v_key, v_owner, p_category_id, p_expected_type, v_start, v_end, v_tx_id, v_fingerprint);

  SELECT * INTO v_created FROM public.create_finance_transaction(
    p_id => v_tx_id, p_type => p_expected_type, p_amount => p_amount,
    p_category_id => p_category_id, p_wallet_id => p_wallet_id, p_note => p_note,
    p_date => p_actual_date, p_effect_wallet_id_1 => p_wallet_id,
    p_effect_delta_1 => CASE WHEN p_expected_type = 'income' THEN p_amount ELSE -p_amount END,
    p_is_recurring => false
  );
  IF v_created.id IS DISTINCT FROM v_tx_id OR v_created.user_id IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'Finance Engine scope mismatch' USING ERRCODE = 'MFR01';
  END IF;

  RETURN jsonb_build_object('status','created','transactionId',v_tx_id);
END;
$$;
REVOKE ALL ON FUNCTION public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text)
  TO authenticated;
COMMIT;
-- MYFINANCE-P0.3 END RECURRING ATOMIC IDEMPOTENCY
