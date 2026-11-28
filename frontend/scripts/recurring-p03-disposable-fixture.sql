\set ON_ERROR_STOP on
CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE TYPE public.transaction_type AS ENUM ('income','expense','transfer');
CREATE TABLE public.wallets (
  id text PRIMARY KEY, user_id uuid NOT NULL, balance numeric(15,2) NOT NULL CHECK(balance >= 0),
  UNIQUE(user_id,id)
);
CREATE TABLE public.categories (
  id text PRIMARY KEY, user_id uuid NOT NULL, type text NOT NULL, is_recurring boolean NOT NULL,
  default_amount numeric(15,2), default_wallet_id text, recurrence text, next_run_date date,
  UNIQUE(user_id,id)
);
CREATE TABLE public.transactions (
  id text PRIMARY KEY, user_id uuid NOT NULL, type public.transaction_type NOT NULL,
  amount numeric(15,2) NOT NULL, "categoryId" text NOT NULL, "walletId" text NOT NULL,
  note text NOT NULL, date date NOT NULL, "isRecurring" boolean NOT NULL DEFAULT false,
  recurrence text, "nextRunDate" date
);
CREATE TABLE public.finance_audit_log(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, entity_id text NOT NULL);
CREATE OR REPLACE FUNCTION public.test_finance_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN INSERT INTO public.finance_audit_log(entity_id) VALUES(NEW.id); RETURN NEW; END $$;
CREATE TRIGGER test_finance_audit AFTER INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.test_finance_audit();

CREATE OR REPLACE FUNCTION public.current_finance_write_owner_user_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT auth.uid()
$$;
CREATE OR REPLACE FUNCTION public.current_finance_scope_owner_user_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT auth.uid()
$$;

-- Same named-argument contract and atomic ledger/balance boundary used by
-- Finance Engine v2; the disposable fixture intentionally avoids live auth,
-- production schema and production wallet data.
CREATE OR REPLACE FUNCTION public.create_finance_transaction(
  p_id text, p_type text, p_amount numeric, p_category_id text, p_wallet_id text,
  p_note text, p_date date, p_effect_wallet_id_1 text, p_effect_delta_1 numeric,
  p_transfer_to_wallet_id text DEFAULT NULL, p_is_recurring boolean DEFAULT false,
  p_recurrence text DEFAULT NULL, p_next_run_date date DEFAULT NULL,
  p_transfer_fee numeric DEFAULT NULL, p_exchange_rate numeric DEFAULT NULL,
  p_transfer_reference text DEFAULT NULL, p_transfer_reference_type text DEFAULT NULL,
  p_source_type text DEFAULT NULL, p_destination_type text DEFAULT NULL,
  p_effect_wallet_id_2 text DEFAULT NULL, p_effect_delta_2 numeric DEFAULT NULL
) RETURNS public.transactions LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE v_owner uuid := public.current_finance_write_owner_user_id(); v_row public.transactions;
BEGIN
 IF v_owner IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
 PERFORM 1 FROM public.wallets WHERE id=p_effect_wallet_id_1 AND user_id=v_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'wallet not found'; END IF;
 IF (SELECT balance FROM public.wallets WHERE id=p_effect_wallet_id_1 AND user_id=v_owner)+p_effect_delta_1 < 0 THEN
   RAISE EXCEPTION 'Insufficient wallet balance' USING ERRCODE='MFE05';
 END IF;
 INSERT INTO public.transactions(id,user_id,type,amount,"categoryId","walletId",note,date,"isRecurring",recurrence,"nextRunDate")
 VALUES(p_id,v_owner,p_type::public.transaction_type,p_amount,p_category_id,p_wallet_id,p_note,p_date,false,NULL,NULL)
 RETURNING * INTO v_row;
 UPDATE public.wallets SET balance=balance+p_effect_delta_1 WHERE id=p_effect_wallet_id_1 AND user_id=v_owner;
 RETURN v_row;
END $$;

INSERT INTO auth.users(id) VALUES
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222');
INSERT INTO public.wallets(id,user_id,balance) VALUES
 ('wallet-1','11111111-1111-4111-8111-111111111111',1000),
 ('wallet-2','22222222-2222-4222-8222-222222222222',1000);
INSERT INTO public.categories(id,user_id,type,is_recurring,default_amount,default_wallet_id,recurrence,next_run_date)
VALUES ('category-1','11111111-1111-4111-8111-111111111111','expense',true,100,'wallet-1','monthly','2026-01-31');
