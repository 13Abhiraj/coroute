import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { profiles, rideMessages } from "@/db/schema";
import { ensureProfileExists } from "@/lib/auth/ensure-profile";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { getRideMembership } from "@/lib/rides/queries";
import { messageSchema } from "@/lib/validation/rides";

const uuidSchema = z.string().uuid("Invalid ride ID");

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  const membership = await getRideMembership(parsedId.data, user.id);
  if (!membership) {
    return NextResponse.json({ error: "Ride not found" }, { status: 404 });
  }

  if (!membership.isConfirmedMember) {
    return NextResponse.json(
      { error: "Only confirmed members can view the group thread" },
      { status: 403 }
    );
  }

  const messages = await db
    .select({
      id: rideMessages.id,
      senderId: rideMessages.senderId,
      senderName: profiles.name,
      body: rideMessages.body,
      createdAt: rideMessages.createdAt,
    })
    .from(rideMessages)
    .innerJoin(profiles, eq(rideMessages.senderId, profiles.id))
    .where(eq(rideMessages.rideId, parsedId.data))
    .orderBy(asc(rideMessages.createdAt));

  return NextResponse.json({ messages });
}

export async function POST(request: Request, { params }: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) return badRequestResponse("Invalid ride ID");

  const membership = await getRideMembership(parsedId.data, user.id);
  if (!membership) {
    return NextResponse.json({ error: "Ride not found" }, { status: 404 });
  }

  if (!membership.isConfirmedMember) {
    return NextResponse.json(
      { error: "Only confirmed members can post in the group thread" },
      { status: 403 }
    );
  }

  if (membership.ride.status === "cancelled") {
    return badRequestResponse("Cannot post to a cancelled ride");
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  const parsed = messageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  await ensureProfileExists(user);

  const [created] = await db
    .insert(rideMessages)
    .values({
      rideId: parsedId.data,
      senderId: user.id,
      body: parsed.data.body,
    })
    .returning();

  const [sender] = await db
    .select({ name: profiles.name })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  return NextResponse.json(
    {
      message: {
        id: created.id,
        senderId: created.senderId,
        senderName: sender?.name ?? "Student",
        body: created.body,
        createdAt: created.createdAt,
      },
    },
    { status: 201 }
  );
}
