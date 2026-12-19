import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <div className="rounded-2xl bg-white p-8 text-center shadow-md">
        <div className="text-5xl">🚗</div>
        <h1 className="mt-3 text-3xl font-bold text-indigo-600">CoRoute</h1>
        <p className="mt-2 text-slate-600">
          Share rides with students going your way.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Link
            href="/rides"
            className="rounded-lg bg-indigo-600 p-3 font-medium text-white hover:bg-indigo-700"
          >
            View rides
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-slate-300 p-3 font-medium hover:bg-slate-100"
          >
            Login / Sign up
          </Link>
        </div>
      </div>
    </main>
  );
}