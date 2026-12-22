import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { landmarks, profiles, rides } from "@/db/schema";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { resolveDestination } from "@/lib/matching/landmarks";
import { rankRides } from "@/lib/matching/ranking";
import { searchRidesSchema } from "@/lib/validation/rides";

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  const parsed = searchRidesSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  const { query, confirmedLandmarkId, pickupPoint, departStart, departEnd } =
    parsed.data;

  // Stage 1: Two-stage landmark resolution (exact alias -> local AI embeddings)
  const resolution = await resolveDestination(query, confirmedLandmarkId);

  if (resolution.status === "ambiguous") {
    return NextResponse.json({
      stage: "needs_confirmation",
      resolution,
      compatible: [],
      incompatible: [],
    });
  }

  if (resolution.status === "none" || !resolution.landmark) {
    return NextResponse.json({
      stage: "not_found",
      resolution,
      compatible: [],
      incompatible: [],
    });
  }

  // Stage 2: Deterministic TypeScript ranking using accepted landmark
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
    })
    .from(rides)
    .innerJoin(landmarks, eq(rides.landmarkId, landmarks.id))
    .innerJoin(profiles, eq(rides.hostId, profiles.id))
    .where(eq(rides.status, "open"));

  const { compatible, incompatible } = rankRides(openRides, {
    targetLandmark: resolution.landmark,
    pickupPoint,
    departStart,
    departEnd,
  });

  // Log component scores as required for explainable ranking
  console.info(
    "[CoRoute Ranking]",
    JSON.stringify({
      query,
      resolvedLandmark: resolution.landmark.name,
      method: resolution.method,
      results: compatible.map((r) => ({
        rideId: r.ride.id,
        scorePercent: r.scorePercent,
        components: r.components,
      })),
    })
  );

  return NextResponse.json({
    stage: "ranked",
    resolution,
    compatible,
    incompatible,
  });
}
