CREATE TABLE "funding_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"product" text DEFAULT 'wallet' NOT NULL,
	"amount" bigint NOT NULL,
	"reference" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"account_number" text,
	"account_name" text,
	"bank_name" text,
	"provider_ref" text,
	"status" text DEFAULT 'creating' NOT NULL,
	"transaction_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "funding_requests_reference_unique" UNIQUE("reference"),
	CONSTRAINT "funding_requests_account_number_unique" UNIQUE("account_number"),
	CONSTRAINT "funding_requests_product_chk" CHECK ("funding_requests"."product" = 'wallet'),
	CONSTRAINT "funding_requests_amount_chk" CHECK ("funding_requests"."amount" > 0),
	CONSTRAINT "funding_requests_reference_chk" CHECK ("funding_requests"."reference" ~ '^SPY_[A-Z0-9]{16}$'),
	CONSTRAINT "funding_requests_idempotency_key_chk" CHECK ("funding_requests"."idempotency_key" ~ '^[A-Za-z0-9_-]{16,128}$'),
	CONSTRAINT "funding_requests_request_hash_chk" CHECK ("funding_requests"."request_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "funding_requests_account_number_chk" CHECK ("funding_requests"."account_number" is null or "funding_requests"."account_number" ~ '^[0-9]{8,20}$'),
	CONSTRAINT "funding_requests_status_chk" CHECK ("funding_requests"."status" in ('creating', 'pending', 'credited', 'failed', 'unknown'))
);
--> statement-breakpoint
ALTER TABLE "funding_requests" ADD CONSTRAINT "funding_requests_user_id_pay_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pay_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "funding_requests" ADD CONSTRAINT "funding_requests_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "funding_requests_client_user_key_uq" ON "funding_requests" USING btree ("client_id","user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "funding_requests_user_status_idx" ON "funding_requests" USING btree ("user_id","status","created_at");