CREATE TABLE "wallet_activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"external_reference" text NOT NULL,
	"asset" text NOT NULL,
	"decimals" integer NOT NULL,
	"direction" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"source" text NOT NULL,
	"related_reference" text,
	"description" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_activity_asset_chk" CHECK ("wallet_activity_events"."asset" ~ '^[A-Z0-9]{2,12}$'),
	CONSTRAINT "wallet_activity_decimals_chk" CHECK ("wallet_activity_events"."decimals" between 0 and 18),
	CONSTRAINT "wallet_activity_direction_chk" CHECK ("wallet_activity_events"."direction" in ('credit', 'debit')),
	CONSTRAINT "wallet_activity_amount_chk" CHECK ("wallet_activity_events"."amount_minor" > 0),
	CONSTRAINT "wallet_activity_payload_hash_chk" CHECK ("wallet_activity_events"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "wallet_activity_events" ADD CONSTRAINT "wallet_activity_events_user_id_pay_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pay_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_activity_client_reference_uq" ON "wallet_activity_events" USING btree ("client_id","external_reference");--> statement-breakpoint
CREATE INDEX "wallet_activity_user_occurred_idx" ON "wallet_activity_events" USING btree ("user_id","occurred_at");