-- Current sql file was generated after introspecting the database
-- If you want to run this migration please uncomment this code before executing migrations
/*
CREATE TABLE "landmarks" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	CONSTRAINT "landmarks_name_key" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "landmarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"landmark_id" integer NOT NULL,
	"pickup_point" text NOT NULL,
	"depart_start" timestamp with time zone NOT NULL,
	"depart_end" timestamp with time zone NOT NULL,
	"seats_total" integer NOT NULL,
	"seats_taken" integer DEFAULT 0 NOT NULL,
	"total_fare" integer,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "rides_seats_total_check" CHECK ((seats_total >= 1) AND (seats_total <= 6))
);
--> statement-breakpoint
ALTER TABLE "rides" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_landmark_id_fkey" FOREIGN KEY ("landmark_id") REFERENCES "public"."landmarks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "landmarks readable by all" ON "landmarks" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
CREATE POLICY "users create own profile" ON "profiles" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((auth.uid() = id));--> statement-breakpoint
CREATE POLICY "users read own profile" ON "profiles" AS PERMISSIVE FOR SELECT TO "authenticated";--> statement-breakpoint
CREATE POLICY "hosts update own rides" ON "rides" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((auth.uid() = host_id)) WITH CHECK ((auth.uid() = host_id));--> statement-breakpoint
CREATE POLICY "hosts create own rides" ON "rides" AS PERMISSIVE FOR INSERT TO "authenticated";--> statement-breakpoint
CREATE POLICY "rides readable by logged in users" ON "rides" AS PERMISSIVE FOR SELECT TO "authenticated";
*/