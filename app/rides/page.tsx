import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { landmarks, profiles, rides } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/auth/logout-button";
import { RidesBrowserClient } from "@/components/rides/rides-browser-client";
import { getUpcomingRemindersForUser } from "@/lib/rides/queries";

export default async function RidesPage() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [openRides, upcomingReminders] = await Promise.all([
    db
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
      .where(eq(rides.status, "open"))
      .orderBy(asc(rides.departStart)),
    getUpcomingRemindersForUser(user.id),
  ]);

  return (
    <main className="mx-auto max-w-lg p-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-indigo-600">Rides</h1>
          <p className="text-xs text-slate-500">Signed in as {user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <LogoutButton />
          <Link
            href="/rides/new"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            + Post a ride
          </Link>
        </div>
      </div>

      <RidesBrowserClient
        initialRides={openRides}
        currentUserId={user.id}
        upcomingReminders={upcomingReminders}
      />
    </main>
  );
}
