import { NextResponse } from "next/server";
import { z } from "zod";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { decideRideRequest, RideRequestError } from "@/lib/rides/requests";
import { requestDecisionSchema } from "@/lib/validation/rides";

const uuidSchema = z.string().uuid();

type RouteContext = {
  params: Promise<{ id: string; requestId: string }>;
};

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id, requestId } = await params;
  if (
    !uuidSchema.safeParse(id).success ||
    !uuidSchema.safeParse(requestId).success
  ) {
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
    const result = await decideRideRequest({
      rideId: id,
      requestId,
      hostId: user.id,
      decision: parsed.data.decision,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RideRequestError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
