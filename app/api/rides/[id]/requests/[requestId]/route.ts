import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { rideRequests, rides } from "@/db/schema";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { requestDecisionSchema } from "@/lib/validation/rides";

const uuidSchema = z.string().uuid();

type RouteContext = {
  params: Promise<{ id: string; requestId: string }>;
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id, requestId } = await params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(requestId).success) {
    return badRequestResponse("Invalid ride ID or request ID");
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  const parsed = requestDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Lock the ride row FOR UPDATE so concurrent approvals for the last seat
      // serialize in PostgreSQL and cannot overbook seats_total.
      const [lockedRide] = await tx
        .select()
        .from(rides)
        .where(eq(rides.id, id))
        .for("update");

      if (!lockedRide) {
        throw new HttpError(404, "Ride not found");
      }

      if (lockedRide.hostId !== user.id) {
        throw new HttpError(403, "Only the ride host can approve or decline requests");
      }

      if (lockedRide.status !== "open") {
        throw new HttpError(400, "This ride is no longer open");
      }

      const [lockedReq] = await tx
        .select()
        .from(rideRequests)
        .where(
          and(eq(rideRequests.id, requestId), eq(rideRequests.rideId, id))
        )
        .for("update");

      if (!lockedReq) {
        throw new HttpError(404, "Seat request not found");
      }

      if (lockedReq.status !== "pending") {
        throw new HttpError(
          409,
          `This request has already been ${lockedReq.status}`
        );
      }

      const now = new Date().toISOString();

      if (parsed.data.decision === "declined") {
        const [declined] = await tx
          .update(rideRequests)
          .set({ status: "declined", updatedAt: now })
          .where(eq(rideRequests.id, lockedReq.id))
          .returning();

        return { request: declined, ride: lockedRide };
      }

      const nextSeatsTaken = lockedRide.seatsTaken + lockedReq.seatsRequested;
      if (nextSeatsTaken > lockedRide.seatsTotal) {
        const seatsLeft = lockedRide.seatsTotal - lockedRide.seatsTaken;
        throw new HttpError(
          409,
          `Cannot approve ${lockedReq.seatsRequested} seat(s): only ${seatsLeft} seat(s) left`
        );
      }

      const [updatedRide] = await tx
        .update(rides)
        .set({ seatsTaken: nextSeatsTaken })
        .where(eq(rides.id, lockedRide.id))
        .returning();

      const [approved] = await tx
        .update(rideRequests)
        .set({ status: "approved", updatedAt: now })
        .where(eq(rideRequests.id, lockedReq.id))
        .returning();

      return { request: approved, ride: updatedRide };
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
