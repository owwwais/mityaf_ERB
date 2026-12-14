ALTER TABLE "settings" ADD COLUMN "fx_rates" jsonb DEFAULT '{"USD":3.75,"EUR":4.05,"GBP":4.75,"AED":1.02}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "currency" text DEFAULT 'SAR' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "original_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "fx_rate" numeric(12, 6);