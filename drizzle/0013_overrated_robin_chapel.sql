CREATE TABLE "payment_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_id" uuid NOT NULL,
	"payer_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"note" text,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"transfer_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "payment_requests_amount_chk" CHECK ("payment_requests"."amount" > 0),
	CONSTRAINT "payment_requests_status_chk" CHECK ("payment_requests"."status" in ('requested', 'paid', 'declined', 'cancelled')),
	CONSTRAINT "payment_requests_not_self_chk" CHECK ("payment_requests"."requester_id" <> "payment_requests"."payer_id"),
	CONSTRAINT "payment_requests_paid_chk" CHECK (("payment_requests"."status" <> 'paid') or ("payment_requests"."transfer_reference" is not null and "payment_requests"."resolved_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_requester_id_pay_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."pay_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_payer_id_pay_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."pay_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_requests_requester_key_uq" ON "payment_requests" USING btree ("requester_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "payment_requests_payer_idx" ON "payment_requests" USING btree ("payer_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_requests_requester_idx" ON "payment_requests" USING btree ("requester_id","created_at");--> statement-breakpoint