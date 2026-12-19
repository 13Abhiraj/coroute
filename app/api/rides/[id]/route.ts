import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { landmarks, rides } from "@/db/schema";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { getRideDetailForUser } from "@/lib/rides/queries";
import { updateRideSchema } from "@/lib/validation/rides";

const uuidSchema = z.string().uuid("Invalid ride ID");

type RouteContext = { params: Promise<{ id: string }> };

async function loadOwnedRide(rideId: string, userId: string) {
  const [ride] = await db
    .select()
    .from(rides)
    .where(eq(rides.id, rideId))
    .limit(1);

  if (!ride) {
    return {
      error: NextResponse.json({ error: "Ride not found" }, { status: 404 }),
    };
  }
  if (ride.hostId !== userId) {
    return {
      error: NextResponse.json(
        { error: "Only the ride host can modify or cancel this ride" },
        { status: 403 }
      ),
    };
  }
  return { ride };
}

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  const detail = await getRideDetailForUser(parsedId.data, user.id);
  if (!detail) {
    return NextResponse.json({ error: "Ride not found" }, { status: 404 });
  }

  return NextResponse.json(detail);
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  const owned = await loadOwnedRide(parsedId.data, user.id);
  if ("error" in owned) return owned.error;
  const { ride } = owned;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  if (
    typeof rawBody === "object" &&
    rawBody !== null &&
    "action" in rawBody &&
    (rawBody as { action?: unknown }).action === "cancel"
  ) {
    const [cancelled] = await db
      .update(rides)
      .set({ status: "cancelled" })
      .where(eq(rides.id, ride.id))
      .returning();
    return NextResponse.json({ ride: cancelled });
  }

  if (ride.status === "cancelled") {
    return badRequestResponse("Cannot edit a cancelled ride");
  }

  const parsed = updateRideSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  const nextStart =
    parsed.data.departStart ?? new Date(ride.departStart);
  const nextEnd = parsed.data.departEnd ?? new Date(ride.departEnd);
  if (!(nextEnd > nextStart)) {
    return badRequestResponse("Leave-by time must be after leave-from time");
  }

  if (
    parsed.data.seatsTotal !== undefined &&
    parsed.data.seatsTotal < ride.seatsTaken
  ) {
    return badRequestResponse(
      `Cannot reduce seats below already confirmed riders (${ride.seatsTaken})`
    );
  }

  if (parsed.data.landmarkId !== undefined) {
    const [landmark] = await db
      .select({ id: landmarks.id })
      .from(landmarks)
      .where(eq(landmarks.id, parsed.data.landmarkId))
      .limit(1);
    if (!landmark) {
      return badRequestResponse("Selected destination landmark does not exist");
    }
  }

  const updates: Partial<typeof rides.$inferInsert> = {};
  if (parsed.data.landmarkId !== undefined)
    updates.landmarkId = parsed.data.landmarkId;
  if (parsed.data.pickupPoint !== undefined)
    updates.pickupPoint = parsed.data.pickupPoint;
  if (parsed.data.departStart !== undefined)
    updates.departStart = parsed.data.departStart.toISOString();
  if (parsed.data.departEnd !== undefined)
    updates.departEnd = parsed.data.departEnd.toISOString();
  if (parsed.data.seatsTotal !== undefined)
    updates.seatsTotal = parsed.data.seatsTotal;
  if (parsed.data.totalFare !== undefined)
    updates.totalFare = parsed.data.totalFare;

  if (Object.keys(updates).length === 0) {
    return badRequestResponse("No valid fields provided to update");
  }

  const [updated] = await db
    .update(rides)
    .set(updates)
    .where(eq(rides.id, ride.id))
    .returning();

  return NextResponse.json({ ride: updated });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  const owned = await loadOwnedRide(parsedId.data, user.id);
  if ("error" in owned) return owned.error;

  const [cancelled] = await db
    .update(rides)
    .set({ status: "cancelled" })
    .where(eq(rides.id, owned.ride.id))
    .returning();

  return NextResponse.json({ ride: cancelled });
}
