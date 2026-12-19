import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { ensureProfileExists } from "@/lib/auth/ensure-profile";
import {
  badRequestResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from "@/lib/auth/get-user";
import { profileUpdateSchema } from "@/lib/validation/rides";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  await ensureProfileExists(user);

  const [profile] = await db
    .select({
      id: profiles.id,
      name: profiles.name,
      contact: profiles.contact,
    })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  return NextResponse.json({ profile });
}

export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequestResponse("Invalid JSON body");
  }

  const parsed = profileUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequestResponse(
      "Validation failed",
      parsed.error.flatten().fieldErrors
    );
  }

  await ensureProfileExists(user);

  const updates: Partial<typeof profiles.$inferInsert> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.contact !== undefined) updates.contact = parsed.data.contact;

  if (Object.keys(updates).length === 0) {
    return badRequestResponse("No profile fields provided");
  }

  const [updated] = await db
    .update(profiles)
    .set(updates)
    .where(eq(profiles.id, user.id))
    .returning({
      id: profiles.id,
      name: profiles.name,
      contact: profiles.contact,
    });

  return NextResponse.json({ profile: updated });
}
