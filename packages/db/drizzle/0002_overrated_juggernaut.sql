ALTER TABLE "agreements" ADD COLUMN "terms_hash" text;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "registry_contract" text;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "registry_recorder" text;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "registry_tx_hash" text;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "registry_ledger" integer;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "registry_recorded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "registry_error" text;