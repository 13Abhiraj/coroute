import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { landmarks, profiles, rides } from "@/db/schema";
import { ensureProfileExists } from "@/lib/auth/ensure-profile";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { createRideSchema } from "@/lib/validation/rides";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const openRides = await db
    .select({
      id: rides.id,
      hostId: rides.hostId,
      hostName: profiles.name,
      landmarkId: rides.landmarkId,
      landmarkName: landmarks.name,
      landmarkLat: landmarks.lat,
      landmarkLng: landmarks.lng,
      pickupPoint: rides.pickupPoint,
      departStart: rides.departStart,
      departEnd: rides.departEnd,
      seatsTotal: rides.seatsTotal,
      seatsTaken: rides.seatsTaken,
      totalFare: rides.totalFare,
      status: rides.status,
      createdAt: rides.createdAt,
    })
    .from(rides)
    .innerJoin(landmarks, eq(rides.landmarkId, landmarks.id))
    .innerJoin(profiles, eq(rides.hostId, profiles.id))
    .where(eq(rides.status, "open"))
    .orderBy(asc(rides.departStart));

  return NextResponse.json({ rides: openRides });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  const parsed = createRideSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  const {
    landmarkId,
    pickupPoint,
    departStart,
    departEnd,
    seatsTotal,
    totalFare,
  } = parsed.data;

  const [landmark] = await db
    .select({ id: landmarks.id })
    .from(landmarks)
    .where(eq(landmarks.id, landmarkId))
    .limit(1);

  if (!landmark) {
    return badRequestResponse("Selected destination landmark does not exist");
  }

  await ensureProfileExists(user);

  const [created] = await db
    .insert(rides)
    .values({
      hostId: user.id,
      landmarkId,
      pickupPoint,
      departStart: departStart.toISOString(),
      departEnd: departEnd.toISOString(),
      seatsTotal,
      totalFare: totalFare ?? null,
    })
    .returning();

  return NextResponse.json({ ride: created }, { status: 201 });
}
