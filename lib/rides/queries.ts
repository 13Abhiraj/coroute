import { and, asc, eq, gte, lte, or } from "drizzle-orm";
import { db } from "@/db";
import {
  landmarks,
  profiles,
  rideMessages,
  rideRequests,
  rides,
} from "@/db/schema";

export type ConfirmedMember = {
  id: string;
  name: string;
  contact: string | null;
  role: "host" | "rider";
  seats: number;
};

export type HostRideRequest = {
  id: string;
  requesterId: string;
  requesterName: string;
  seatsRequested: number;
  status: string;
  createdAt: string | null;
};

export type RideMessageItem = {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string | null;
};

export type RideDetailPayload = {
  ride: {
    id: string;
    hostId: string;
    hostName: string;
    landmarkId: number;
    landmarkName: string;
    pickupPoint: string;
    departStart: string;
    departEnd: string;
    seatsTotal: number;
    seatsTaken: number;
    totalFare: number | null;
    perPersonFare: number | null;
    status: string;
    inviteCode: string | null;
    createdAt: string | null;
  };
  viewerId: string;
  viewerContact: string | null;
  isHost: boolean;
  isConfirmedMember: boolean;
  myRequest: {
    id: string;
    seatsRequested: number;
    status: string;
  } | null;
  hostRequests: HostRideRequest[];
  confirmedMembers: ConfirmedMember[];
  messages: RideMessageItem[];
};

export type UpcomingRideReminder = {
  rideId: string;
  landmarkName: string;
  pickupPoint: string;
  departStart: string;
  startsInLabel: string;
  role: "host" | "rider" | "waitlisted";
  hostName: string;
};

function formatTimeUntil(departIso: string, nowMs: number): string {
  const diffMin = Math.round((new Date(departIso).getTime() - nowMs) / 60_000);
  if (diffMin <= 0) return "departing now";
  if (diffMin < 60) return `in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `in ${hrs}h ${mins}m` : `in ${hrs}h`;
}

export async function getUpcomingRemindersForUser(
  userId: string
): Promise<UpcomingRideReminder[]> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - 30 * 60_000).toISOString();
  const windowEnd = new Date(now.getTime() + 48 * 3600_000).toISOString();

  const hosted = await db
    .select({
      rideId: rides.id,
      landmarkName: landmarks.name,
      pickupPoint: rides.pickupPoint,
      departStart: rides.departStart,
      hostName: profiles.name,
    })
    .from(rides)
    .innerJoin(landmarks, eq(rides.landmarkId, landmarks.id))
    .innerJoin(profiles, eq(rides.hostId, profiles.id))
    .where(
      and(
        eq(rides.hostId, userId),
        eq(rides.status, "open"),
        gte(rides.departStart, windowStart),
        lte(rides.departStart, windowEnd)
      )
    )
    .orderBy(asc(rides.departStart));

  const joined = await db
    .select({
      rideId: rides.id,
      landmarkName: landmarks.name,
      pickupPoint: rides.pickupPoint,
      departStart: rides.departStart,
      hostName: profiles.name,
      requestStatus: rideRequests.status,
    })
    .from(rideRequests)
    .innerJoin(rides, eq(rideRequests.rideId, rides.id))
    .innerJoin(landmarks, eq(rides.landmarkId, landmarks.id))
    .innerJoin(profiles, eq(rides.hostId, profiles.id))
    .where(
      and(
        eq(rideRequests.requesterId, userId),
        or(
          eq(rideRequests.status, "approved"),
          eq(rideRequests.status, "waitlisted")
        ),
        eq(rides.status, "open"),
        gte(rides.departStart, windowStart),
        lte(rides.departStart, windowEnd)
      )
    )
    .orderBy(asc(rides.departStart));

  const nowMs = now.getTime();
  const reminders: UpcomingRideReminder[] = [
    ...hosted.map((h) => ({
      ...h,
      startsInLabel: formatTimeUntil(h.departStart, nowMs),
      role: "host" as const,
    })),
    ...joined.map((j) => ({
      rideId: j.rideId,
      landmarkName: j.landmarkName,
      pickupPoint: j.pickupPoint,
      departStart: j.departStart,
      startsInLabel: formatTimeUntil(j.departStart, nowMs),
      hostName: j.hostName,
      role: (j.requestStatus === "waitlisted" ? "waitlisted" : "rider") as
        | "rider"
        | "waitlisted",
    })),
  ].sort(
    (a, b) =>
      new Date(a.departStart).getTime() - new Date(b.departStart).getTime()
  );

  return reminders;
}

export async function getRideMembership(rideId: string, userId: string) {
  const [ride] = await db
    .select({ id: rides.id, hostId: rides.hostId, status: rides.status })
    .from(rides)
    .where(eq(rides.id, rideId))
    .limit(1);

  if (!ride) return null;

  if (ride.hostId === userId) {
    return { ride, isHost: true, isConfirmedMember: true, myRequest: null };
  }

  const [myRequest] = await db
    .select({
      id: rideRequests.id,
      seatsRequested: rideRequests.seatsRequested,
      status: rideRequests.status,
    })
    .from(rideRequests)
    .where(
      and(
        eq(rideRequests.rideId, ride.id),
        eq(rideRequests.requesterId, userId)
      )
    )
    .limit(1);

  return {
    ride,
    isHost: false,
    isConfirmedMember: myRequest?.status === "approved",
    myRequest: myRequest ?? null,
  };
}

export async function getRideDetailForUser(
  rideId: string,
  userId: string
): Promise<RideDetailPayload | null> {
  const [ride] = await db
    .select({
      id: rides.id,
      hostId: rides.hostId,
      hostName: profiles.name,
      hostContact: profiles.contact,
      landmarkId: rides.landmarkId,
      landmarkName: landmarks.name,
      pickupPoint: rides.pickupPoint,
      departStart: rides.departStart,
      departEnd: rides.departEnd,
      seatsTotal: rides.seatsTotal,
      seatsTaken: rides.seatsTaken,
      totalFare: rides.totalFare,
      status: rides.status,
      inviteCode: rides.inviteCode,
      createdAt: rides.createdAt,
    })
    .from(rides)
    .innerJoin(landmarks, eq(rides.landmarkId, landmarks.id))
    .innerJoin(profiles, eq(rides.hostId, profiles.id))
    .where(eq(rides.id, rideId))
    .limit(1);

  if (!ride) return null;

  const isHost = ride.hostId === userId;

  const [myRequest] = isHost
    ? [null]
    : await db
        .select({
          id: rideRequests.id,
          seatsRequested: rideRequests.seatsRequested,
          status: rideRequests.status,
        })
        .from(rideRequests)
        .where(
          and(
            eq(rideRequests.rideId, ride.id),
            eq(rideRequests.requesterId, userId)
          )
        )
        .limit(1);

  const isConfirmedMember = isHost || myRequest?.status === "approved";

  // Host + confirmed riders share the total fare equally
  const confirmedCount = 1 + ride.seatsTaken;
  const perPersonFare =
    ride.totalFare != null ? Math.ceil(ride.totalFare / confirmedCount) : null;

  const [viewerProfile] = await db
    .select({ contact: profiles.contact })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  let confirmedMembers: ConfirmedMember[] = [];
  let messages: RideMessageItem[] = [];

  if (isConfirmedMember) {
    const approvedRows = await db
      .select({
        id: profiles.id,
        name: profiles.name,
        contact: profiles.contact,
        seats: rideRequests.seatsRequested,
      })
      .from(rideRequests)
      .innerJoin(profiles, eq(rideRequests.requesterId, profiles.id))
      .where(
        and(
          eq(rideRequests.rideId, ride.id),
          eq(rideRequests.status, "approved")
        )
      );

    confirmedMembers = [
      {
        id: ride.hostId,
        name: ride.hostName,
        contact: ride.hostContact,
        role: "host",
        seats: 1,
      },
      ...approvedRows.map((r) => ({ ...r, role: "rider" as const })),
    ];

    messages = await db
      .select({
        id: rideMessages.id,
        senderId: rideMessages.senderId,
        senderName: profiles.name,
        body: rideMessages.body,
        createdAt: rideMessages.createdAt,
      })
      .from(rideMessages)
      .innerJoin(profiles, eq(rideMessages.senderId, profiles.id))
      .where(eq(rideMessages.rideId, ride.id))
      .orderBy(asc(rideMessages.createdAt));
  }

  let hostRequests: HostRideRequest[] = [];
  if (isHost) {
    hostRequests = await db
      .select({
        id: rideRequests.id,
        requesterId: rideRequests.requesterId,
        requesterName: profiles.name,
        seatsRequested: rideRequests.seatsRequested,
        status: rideRequests.status,
        createdAt: rideRequests.createdAt,
      })
      .from(rideRequests)
      .innerJoin(profiles, eq(rideRequests.requesterId, profiles.id))
      .where(eq(rideRequests.rideId, ride.id))
      .orderBy(asc(rideRequests.createdAt));
  }

  return {
    ride: {
      id: ride.id,
      hostId: ride.hostId,
      hostName: ride.hostName,
      landmarkId: ride.landmarkId,
      landmarkName: ride.landmarkName,
      pickupPoint: ride.pickupPoint,
      departStart: ride.departStart,
      departEnd: ride.departEnd,
      seatsTotal: ride.seatsTotal,
      seatsTaken: ride.seatsTaken,
      totalFare: ride.totalFare,
      perPersonFare,
      status: ride.status,
      inviteCode: isConfirmedMember ? ride.inviteCode : null,
      createdAt: ride.createdAt,
    },
    viewerId: userId,
    viewerContact: viewerProfile?.contact ?? null,
    isHost,
    isConfirmedMember,
    myRequest: myRequest ?? null,
    hostRequests,
    confirmedMembers,
    messages,
  };
}
