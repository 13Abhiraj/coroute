import { and, asc, eq } from "drizzle-orm";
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
