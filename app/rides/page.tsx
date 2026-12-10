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
    <main className="mx-auto max-w-lg p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-indigo-600">Rides</h1>
        <Link
          href="/rides/new"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          + Post a ride
        </Link>
      </div>

      <ul className="mt-5 flex flex-col gap-4">
        {rides?.length === 0 && (
          <p className="text-slate-500">No rides yet. Be the first to post one.</p>
        )}
        {rides?.map((r) => (
          <li key={r.id} className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between">
              <p className="text-lg font-semibold">{r.landmarks?.name}</p>
              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
                {r.seats_total - r.seats_taken} of {r.seats_total} seats
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">📍 {r.pickup_point}</p>
            <p className="text-sm text-slate-600">
              🕒 {fmt(r.depart_start)} to {fmt(r.depart_end)}
            </p>
            {r.total_fare && (
              <p className="text-sm text-slate-600">💰 Total fare: ₹{r.total_fare}</p>
            )}
          </li>
        ))}
      </ul>
    </main>
  );

}