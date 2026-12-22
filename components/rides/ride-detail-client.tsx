"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CAMPUS_PICKUPS } from "@/lib/campus/pickups";
import type { RideDetailPayload, RideMessageItem } from "@/lib/rides/queries";

type LandmarkOption = {
  id: number;
  name: string;
};

type Props = {
  detail: RideDetailPayload;
  landmarks: LandmarkOption[];
  initialEdit?: boolean;
  invited?: boolean;
};

function formatIst(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function toIstInputValue(iso: string) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function RideDetailClient({
  detail,
  landmarks,
  initialEdit = false,
  invited = false,
}: Props) {
  const router = useRouter();
  const {
    ride,
    viewerId,
    viewerContact,
    isHost,
    isConfirmedMember,
    myRequest,
    hostRequests,
    confirmedMembers,
  } = detail;

  const isCancelled = ride.status === "cancelled";
  const [editing, setEditing] = useState(Boolean(initialEdit && isHost && !isCancelled));
  const [seatsRequested, setSeatsRequested] = useState("1");
  const [messages, setMessages] = useState<RideMessageItem[]>(detail.messages);
  const [chatText, setChatText] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [contactInput, setContactInput] = useState(viewerContact ?? "");
  const [savingContact, setSavingContact] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [landmarkId, setLandmarkId] = useState(String(ride.landmarkId));
  const [pickupPoint, setPickupPoint] = useState(ride.pickupPoint);
  const [departStart, setDepartStart] = useState(
    toIstInputValue(ride.departStart)
  );
  const [departEnd, setDepartEnd] = useState(toIstInputValue(ride.departEnd));
  const [seatsTotal, setSeatsTotal] = useState(String(ride.seatsTotal));
  const [totalFare, setTotalFare] = useState(
    ride.totalFare != null ? String(ride.totalFare) : ""
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const seatsLeft = ride.seatsTotal - ride.seatsTaken;

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch(`/api/rides/${ride.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          landmarkId: Number(landmarkId),
          pickupPoint,
          departStart: `${departStart}:00+05:30`,
          departEnd: `${departEnd}:00+05:30`,
          seatsTotal: Number(seatsTotal),
          totalFare: totalFare === "" ? null : Number(totalFare),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to update ride");
        return;
      }

      setEditing(false);
      setNotice("Ride updated.");
      router.refresh();
    } catch {
      setError("Network error while updating ride");
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelRide() {
    if (!window.confirm("Cancel this ride? Riders will no longer see it as open.")) {
      return;
    }

    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch(`/api/rides/${ride.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to cancel ride");
        return;
      }

      router.push("/rides");
      router.refresh();
    } catch {
      setError("Network error while cancelling ride");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestSeat(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch(`/api/rides/${ride.id}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatsRequested: Number(seatsRequested) }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to send seat request");
        return;
      }

      setNotice("Seat request sent! Waiting for host approval.");
      router.refresh();
    } catch {
      setError("Network error while sending seat request");
    } finally {
      setLoading(false);
    }
  }

  async function handleJoinWaitlist() {
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch(`/api/rides/${ride.id}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatsRequested: 1, joinWaitlist: true }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to join waitlist");
        return;
      }

      setNotice("Added to waitlist! You will be notified if a seat opens up.");
      router.refresh();
    } catch {
      setError("Network error while joining waitlist");
    } finally {
      setLoading(false);
    }
  }

  async function handleWithdrawRequest() {
    if (
      myRequest?.status === "approved" &&
      !window.confirm("Leave this ride? Your confirmed seat will be released.")
    ) {
      return;
    }

    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch(`/api/rides/${ride.id}/requests`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to withdraw request");
        return;
      }

      setNotice("You left / withdrew your request from this ride.");
      router.refresh();
    } catch {
      setError("Network error while withdrawing request");
    } finally {
      setLoading(false);
    }
  }

  async function handleDecision(
    requestId: string,
    decision: "approved" | "declined"
  ) {
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch(
        `/api/rides/${ride.id}/requests/${requestId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to update request");
        return;
      }

      setNotice(
        decision === "approved"
          ? "Rider approved and seat confirmed!"
          : "Request declined."
      );
      router.refresh();
    } catch {
      setError("Network error while processing request");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isConfirmedMember) return;

    let active = true;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/rides/${ride.id}/messages`);
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isConfirmedMember, ride.id]);

  async function handleSaveContact(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSavingContact(true);

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contact: contactInput.trim() || null }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to update contact");
        return;
      }

      setNotice("Contact updated for confirmed group members.");
      router.refresh();
    } catch {
      setError("Network error while saving contact");
    } finally {
      setSavingContact(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;

    setError("");
    setSendingChat(true);

    try {
      const res = await fetch(`/api/rides/${ride.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to send message");
        return;
      }

      if (data.message) {
        setMessages((prev) => [...prev, data.message]);
      }
      setChatText("");
    } catch {
      setError("Network error while sending message");
    } finally {
      setSendingChat(false);
    }
  }

  async function handleCopyInvite() {
    if (!ride.inviteCode) return;
    const inviteUrl = `${window.location.origin}/join/${ride.inviteCode}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setError(`Copy this invite link: ${inviteUrl}`);
    }
  }

  return (
    <main className="mx-auto max-w-lg p-6">
      <Link
        href="/rides"
        className="text-sm font-medium text-indigo-600 hover:underline"
      >
        ← Back to all rides
      </Link>

      {invited && !isConfirmedMember && !isCancelled && (
        <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          You were invited to join {ride.hostName}&apos;s ride to{" "}
          <strong>{ride.landmarkName}</strong>. Request a seat below!
        </div>
      )}

      <section className="mt-4 rounded-2xl bg-white p-6 shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {ride.landmarkName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Hosted by {ride.hostName}
              {isHost && " (You)"}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              isCancelled
                ? "bg-red-100 text-red-700"
                : seatsLeft > 0
                  ? "bg-green-100 text-green-700"
                  : "bg-amber-100 text-amber-700"
            }`}
          >
            {isCancelled
              ? "Cancelled"
              : `${seatsLeft} of ${ride.seatsTotal} seats left`}
          </span>
        </div>

        <div className="mt-4 space-y-1.5 text-sm text-slate-700">
          <p>📍 Pickup: {ride.pickupPoint}</p>
          <p>
            🕒 Window: {formatIst(ride.departStart)} to{" "}
            {formatIst(ride.departEnd)}
          </p>
          {ride.totalFare != null && (
            <p>
              💰 Total fare: ₹{ride.totalFare}
              {ride.perPersonFare != null && (
                <span className="ml-2 text-indigo-600 font-medium">
                  (≈ ₹{ride.perPersonFare}/person across {1 + ride.seatsTaken}{" "}
                  confirmed)
                </span>
              )}
            </p>
          )}
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">
            {notice}
          </p>
        )}

          {isHost && !isCancelled && (
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditing(!editing);
                  setError("");
                  setNotice("");
                }}
                className="rounded-lg border border-indigo-600 px-4 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
              >
                {editing ? "Close editor" : "Edit ride"}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleCancelRide}
                className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Cancel ride
              </button>
            </div>
          )}

          {isConfirmedMember && !isCancelled && ride.inviteCode && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="text-slate-600">
                Invite code:{" "}
                <strong className="font-mono text-slate-900">
                  {ride.inviteCode}
                </strong>
              </span>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="rounded-lg bg-white px-3 py-1.5 font-medium text-indigo-600 shadow-2xs ring-1 ring-slate-200 hover:bg-indigo-50"
              >
                {copiedInvite ? "Copied link!" : "Copy invite link"}
              </button>
            </div>
          )}

        {editing && isHost && !isCancelled && (
          <form
            onSubmit={handleSaveEdit}
            className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-5"
          >
            <label className="text-sm font-medium">Destination</label>
            <select
              value={landmarkId}
              onChange={(e) => setLandmarkId(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
              required
            >
              {landmarks.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <label className="text-sm font-medium">Pickup point</label>
            <select
              value={pickupPoint}
              onChange={(e) => setPickupPoint(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
              required
            >
              {CAMPUS_PICKUPS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <label className="text-sm font-medium">Leave from</label>
            <input
              type="datetime-local"
              value={departStart}
              onChange={(e) => setDepartStart(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
              required
            />

            <label className="text-sm font-medium">Leave by</label>
            <input
              type="datetime-local"
              value={departEnd}
              onChange={(e) => setDepartEnd(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
              required
            />

            <label className="text-sm font-medium">
              Seats available ({Math.max(1, ride.seatsTaken)} to 6)
            </label>
            <input
              type="number"
              min={Math.max(1, ride.seatsTaken)}
              max={6}
              value={seatsTotal}
              onChange={(e) => setSeatsTotal(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
              required
            />

            <label className="text-sm font-medium">
              Total fare in ₹ (optional)
            </label>
            <input
              type="number"
              min={0}
              value={totalFare}
              onChange={(e) => setTotalFare(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
            />

            <button
              type="submit"
              disabled={loading}
              className="mt-2 rounded-lg bg-indigo-600 p-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Saving..." : "Save changes"}
            </button>
          </form>
        )}
      </section>

      <section className="mt-5 rounded-2xl bg-white p-6 shadow-md">
        <h2 className="text-lg font-semibold text-slate-900">
          {isHost ? "Seat Requests" : "Join This Ride"}
        </h2>

        {isHost ? (
          hostRequests.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No seat requests yet.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5 text-sm">
              {hostRequests.map((req) => (
                <li
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {req.requesterName}
                    </p>
                    <p className="text-xs text-slate-500">
                      Requested {req.seatsRequested} seat(s) · Status:{" "}
                      <span className="font-medium capitalize">
                        {req.status}
                      </span>
                    </p>
                  </div>
                  {(req.status === "pending" || req.status === "waitlisted") && !isCancelled && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={loading || req.seatsRequested > seatsLeft}
                        onClick={() => handleDecision(req.id, "approved")}
                        title={
                          req.seatsRequested > seatsLeft
                            ? "Not enough seats available right now"
                            : "Approve request"
                        }
                        className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleDecision(req.id, "declined")}
                        className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        ) : isCancelled ? (
          <p className="mt-2 text-sm text-slate-500">
            This ride has been cancelled.
          </p>
        ) : myRequest?.status === "approved" ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
            <span>
              Confirmed! You have {myRequest.seatsRequested} seat(s) in this ride.
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={handleWithdrawRequest}
              className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              Leave ride
            </button>
          </div>
        ) : myRequest?.status === "pending" ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-800">
            <span>
              Request pending ({myRequest.seatsRequested} seat(s)) — waiting for{" "}
              {ride.hostName} to approve.
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={handleWithdrawRequest}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              Withdraw
            </button>
          </div>
        ) : myRequest?.status === "waitlisted" ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-purple-50 p-3 text-sm font-medium text-purple-800">
            <span>
              On Waitlist ({myRequest.seatsRequested} seat) — moves to pending if
              a seat opens!
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={handleWithdrawRequest}
              className="rounded-lg border border-purple-300 bg-white px-3 py-1 text-xs font-medium text-purple-900 hover:bg-purple-100 disabled:opacity-50"
            >
              Leave waitlist
            </button>
          </div>
        ) : seatsLeft <= 0 ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
            <span className="text-sm text-slate-600">
              Ride is currently full (0 seats left).
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={handleJoinWaitlist}
              className="rounded-lg bg-purple-600 px-4 py-2 text-xs font-medium text-white hover:bg-purple-700 disabled:opacity-50"
            >
              {loading ? "Joining..." : "Join Waitlist"}
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleRequestSeat}
            className="mt-3 flex flex-wrap items-center gap-3"
          >
            {(myRequest?.status === "declined" ||
              myRequest?.status === "withdrawn") && (
              <p className="w-full text-xs text-slate-600">
                Previous request status: {myRequest.status}. You can request
                again:
              </p>
            )}
            <label className="text-sm text-slate-700">
              Seats:
              <select
                value={seatsRequested}
                onChange={(e) => setSeatsRequested(e.target.value)}
                className="ml-2 rounded-lg border border-slate-300 p-2 text-sm"
              >
                {Array.from({ length: seatsLeft }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Sending..." : "Request to Join"}
            </button>
          </form>
        )}
      </section>

      <section className="mt-5 rounded-2xl bg-white p-6 shadow-md">
        <h2 className="text-lg font-semibold text-slate-900">
          Confirmed Group Members
        </h2>
        {isConfirmedMember ? (
          <>
            <ul className="mt-3 space-y-2 text-sm">
              {confirmedMembers.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                >
                  <span>
                    <strong className="font-medium text-slate-900">
                      {m.name}
                    </strong>{" "}
                    <span className="text-xs text-slate-500">
                      ({m.role === "host" ? "Host" : `${m.seats} seat`})
                    </span>
                  </span>
                  <span className="text-slate-600">
                    {m.contact ?? "No contact added"}
                  </span>
                </li>
              ))}
            </ul>

            <form
              onSubmit={handleSaveContact}
              className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4"
            >
              <input
                type="text"
                value={contactInput}
                onChange={(e) => setContactInput(e.target.value)}
                placeholder="Your phone / WhatsApp (only visible to confirmed group)"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={savingContact}
                className="rounded-lg border border-indigo-600 px-3 py-2 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
              >
                {savingContact ? "Saving..." : "Save my contact"}
              </button>
            </form>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            Contact details and the group coordination thread are visible only to
            confirmed members of this ride.
          </p>
        )}
      </section>

      <section className="mt-5 rounded-2xl bg-white p-6 shadow-md">
        <h2 className="text-lg font-semibold text-slate-900">
          Group Coordination Thread
        </h2>
        {isConfirmedMember ? (
          <>
            <div className="mt-3 max-h-72 space-y-2.5 overflow-y-auto rounded-xl bg-slate-50 p-3">
              {messages.length === 0 ? (
                <p className="text-center text-sm text-slate-500">
                  No messages yet. Coordinate pickup time or cab details here!
                </p>
              ) : (
                messages.map((msg) => {
                  const mine = msg.senderId === viewerId;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                    >
                      <span className="text-[11px] text-slate-500">
                        {mine ? "You" : msg.senderName}
                        {msg.createdAt && ` · ${formatIst(msg.createdAt)}`}
                      </span>
                      <p
                        className={`mt-0.5 max-w-[85%] rounded-xl px-3 py-2 text-sm ${
                          mine
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-800 shadow-xs"
                        }`}
                      >
                        {msg.body}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            {!isCancelled && (
              <form onSubmit={handleSendMessage} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Write a message to your ride group..."
                  maxLength={1000}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatText.trim()}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {sendingChat ? "Sending..." : "Send"}
                </button>
              </form>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            Locked: only the host and approved riders can read or post messages
            in this thread.
          </p>
        )}
      </section>
    </main>
  );
}
