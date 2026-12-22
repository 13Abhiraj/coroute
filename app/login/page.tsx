"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function getSafeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/rides";
  }
  return rawNext;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const nextPath = getSafeNextPath(searchParams.get("next"));

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) return setError(error.message);

      if (data.user) {
        const { error: profileError } = await supabase
          .from("profiles")
          .insert({
            id: data.user.id,
            name,
            contact: contact.trim() || null,
          });
        if (profileError) return setError(profileError.message);
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) return setError(error.message);
    }

    router.push(nextPath);
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <div className="rounded-2xl bg-white p-6 shadow-md">
        <h1 className="text-2xl font-bold text-indigo-600">
          {mode === "login" ? "Welcome back" : "Create account"}
        </h1>
        {nextPath !== "/rides" && (
          <p className="mt-1 text-xs text-slate-500">
            Sign in to continue to your invited ride.
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3">
          {mode === "signup" && (
            <>
              <input
                className="rounded-lg border border-slate-300 p-3 outline-none focus:border-indigo-500"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <input
                className="rounded-lg border border-slate-300 p-3 outline-none focus:border-indigo-500"
                placeholder="Phone / WhatsApp (optional, confirmed group only)"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
            </>
          )}
          <input
            className="rounded-lg border border-slate-300 p-3 outline-none focus:border-indigo-500"
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="rounded-lg border border-slate-300 p-3 outline-none focus:border-indigo-500"
            type="password"
            placeholder="Password (min 6 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && (
            <p className="rounded-lg bg-red-50 p-2 text-sm text-red-600">
              {error}
            </p>
          )}
          <button
            className="rounded-lg bg-indigo-600 p-3 font-medium text-white hover:bg-indigo-700"
            type="submit"
          >
            {mode === "login" ? "Login" : "Create account"}
          </button>
        </form>

        <button
          className="mt-4 text-sm text-indigo-600 underline"
          onClick={() => setMode(mode === "login" ? "signup" : "login")}
        >
          {mode === "login" ? "New here? Sign up" : "Have an account? Login"}
        </button>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6 text-center text-sm text-slate-500">
          Loading...
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
