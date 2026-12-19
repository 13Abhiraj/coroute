import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ensureProfileExists } from "@/lib/auth/ensure-profile";
import { CAMPUS_PICKUPS } from "@/lib/campus/pickups";
import { createRideSchema } from "@/lib/validation/rides";

async function createRide(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const rawStart = String(formData.get("start") ?? "").slice(0, 16);
  const rawEnd = String(formData.get("end") ?? "").slice(0, 16);

  const parsed = createRideSchema.safeParse({
    landmarkId: formData.get("landmark"),
    pickupPoint: formData.get("pickup"),
    departStart: `${rawStart}:00+05:30`,
    departEnd: `${rawEnd}:00+05:30`,
    seatsTotal: formData.get("seats"),
    totalFare: formData.get("fare"),
  });

  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid ride details");
  }

  await ensureProfileExists(user);

  const { error } = await supabase.from("rides").insert({
    host_id: user.id,
    landmark_id: parsed.data.landmarkId,
    pickup_point: parsed.data.pickupPoint,
    depart_start: parsed.data.departStart.toISOString(),
    depart_end: parsed.data.departEnd.toISOString(),
    seats_total: parsed.data.seatsTotal,
    total_fare: parsed.data.totalFare ?? null,
  });
  if (error) throw new Error(error.message);

  redirect("/rides");
}

export default async function NewRidePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: landmarks } = await supabase.from("landmarks").select("id, name");

  return (
    <main className="mx-auto max-w-md p-6">
      <Link
        href="/rides"
        className="text-sm font-medium text-indigo-600 hover:underline"
      >
        ← Back to all rides
      </Link>
      <div className="mt-4 rounded-2xl bg-white p-6 shadow-md">
        <h1 className="text-2xl font-bold text-indigo-600">Post a ride</h1>
        <form action={createRide} className="mt-5 flex flex-col gap-3">
          <label className="text-sm font-medium">Destination</label>
          <select name="landmark" className="rounded-lg border border-slate-300 p-3" required>
            {landmarks?.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>

          <label className="text-sm font-medium">Pickup point</label>
          <select name="pickup" className="rounded-lg border border-slate-300 p-3" required>
            {CAMPUS_PICKUPS.map((p) => <option key={p}>{p}</option>)}
          </select>

          <label className="text-sm font-medium">Leave from</label>
          <input name="start" type="datetime-local" className="rounded-lg border border-slate-300 p-3" required />

          <label className="text-sm font-medium">Leave by</label>
          <input name="end" type="datetime-local" className="rounded-lg border border-slate-300 p-3" required />

          <label className="text-sm font-medium">Seats available (1 to 6)</label>
          <input name="seats" type="number" min={1} max={6} className="rounded-lg border border-slate-300 p-3" required />

          <label className="text-sm font-medium">Total fare in ₹ (optional)</label>
          <input name="fare" type="number" min={0} className="rounded-lg border border-slate-300 p-3" />

          <button className="mt-2 rounded-lg bg-indigo-600 p-3 font-medium text-white hover:bg-indigo-700">
            Publish ride
          </button>
        </form>
      </div>
    </main>
  );
}