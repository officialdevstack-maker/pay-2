CREATE TABLE "wallet_checkout_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"provider" text NOT NULL,
	"method" text NOT NULL,
	"amount" bigint NOT NULL,
	"reference" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"checkout_url" text,
	"status" text DEFAULT 'creating' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "wallet_checkout_attempts_reference_unique" UNIQUE("reference"),
	CONSTRAINT "wallet_checkout_attempts_amount_chk" CHECK ("wallet_checkout_attempts"."amount" > 0),
	CONSTRAINT "wallet_checkout_attempts_reference_chk" CHECK ("wallet_checkout_attempts"."reference" ~ '^SPY_[A-Z0-9]{16}$'),
	CONSTRAINT "wallet_checkout_attempts_idempotency_chk" CHECK ("wallet_checkout_attempts"."idempotency_key" ~ '^[A-Za-z0-9_-]{16,128}$'),
	CONSTRAINT "wallet_checkout_attempts_hash_chk" CHECK ("wallet_checkout_attempts"."request_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "wallet_checkout_attempts_method_chk" CHECK ("wallet_checkout_attempts"."method" in ('card', 'ussd')),
	CONSTRAINT "wallet_checkout_attempts_status_chk" CHECK ("wallet_checkout_attempts"."status" in ('creating', 'pending', 'credited', 'failed', 'unknown')),
	CONSTRAINT "wallet_checkout_attempts_url_chk" CHECK ("wallet_checkout_attempts"."checkout_url" is null or "wallet_checkout_attempts"."checkout_url" ~ '^https://[^[:space:]]+$')
);
--> statement-breakpoint
CREATE TABLE "wallet_funding_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"provider" text NOT NULL,
	"account_number" text,
	"account_name" text,
	"bank_name" text,
	"provider_ref" text,
	"status" text DEFAULT 'creating' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_funding_accounts_account_number_unique" UNIQUE("account_number"),
	CONSTRAINT "wallet_funding_accounts_provider_chk" CHECK ("wallet_funding_accounts"."provider" in ('flutterwave', 'paymentpoint')),
	CONSTRAINT "wallet_funding_accounts_status_chk" CHECK ("wallet_funding_accounts"."status" in ('creating', 'active', 'failed', 'unknown')),
	CONSTRAINT "wallet_funding_accounts_number_chk" CHECK ("wallet_funding_accounts"."account_number" is null or "wallet_funding_accounts"."account_number" ~ '^[0-9]{8,20}$')
);
--> statement-breakpoint
ALTER TABLE "wallet_checkout_attempts" ADD CONSTRAINT "wallet_checkout_attempts_user_id_pay_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pay_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_funding_accounts" ADD CONSTRAINT "wallet_funding_accounts_user_id_pay_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pay_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_checkout_attempts_client_user_key_uq" ON "wallet_checkout_attempts" USING btree ("client_id","user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "wallet_checkout_attempts_user_idx" ON "wallet_checkout_attempts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_funding_accounts_client_user_provider_uq" ON "wallet_funding_accounts" USING btree ("client_id","user_id","provider");--> statement-breakpoint
CREATE INDEX "wallet_funding_accounts_user_idx" ON "wallet_funding_accounts" USING btree ("user_id","created_at");