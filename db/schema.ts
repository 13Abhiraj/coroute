import {
  check,
  doublePrecision,
  integer,
  pgPolicy,
  pgSchema,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const authSchema = pgSchema("auth");
const authUsers = authSchema.table("users", {
  id: uuid("id").primaryKey().notNull(),
});

export const landmarks = pgTable(
  "landmarks",
  {
    id: serial("id").primaryKey().notNull(),
    name: text("name").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
  },
  (table) => [
    unique("landmarks_name_key").on(table.name),
    pgPolicy("landmarks readable by all", {
      as: "permissive",
      for: "select",
      to: ["public"],
      using: sql`true`,
    }),
  ]
);

export const landmarkAliases = pgTable(
  "landmark_aliases",
  {
    id: serial("id").primaryKey().notNull(),
    landmarkId: integer("landmark_id")
      .notNull()
      .references(() => landmarks.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
    weight: doublePrecision("weight").default(1).notNull(),
  },
  (table) => [
    unique("landmark_aliases_landmark_alias_key").on(
      table.landmarkId,
      table.alias
    ),
    pgPolicy("landmark aliases readable by all", {
      as: "permissive",
      for: "select",
      to: ["public"],
      using: sql`true`,
    }),
  ]
);

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id")
      .primaryKey()
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contact: text("contact"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).defaultNow(),
  },
  () => [
    pgPolicy("users create own profile", {
      as: "permissive",
      for: "insert",
      to: ["authenticated"],
      withCheck: sql`(auth.uid() = id)`,
    }),
    pgPolicy("users read own profile", {
      as: "permissive",
      for: "select",
      to: ["authenticated"],
    }),
  ]
);

export const rides = pgTable(
  "rides",
  {
    id: uuid("id").defaultRandom().primaryKey().notNull(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    landmarkId: integer("landmark_id")
      .notNull()
      .references(() => landmarks.id),
    pickupPoint: text("pickup_point").notNull(),
    departStart: timestamp("depart_start", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    departEnd: timestamp("depart_end", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    seatsTotal: integer("seats_total").notNull(),
    seatsTaken: integer("seats_taken").default(0).notNull(),
    totalFare: integer("total_fare"),
    status: text("status").default("open").notNull(),
    inviteCode: text("invite_code")
      .default(
        sql`upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))`
      )
      .notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).defaultNow(),
  },
  (table) => [
    unique("rides_invite_code_key").on(table.inviteCode),
    pgPolicy("hosts update own rides", {
      as: "permissive",
      for: "update",
      to: ["authenticated"],
      using: sql`(auth.uid() = host_id)`,
      withCheck: sql`(auth.uid() = host_id)`,
    }),
    pgPolicy("hosts create own rides", {
      as: "permissive",
      for: "insert",
      to: ["authenticated"],
    }),
    pgPolicy("rides readable by logged in users", {
      as: "permissive",
      for: "select",
      to: ["authenticated"],
    }),
    check(
      "rides_seats_total_check",
      sql`(seats_total >= 1) AND (seats_total <= 6)`
    ),
    check(
      "rides_seats_taken_check",
      sql`(seats_taken >= 0) AND (seats_taken <= seats_total)`
    ),
  ]
);

export const rideRequests = pgTable(
  "ride_requests",
  {
    id: uuid("id").defaultRandom().primaryKey().notNull(),
    rideId: uuid("ride_id")
      .notNull()
      .references(() => rides.id, { onDelete: "cascade" }),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    seatsRequested: integer("seats_requested").default(1).notNull(),
    status: text("status").default("pending").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).defaultNow(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "string",
    }).defaultNow(),
  },
  (table) => [
    unique("ride_requests_ride_requester_key").on(
      table.rideId,
      table.requesterId
    ),
    check(
      "ride_requests_seats_check",
      sql`(seats_requested >= 1) AND (seats_requested <= 6)`
    ),
    pgPolicy("participants read ride requests", {
      as: "permissive",
      for: "select",
      to: ["authenticated"],
      using: sql`(auth.uid() = requester_id) OR EXISTS (SELECT 1 FROM rides WHERE rides.id = ride_requests.ride_id AND rides.host_id = auth.uid())`,
    }),
  ]
);

export const rideMessages = pgTable(
  "ride_messages",
  {
    id: uuid("id").defaultRandom().primaryKey().notNull(),
    rideId: uuid("ride_id")
      .notNull()
      .references(() => rides.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).defaultNow(),
  },
  () => [
    pgPolicy("confirmed members read ride messages", {
      as: "permissive",
      for: "select",
      to: ["authenticated"],
      using: sql`EXISTS (SELECT 1 FROM rides WHERE rides.id = ride_messages.ride_id AND rides.host_id = auth.uid()) OR EXISTS (SELECT 1 FROM ride_requests WHERE ride_requests.ride_id = ride_messages.ride_id AND ride_requests.requester_id = auth.uid() AND ride_requests.status = 'approved')`,
    }),
  ]
);
