import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const PICKUPS = ["Main Gate", "Library", "Hostel Area", "Student Activity Centre"];

async function createRide(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

const toDate = (v: FormDataEntryValue | null)=>
    new Date(String(v).slice(0,16) + ":00+05:30");

const start = toDate(formData.get("start"));
const end = toDate(formData.get("end"));

  const seats = Number(formData.get("seats"));
  const fare = Number(formData.get("fare"));

  if (!(end > start) || seats < 1 || seats > 6) {
    throw new Error("Invalid time window or seat count");
  }

  const { error } = await supabase.from("rides").insert({
    host_id: user.id,
    landmark_id: Number(formData.get("landmark")),
    pickup_point: String(formData.get("pickup")),
    depart_start: start.toISOString(),
    depart_end: end.toISOString(),
    seats_total: seats,
    total_fare: fare || null,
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
    <main className="mx-auto max-w-sm p-8">
      <h1 className="text-2xl font-bold">Post a ride</h1>
      <form action={createRide} className="mt-4 flex flex-col gap-3">
        <select name="landmark" className="rounded border p-2" required>
          {landmarks?.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
        <select name="pickup" className="rounded border p-2" required>
          {PICKUPS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <label className="text-sm">Leave from</label>
        <input name="start" type="datetime-local" className="rounded border p-2" required />
        <label className="text-sm">Leave by</label>
        <input name="end" type="datetime-local" className="rounded border p-2" required />
        <input name="seats" type="number" min={1} max={6} placeholder="Seats available" className="rounded border p-2" required />
        <input name="fare" type="number" min={0} placeholder="Total fare (₹)" className="rounded border p-2" />
        <button className="rounded bg-black p-2 text-white">Publish ride</button>
      </form>
    </main>
  );
}