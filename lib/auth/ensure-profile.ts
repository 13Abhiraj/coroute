import { eq } from "drizzle-orm";
import type { User } from "@supabase/supabase-js";
import { db } from "@/db";
import { profiles } from "@/db/schema";

/**
 * Ensures the authenticated Supabase user has a row in `profiles`
 * (covers accounts created before profile creation or via email links).
 */
export async function ensureProfileExists(user: User) {
  const [existing] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  if (existing) return existing;

  const fallbackName =
    (typeof user.user_metadata?.name === "string" &&
      user.user_metadata.name.trim()) ||
    user.email?.split("@")[0] ||
    "Student";

  await db
    .insert(profiles)
    .values({ id: user.id, name: fallbackName })
    .onConflictDoNothing();

  return { id: user.id };
}
