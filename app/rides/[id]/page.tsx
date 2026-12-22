import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { landmarks } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";
import { getRideDetailForUser } from "@/lib/rides/queries";
import { RideDetailClient } from "@/components/rides/ride-detail-client";

const uuidSchema = z.string().uuid();

export default async function RideDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; invited?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const { edit, invited } = await searchParams;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) notFound();

  const detail = await getRideDetailForUser(parsedId.data, user.id);
  if (!detail) notFound();

  const landmarkList = await db
    .select({ id: landmarks.id, name: landmarks.name })
    .from(landmarks)
    .orderBy(asc(landmarks.id));

  return (
    <RideDetailClient
      detail={detail}
      landmarks={landmarkList}
      initialEdit={edit === "1"}
      invited={invited === "1"}
    />
  );
}
