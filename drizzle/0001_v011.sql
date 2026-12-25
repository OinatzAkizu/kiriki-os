CREATE TABLE "capital_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "risk_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"max_risk_percent" numeric(5, 2) NOT NULL,
	"notes" text
);
--> statement-breakpoint
ALTER TABLE "ai_providers" ADD COLUMN "capabilities" jsonb;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "payment_due_on" date;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "recurring" ADD COLUMN "start_date" date DEFAULT current_date NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "run_steps" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "run_steps" ADD COLUMN "result" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "lease_id" uuid;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "recoveries" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "capital_at_open" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "risk_limit_at_open" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "status" text DEFAULT 'posted' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "recurring_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "extraordinary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "demo_of" uuid;--> statement-breakpoint
ALTER TABLE "capital_movements" ADD CONSTRAINT "capital_movements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD CONSTRAINT "risk_rules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "capital_movements_user" ON "capital_movements" USING btree ("user_id","at");--> statement-breakpoint
CREATE INDEX "risk_rules_user" ON "risk_rules" USING btree ("user_id","since");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_id_recurring_id_fk" FOREIGN KEY ("recurring_id") REFERENCES "public"."recurring"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_demo_of_users_id_fk" FOREIGN KEY ("demo_of") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approvals_step" ON "approvals" USING btree ("step_id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_request" ON "messages" USING btree ("user_id","request_id");--> statement-breakpoint
-- Restos de carreras de la V0.1 que impedirían crear los índices únicos.
UPDATE "reports" r SET "run_id" = NULL WHERE "run_id" IS NOT NULL AND EXISTS (SELECT 1 FROM "reports" o WHERE o."run_id" = r."run_id" AND (o."created_at", o."id") < (r."created_at", r."id"));--> statement-breakpoint
UPDATE "runs" r SET "status" = 'failed', "error" = 'Se detuvo al actualizar a la V0.1.1: había otra respuesta en curso en la misma conversación.', "finished_at" = now()
WHERE "status" IN ('queued','running','waiting') AND "parent_run_id" IS NULL AND EXISTS (
	SELECT 1 FROM "runs" o WHERE o."status" IN ('queued','running','waiting') AND o."parent_run_id" IS NULL AND (o."created_at", o."id") < (r."created_at", r."id")
	AND (o."conversation_id" = r."conversation_id" OR o."automation_id" = r."automation_id"));--> statement-breakpoint
CREATE UNIQUE INDEX "reports_run" ON "reports" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "run_steps_key" ON "run_steps" USING btree ("run_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "runs_dedupe" ON "runs" USING btree ("user_id","dedupe_key");--> statement-breakpoint
CREATE UNIQUE INDEX "runs_one_per_conversation" ON "runs" USING btree ("conversation_id") WHERE "runs"."status" in ('queued','running','waiting') and "runs"."parent_run_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "runs_one_per_automation" ON "runs" USING btree ("automation_id") WHERE "runs"."status" in ('queued','running','waiting') and "runs"."parent_run_id" is null;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_demo_of_unique" UNIQUE("demo_of");--> statement-breakpoint
-- Un movimiento con fecha futura es una previsión hasta que se confirma.
UPDATE "transactions" SET "status" = 'planned' WHERE "source_module" = 'manual' AND "date" > current_date;--> statement-breakpoint
-- Un fijo solo se espera desde que existe, no en los meses anteriores.
UPDATE "recurring" SET "start_date" = "created_at"::date;--> statement-breakpoint
-- Enlace de lo ya pagado o cobrado: solo cuando el concepto es exactamente el del fijo.
UPDATE "transactions" x SET "recurring_id" = (
	SELECT r."id" FROM "recurring" r WHERE r."user_id" = x."user_id" AND r."kind" = x."kind" AND r."is_demo" = x."is_demo"
	AND lower(unaccent(trim(r."name"))) = lower(unaccent(trim(x."description"))) ORDER BY r."created_at", r."id" LIMIT 1)
WHERE x."source_module" = 'manual' AND x."kind" IN ('income','expense') AND x."description" IS NOT NULL;--> statement-breakpoint
-- El capital y el límite guardados en la V0.1 no tenían fecha: valen desde hoy y no se aplican a operaciones anteriores.
INSERT INTO "capital_movements" ("user_id", "at", "kind", "amount", "notes")
SELECT "id", now(), 'opening', ("preferences"->>'tradingCapital')::numeric, 'Capital indicado en la V0.1. Corrige la fecha y el importe si hace falta.' FROM "users" WHERE jsonb_typeof("preferences"->'tradingCapital') = 'number';--> statement-breakpoint
INSERT INTO "risk_rules" ("user_id", "since", "max_risk_percent", "notes")
SELECT "id", now(), round(("preferences"->>'maxRiskPercent')::numeric, 2), 'Límite indicado en la V0.1.' FROM "users" WHERE jsonb_typeof("preferences"->'maxRiskPercent') = 'number' AND round(("preferences"->>'maxRiskPercent')::numeric, 2) > 0;--> statement-breakpoint
UPDATE "users" SET "preferences" = "preferences" - 'tradingCapital' - 'maxRiskPercent';--> statement-breakpoint
-- La demostración de la V0.1 convivía con los datos reales. Pasa a un entorno propio sin convertir nada ficticio en real.
DO $$
DECLARE
	u record; r record; env uuid; shell uuid; fake uuid; tbl text;
	tables text[] := ARRAY['accounts','transactions','recurring','holdings','trades','trading_benchmarks','matches','projects','milestones','tasks','opportunities','events','goals','habits','documents','memories','automations'];
	any_demo boolean;
BEGIN
	FOR u IN SELECT * FROM users LOOP
		any_demo := false;
		FOREACH tbl IN ARRAY tables LOOP
			EXECUTE format('SELECT $1 OR EXISTS (SELECT 1 FROM %I WHERE user_id = $2 AND is_demo)', tbl) INTO any_demo USING any_demo, u.id;
		END LOOP;
		CONTINUE WHEN NOT any_demo;
		INSERT INTO users (email, name, password_hash, timezone, currency, demo_of, preferences) VALUES ('demo:' || u.id, u.name, '!', u.timezone, u.currency, u.id, '{"demoReady": true}') RETURNING id INTO env;

		-- Registros reales apuntados en una cuenta ficticia: van a una cuenta nueva con saldo inicial cero.
		FOR r IN SELECT a.* FROM accounts a WHERE a.user_id = u.id AND a.is_demo AND (
			EXISTS (SELECT 1 FROM transactions x WHERE x.user_id = u.id AND NOT x.is_demo AND a.id IN (x.account_id, x.to_account_id))
			OR EXISTS (SELECT 1 FROM matches x WHERE x.user_id = u.id AND NOT x.is_demo AND x.account_id = a.id)
			OR EXISTS (SELECT 1 FROM trades x WHERE x.user_id = u.id AND NOT x.is_demo AND x.account_id = a.id)
			OR EXISTS (SELECT 1 FROM opportunities x WHERE x.user_id = u.id AND NOT x.is_demo AND x.account_id = a.id)
			OR EXISTS (SELECT 1 FROM goals x WHERE x.user_id = u.id AND NOT x.is_demo AND x.account_id = a.id)) LOOP
			INSERT INTO accounts (user_id, name, kind, opening_balance, opening_date)
			VALUES (u.id, 'Cuenta por revisar', r.kind, 0, coalesce((SELECT min(x.date) FROM transactions x WHERE x.user_id = u.id AND NOT x.is_demo AND r.id IN (x.account_id, x.to_account_id)), current_date)) RETURNING id INTO shell;
			UPDATE transactions SET account_id = shell WHERE user_id = u.id AND NOT is_demo AND account_id = r.id;
			UPDATE transactions SET to_account_id = shell WHERE user_id = u.id AND NOT is_demo AND to_account_id = r.id;
			UPDATE matches SET account_id = shell WHERE user_id = u.id AND NOT is_demo AND account_id = r.id;
			UPDATE trades SET account_id = shell WHERE user_id = u.id AND NOT is_demo AND account_id = r.id;
			UPDATE opportunities SET account_id = shell WHERE user_id = u.id AND NOT is_demo AND account_id = r.id;
			UPDATE goals SET account_id = shell WHERE user_id = u.id AND NOT is_demo AND account_id = r.id;
			INSERT INTO activity (user_id, actor, action, entity, entity_id, summary) VALUES (u.id, 'system', 'create', 'accounts', shell, 'Cuenta por revisar: reúne registros tuyos que estaban en la cuenta de demostración «' || left(r.name, 80) || '». Pon su nombre y su saldo reales.');
		END LOOP;

		-- Versiones reales de un proyecto ficticio: van a un proyecto vacío. Tareas y oportunidades solo pierden el enlace.
		FOR r IN SELECT p.* FROM projects p WHERE p.user_id = u.id AND p.is_demo AND EXISTS (SELECT 1 FROM milestones m WHERE m.project_id = p.id AND NOT m.is_demo) LOOP
			INSERT INTO projects (user_id, name, kind) VALUES (u.id, 'Proyecto por revisar', r.kind) RETURNING id INTO shell;
			UPDATE tasks SET project_id = shell WHERE user_id = u.id AND NOT is_demo AND project_id = r.id;
			UPDATE milestones SET project_id = shell WHERE user_id = u.id AND NOT is_demo AND project_id = r.id;
		END LOOP;
		UPDATE tasks SET milestone_id = NULL WHERE user_id = u.id AND NOT is_demo AND milestone_id IN (SELECT id FROM milestones WHERE user_id = u.id AND is_demo);
		UPDATE tasks SET project_id = NULL WHERE user_id = u.id AND NOT is_demo AND project_id IN (SELECT id FROM projects WHERE user_id = u.id AND is_demo);
		UPDATE opportunities SET project_id = NULL WHERE user_id = u.id AND NOT is_demo AND project_id IN (SELECT id FROM projects WHERE user_id = u.id AND is_demo);

		-- Y al revés: nada de la demostración apunta a un registro real.
		IF EXISTS (SELECT 1 FROM transactions x JOIN accounts a ON a.id IN (x.account_id, x.to_account_id) WHERE x.user_id = u.id AND x.is_demo AND NOT a.is_demo) THEN
			INSERT INTO accounts (user_id, name, kind, opening_balance, opening_date) VALUES (env, 'Cuenta de demostración', 'bank', 0, current_date) RETURNING id INTO fake;
			UPDATE transactions SET account_id = fake WHERE user_id = u.id AND is_demo AND account_id IN (SELECT id FROM accounts WHERE user_id = u.id AND NOT is_demo);
			UPDATE transactions SET to_account_id = fake WHERE user_id = u.id AND is_demo AND to_account_id IN (SELECT id FROM accounts WHERE user_id = u.id AND NOT is_demo);
		END IF;
		IF EXISTS (SELECT 1 FROM milestones m JOIN projects p ON p.id = m.project_id WHERE m.user_id = u.id AND m.is_demo AND NOT p.is_demo) THEN
			INSERT INTO projects (user_id, name, kind) VALUES (env, 'Proyecto de demostración', 'personal') RETURNING id INTO fake;
			UPDATE milestones SET project_id = fake WHERE user_id = u.id AND is_demo AND project_id IN (SELECT id FROM projects WHERE user_id = u.id AND NOT is_demo);
		END IF;
		FOREACH tbl IN ARRAY ARRAY['matches','trades','opportunities','goals'] LOOP
			EXECUTE format('UPDATE %I SET account_id = NULL WHERE user_id = $1 AND is_demo AND account_id IN (SELECT id FROM accounts WHERE user_id = $1 AND NOT is_demo)', tbl) USING u.id;
		END LOOP;
		FOREACH tbl IN ARRAY ARRAY['tasks','opportunities'] LOOP
			EXECUTE format('UPDATE %I SET project_id = NULL WHERE user_id = $1 AND is_demo AND project_id IN (SELECT id FROM projects WHERE user_id = $1 AND NOT is_demo)', tbl) USING u.id;
		END LOOP;
		UPDATE tasks SET milestone_id = NULL WHERE user_id = u.id AND is_demo AND milestone_id IN (SELECT id FROM milestones WHERE user_id = u.id AND NOT is_demo);

		UPDATE holding_valuations SET user_id = env WHERE holding_id IN (SELECT id FROM holdings WHERE user_id = u.id AND is_demo);
		UPDATE habit_logs SET user_id = env WHERE habit_id IN (SELECT id FROM habits WHERE user_id = u.id AND is_demo);
		-- Los informes que generó una automatización de la demostración se van con ella.
		UPDATE reports SET user_id = env WHERE user_id = u.id AND automation_id IN (SELECT id FROM automations WHERE user_id = u.id AND is_demo);
		FOREACH tbl IN ARRAY tables LOOP
			EXECUTE format('UPDATE %I SET user_id = $1 WHERE user_id = $2 AND is_demo', tbl) USING env, u.id;
		END LOOP;
	END LOOP;
END $$;
