import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rides } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";

export default async function JoinByInvitePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  await connection();
  const { code } = await params;
  const cleanCode = code.trim().toUpperCase();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/join/${cleanCode}`)}`);
  }

  const [ride] = await db
    .select({ id: rides.id })
    .from(rides)
    .where(eq(rides.inviteCode, cleanCode))
    .limit(1);

  if (ride) {
    redirect(`/rides/${ride.id}?invited=1`);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <div className="rounded-2xl bg-white p-6 text-center shadow-md">
        <h1 className="text-xl font-bold text-slate-900">
          Invite link not found
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          No ride matches invite code <code className="font-mono">{cleanCode}</code>.
        </p>
        <Link
          href="/rides"
          className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Browse open rides
        </Link>
      </div>
    </main>
  );
}
