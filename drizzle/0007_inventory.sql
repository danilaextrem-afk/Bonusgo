CREATE TABLE "inventory" (
 "id" text PRIMARY KEY NOT NULL,
 "company_id" text NOT NULL,
 "sku" text NOT NULL,
 "name" text NOT NULL,
 "warehouse" integer DEFAULT 0 NOT NULL,
 "store" integer DEFAULT 0 NOT NULL,
 "revision" integer DEFAULT 0 NOT NULL,
 "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT "inventory_nonnegative" CHECK ("warehouse" >= 0 AND "store" >= 0),
 CONSTRAINT "inventory_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_company_sku" ON "inventory" USING btree ("company_id","sku");
