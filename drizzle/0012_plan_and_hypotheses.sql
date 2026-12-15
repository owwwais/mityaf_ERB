CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phase" integer DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"metric" text DEFAULT 'manual' NOT NULL,
	"target" numeric(14, 2),
	"current" numeric(14, 2) DEFAULT 0 NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" date,
	"due_date" date,
	"sort" integer DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hypothesis_notes" (
	"key" text PRIMARY KEY NOT NULL,
	"decision" text DEFAULT '' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "interviewed_at" date;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "pain_confirmed" boolean;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "needs_tax_invoice" boolean;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "delivered_at" date;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "based_on_product" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "hypothesis_notes" ADD CONSTRAINT "hypothesis_notes_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;