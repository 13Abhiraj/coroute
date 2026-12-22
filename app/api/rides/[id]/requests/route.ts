import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { profiles, rideRequests, rides } from "@/db/schema";
import { ensureProfileExists } from "@/lib/auth/ensure-profile";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { RideRequestError, withdrawRideRequest } from "@/lib/rides/requests";
import { seatRequestSchema } from "@/lib/validation/rides";

const uuidSchema = z.string().uuid("Invalid ride ID");

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  const [ride] = await db
    .select({ id: rides.id, hostId: rides.hostId })
    .from(rides)
    .where(eq(rides.id, parsedId.data))
    .limit(1);

  if (!ride) {
    return NextResponse.json({ error: "Ride not found" }, { status: 404 });
  }

  if (ride.hostId === user.id) {
    const requests = await db
      .select({
        id: rideRequests.id,
        requesterId: rideRequests.requesterId,
        requesterName: profiles.name,
        seatsRequested: rideRequests.seatsRequested,
        status: rideRequests.status,
        createdAt: rideRequests.createdAt,
      })
      .from(rideRequests)
      .innerJoin(profiles, eq(rideRequests.requesterId, profiles.id))
      .where(eq(rideRequests.rideId, ride.id))
      .orderBy(asc(rideRequests.createdAt));

    return NextResponse.json({ requests });
  }

  const [myRequest] = await db
    .select({
      id: rideRequests.id,
      requesterId: rideRequests.requesterId,
      seatsRequested: rideRequests.seatsRequested,
      status: rideRequests.status,
      createdAt: rideRequests.createdAt,
    })
    .from(rideRequests)
    .where(
      and(
        eq(rideRequests.rideId, ride.id),
        eq(rideRequests.requesterId, user.id)
      )
    )
    .limit(1);

  return NextResponse.json({ requests: myRequest ? [myRequest] : [] });
}

export async function POST(request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  let rawBody: unknown = {};
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  const parsed = seatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  await ensureProfileExists(user);

  const [ride] = await db
    .select()
    .from(rides)
    .where(eq(rides.id, parsedId.data))
    .limit(1);

  if (!ride) {
    return NextResponse.json({ error: "Ride not found" }, { status: 404 });
  }

  if (ride.status !== "open") {
    return badRequestResponse("This ride is no longer open");
  }

  if (ride.hostId === user.id) {
    return badRequestResponse("Hosts cannot request a seat on their own ride");
  }

  const seatsLeft = ride.seatsTotal - ride.seatsTaken;
  const shouldWaitlist =
    parsed.data.joinWaitlist && parsed.data.seatsRequested > seatsLeft;

  if (parsed.data.seatsRequested > seatsLeft && !parsed.data.joinWaitlist) {
    return NextResponse.json(
      { error: `Only ${seatsLeft} seat(s) remaining on this ride` },
      { status: 409 }
    );
  }

  const targetStatus = shouldWaitlist ? "waitlisted" : "pending";

  const [existing] = await db
    .select()
    .from(rideRequests)
    .where(
      and(
        eq(rideRequests.rideId, ride.id),
        eq(rideRequests.requesterId, user.id)
      )
    )
    .limit(1);

  if (
    existing &&
    (existing.status === "pending" ||
      existing.status === "approved" ||
      existing.status === "waitlisted")
  ) {
    return NextResponse.json(
      { error: `You already have a ${existing.status} request for this ride` },
      { status: 409 }
    );
  }

  if (existing) {
    const [reopened] = await db
      .update(rideRequests)
      .set({
        seatsRequested: parsed.data.seatsRequested,
        status: targetStatus,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(rideRequests.id, existing.id))
      .returning();

    return NextResponse.json({ request: reopened }, { status: 201 });
  }

  const [created] = await db
    .insert(rideRequests)
    .values({
      rideId: ride.id,
      requesterId: user.id,
      seatsRequested: parsed.data.seatsRequested,
      status: targetStatus,
    })
    .returning();

  return NextResponse.json({ request: created }, { status: 201 });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  try {
    const result = await withdrawRideRequest({
      rideId: parsedId.data,
      userId: user.id,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RideRequestError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
