import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { rideRequests, rides } from "@/db/schema";

export class RideRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function decideRideRequest(params: {
  rideId: string;
  requestId: string;
  hostId: string;
  decision: "approved" | "declined";
}) {
  const { rideId, requestId, hostId, decision } = params;

  return db.transaction(async (tx) => {
    // Lock the ride row FOR UPDATE so concurrent approvals for the last seat
    // serialize in PostgreSQL and cannot overbook seats_total.
    const [lockedRide] = await tx
      .select()
      .from(rides)
      .where(eq(rides.id, rideId))
      .for("update");

    if (!lockedRide) {
      throw new RideRequestError(404, "Ride not found");
    }

    if (lockedRide.hostId !== hostId) {
      throw new RideRequestError(
        403,
        "Only the ride host can approve or decline requests"
      );
    }

    if (lockedRide.status !== "open") {
      throw new RideRequestError(400, "This ride is no longer open");
    }

    const [lockedReq] = await tx
      .select()
      .from(rideRequests)
      .where(
        and(eq(rideRequests.id, requestId), eq(rideRequests.rideId, rideId))
      )
      .for("update");

    if (!lockedReq) {
      throw new RideRequestError(404, "Seat request not found");
    }

    if (lockedReq.status !== "pending" && lockedReq.status !== "waitlisted") {
      throw new RideRequestError(
        409,
        `This request has already been ${lockedReq.status}`
      );
    }

    const now = new Date().toISOString();

    if (decision === "declined") {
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
      throw new RideRequestError(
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
}

/**
 * Allows a student to withdraw a pending, waitlisted, or approved request.
 * If an approved rider leaves, frees their seats atomically and promotes the
 * earliest fitting waitlisted request to "pending" for host review.
 */
export async function withdrawRideRequest(params: {
  rideId: string;
  userId: string;
}) {
  const { rideId, userId } = params;

  return db.transaction(async (tx) => {
    const [lockedRide] = await tx
      .select()
      .from(rides)
      .where(eq(rides.id, rideId))
      .for("update");

    if (!lockedRide) {
      throw new RideRequestError(404, "Ride not found");
    }

    const [lockedReq] = await tx
      .select()
      .from(rideRequests)
      .where(
        and(eq(rideRequests.rideId, rideId), eq(rideRequests.requesterId, userId))
      )
      .for("update");

    if (
      !lockedReq ||
      lockedReq.status === "withdrawn" ||
      lockedReq.status === "declined"
    ) {
      throw new RideRequestError(404, "No active seat request to withdraw");
    }

    const now = new Date().toISOString();
    const wasApproved = lockedReq.status === "approved";

    let updatedRide = lockedRide;
    let promotedRequest: typeof lockedReq | null = null;

    if (wasApproved) {
      const nextSeatsTaken = Math.max(
        0,
        lockedRide.seatsTaken - lockedReq.seatsRequested
      );
      const [savedRide] = await tx
        .update(rides)
        .set({ seatsTaken: nextSeatsTaken })
        .where(eq(rides.id, lockedRide.id))
        .returning();
      updatedRide = savedRide;

      const seatsAvailable = updatedRide.seatsTotal - updatedRide.seatsTaken;
      const waitlisted = await tx
        .select()
        .from(rideRequests)
        .where(
          and(
            eq(rideRequests.rideId, rideId),
            eq(rideRequests.status, "waitlisted")
          )
        )
        .orderBy(asc(rideRequests.createdAt));

      const nextInLine = waitlisted.find(
        (w) => w.seatsRequested <= seatsAvailable
      );
      if (nextInLine) {
        const [promoted] = await tx
          .update(rideRequests)
          .set({ status: "pending", updatedAt: now })
          .where(eq(rideRequests.id, nextInLine.id))
          .returning();
        promotedRequest = promoted;
      }
    }

    const [withdrawn] = await tx
      .update(rideRequests)
      .set({ status: "withdrawn", updatedAt: now })
      .where(eq(rideRequests.id, lockedReq.id))
      .returning();

    return { request: withdrawn, ride: updatedRide, promotedRequest };
  });
}
