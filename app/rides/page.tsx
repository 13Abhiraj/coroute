import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function RidesPage() {
    await connection();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rides } = await supabase
    .from("rides")
    .select("*, landmarks(name)")
    .eq("status", "open")
    .order("depart_start");

  const fmt = (d: string) =>
    new Date(d).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });

  return (
    <main className="mx-auto max-w-lg p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Rides</h1>
        <Link href="/rides/new" className="underline">+ Post a ride</Link>
      </div>
      <ul className="mt-4 flex flex-col gap-3">
        {rides?.length === 0 && <p>No rides yet.</p>}
        {rides?.map((r) => (
          <li key={r.id} className="rounded border p-3">
            <p className="font-semibold">{r.landmarks?.name}</p>
            <p className="text-sm">Pickup: {r.pickup_point}</p>
            <p className="text-sm">
              {fmt(r.depart_start)} to {fmt(r.depart_end)}
            </p>
            <p className="text-sm">
              Seats: {r.seats_total - r.seats_taken} of {r.seats_total}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}