import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/auth/logout-button";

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

      <ul className="mt-5 flex flex-col gap-4">
        {rides?.length === 0 && (
          <p className="text-slate-500">No rides yet. Be the first to post one.</p>
        )}
        {rides?.map((r) => (
          <li key={r.id} className="rounded-2xl bg-white p-4 shadow-sm transition hover:shadow-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link
                  href={`/rides/${r.id}`}
                  className="text-lg font-semibold text-slate-900 hover:text-indigo-600"
                >
                  {r.landmarks?.name}
                </Link>
                {r.host_id === user.id && (
                  <span className="ml-2 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                    You are hosting
                  </span>
                )}
              </div>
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
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link
                href={`/rides/${r.id}`}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {r.host_id === user.id ? "View details" : "View / Request seat"}
              </Link>
              {r.host_id === user.id && (
                <Link
                  href={`/rides/${r.id}?edit=1`}
                  className="rounded-lg border border-indigo-600 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                >
                  Edit / Cancel
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );

}