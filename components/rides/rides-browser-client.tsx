"use client";

import { useState } from "react";
import Link from "next/link";
import { CAMPUS_PICKUPS } from "@/lib/campus/pickups";
import type { LandmarkMatchResult } from "@/lib/matching/landmarks";
import type { RankableRide, RankedRideResult } from "@/lib/matching/ranking";
import type { UpcomingRideReminder } from "@/lib/rides/queries";

type Props = {
  initialRides: RankableRide[];
  currentUserId: string;
  upcomingReminders: UpcomingRideReminder[];
};

type SearchResponse = {
  stage: "needs_confirmation" | "not_found" | "ranked";
  resolution: LandmarkMatchResult;
  compatible: RankedRideResult[];
  incompatible: RankedRideResult[];
};

function fmtIst(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function defaultWindowValues() {
  const now = new Date();
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  const end = new Date(now.getTime() + 4 * 60 * 60 * 1000);

  const toIstLocal = (d: Date) => {
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
  };

  return { start: toIstLocal(start), end: toIstLocal(end) };
}

export function RidesBrowserClient({
  initialRides,
  currentUserId,
  upcomingReminders,
}: Props) {
  const defaults = defaultWindowValues();
  const [query, setQuery] = useState("");
  const [pickupPoint, setPickupPoint] = useState<string>(CAMPUS_PICKUPS[0]);
  const [departStart, setDepartStart] = useState(defaults.start);
  const [departEnd, setDepartEnd] = useState(defaults.end);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);

  async function runSearch(confirmedLandmarkId?: number) {
    if (!query.trim()) {
      setSearchError("Enter a destination like ccu, station, or dhanbad.");
      return;
    }

    setSearchError("");
    setSearching(true);

    try {
      const res = await fetch("/api/rides/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query.trim(),
          confirmedLandmarkId,
          pickupPoint,
          departStart: `${departStart}:00+05:30`,
          departEnd: `${departEnd}:00+05:30`,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.error ?? "Search failed");
        return;
      }

      setSearchResult(data as SearchResponse);
    } catch {
      setSearchError("Network error while searching rides");
    } finally {
      setSearching(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch();
  }

  function handleReset() {
    setQuery("");
    setSearchError("");
    setSearchResult(null);
  }

  function renderRideCard(
    r: RankableRide,
    ranked?: RankedRideResult
  ) {
    const isHost = r.hostId === currentUserId;
    const seatsLeft = r.seatsTotal - r.seatsTaken;

    return (
      <li
        key={r.id}
        className="rounded-2xl bg-white p-4 shadow-sm transition hover:shadow-md"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <Link
              href={`/rides/${r.id}`}
              className="text-lg font-semibold text-slate-900 hover:text-indigo-600"
            >
              {r.landmarkName}
            </Link>
            <p className="text-xs text-slate-500">
              Host: {r.hostName}
              {isHost && (
                <span className="ml-2 inline-block rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                  You are hosting
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {ranked && ranked.compatible && (
              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                {ranked.scorePercent}% match
              </span>
            )}
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
              {seatsLeft} of {r.seatsTotal} seats
            </span>
          </div>
        </div>

        <p className="mt-2 text-sm text-slate-600">📍 {r.pickupPoint}</p>
        <p className="text-sm text-slate-600">
          🕒 {fmtIst(r.departStart)} to {fmtIst(r.departEnd)}
        </p>
        {r.totalFare != null && (
          <p className="text-sm text-slate-600">
            💰 Total fare: ₹{r.totalFare}
          </p>
        )}

        {ranked && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-2xs">
                Dest: {Math.round(ranked.components.destinationScore * 100)}%
              </span>
              <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-2xs">
                Time: {Math.round(ranked.components.timeOverlapScore * 100)}% (
                {ranked.components.overlapMinutes}m)
              </span>
              <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-2xs">
                Pickup:{" "}
                {Math.round(ranked.components.pickupDistanceScore * 100)}% (
                {ranked.components.pickupDistanceMeters}m)
              </span>
            </div>
            <p className="mt-1.5 text-slate-600">{ranked.explanation}</p>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href={`/rides/${r.id}`}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {isHost ? "View details" : "View / Request seat"}
          </Link>
          {isHost && (
            <Link
              href={`/rides/${r.id}?edit=1`}
              className="rounded-lg border border-indigo-600 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
            >
              Edit / Cancel
            </Link>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="mt-5">
      {upcomingReminders.length > 0 && (
        <section className="mb-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Upcoming Ride Reminders (next 48h)
          </p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {upcomingReminders.map((rem) => (
              <li
                key={`${rem.rideId}-${rem.role}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs shadow-2xs"
              >
                <span>
                  🔔 <strong>{rem.landmarkName}</strong> ({rem.pickupPoint}) ·{" "}
                  <span className="font-medium text-indigo-700">
                    {rem.startsInLabel}
                  </span>{" "}
                  <span className="text-slate-500">
                    [{rem.role === "host" ? "Hosting" : rem.role === "waitlisted" ? "Waitlisted" : "Confirmed"}]
                  </span>
                </span>
                <Link
                  href={`/rides/${rem.rideId}`}
                  className="font-medium text-indigo-600 hover:underline"
                >
                  Open →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white p-4 shadow-sm"
      >
        <p className="text-sm font-semibold text-slate-900">
          Smart Ride Search
        </p>
        <p className="text-xs text-slate-500">
          Try aliases (&quot;ccu&quot;, &quot;dhn&quot;), ambiguous words
          (&quot;station&quot;), or natural phrases (&quot;boarding a flight&quot;).
        </p>

        <div className="mt-3 flex flex-col gap-2.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Destination (e.g. ccu, station, howrah, flight)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              value={pickupPoint}
              onChange={(e) => setPickupPoint(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            >
              {CAMPUS_PICKUPS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <input
              type="datetime-local"
              value={departStart}
              onChange={(e) => setDepartStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              required
            />

            <input
              type="datetime-local"
              value={departEnd}
              onChange={(e) => setDepartEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              required
            />
          </div>

          {searchError && (
            <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">
              {searchError}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={searching}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {searching ? "Matching & ranking..." : "Find & Rank Rides"}
            </button>
            {searchResult && (
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Show all open rides
              </button>
            )}
          </div>
        </div>
      </form>

      {searchResult?.stage === "needs_confirmation" && (
        <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            Confirm your destination
          </p>
          <p className="mt-1 text-xs text-amber-800">
            {searchResult.resolution.reason}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {searchResult.resolution.candidates.map((c) => (
              <button
                key={c.landmark.id}
                type="button"
                disabled={searching}
                onClick={() => runSearch(c.landmark.id)}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-900 shadow-xs ring-1 ring-amber-300 hover:bg-amber-100"
              >
                {c.landmark.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {searchResult?.stage === "not_found" && (
        <div className="mt-4 rounded-2xl bg-white p-4 text-sm text-slate-600 shadow-sm">
          {searchResult.resolution.reason}
        </div>
      )}

      {searchResult?.stage === "ranked" && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl bg-indigo-50 px-4 py-3 text-xs text-indigo-900">
            <strong>Destination resolved:</strong>{" "}
            {searchResult.resolution.landmark?.name}{" "}
            <span className="text-indigo-700">
              ({searchResult.resolution.method.replace("_", " ")} —{" "}
              {searchResult.resolution.reason})
            </span>
          </div>

          {searchResult.compatible.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm text-slate-600 shadow-sm">
              No compatible rides match that destination and time window right
              now.
            </p>
          ) : (
            <ul className="flex flex-col gap-4">
              {searchResult.compatible.map((res) =>
                renderRideCard(res.ride, res)
              )}
            </ul>
          )}

          {searchResult.incompatible.length > 0 && (
            <details className="rounded-2xl bg-white p-4 shadow-sm">
              <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                Incompatible open rides ({searchResult.incompatible.length})
              </summary>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                {searchResult.incompatible.map((res) => (
                  <li
                    key={res.ride.id}
                    className="rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <Link
                      href={`/rides/${res.ride.id}`}
                      className="font-medium text-slate-900 hover:underline"
                    >
                      {res.ride.landmarkName}
                    </Link>{" "}
                    ({res.ride.pickupPoint}) —{" "}
                    <span className="text-red-600">
                      {res.incompatibilityReason}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {!searchResult && (
        <ul className="mt-5 flex flex-col gap-4">
          {initialRides.length === 0 && (
            <p className="text-slate-500">
              No rides yet. Be the first to post one.
            </p>
          )}
          {initialRides.map((r) => renderRideCard(r))}
        </ul>
      )}
    </div>
  );
}
