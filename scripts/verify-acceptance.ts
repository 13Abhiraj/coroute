import assert from "node:assert/strict";
import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "../db";
import {
  profiles,
  rideMessages,
  rideRequests,
  rides,
} from "../db/schema";
import {
  loadLandmarkCatalog,
  matchByEmbeddings,
  matchByExactAlias,
} from "../lib/matching/landmarks";
import { rankRides, type RankableRide } from "../lib/matching/ranking";
import {
  getRideDetailForUser,
  getRideMembership,
} from "../lib/rides/queries";
import {
  decideRideRequest,
  RideRequestError,
} from "../lib/rides/requests";

async function verifyCriterion1() {
  console.log("\n=== CRITERION 1: Exact Alias vs. AI Embeddings + Ranking ===");
  const { landmarkList, aliasList } = await loadLandmarkCatalog();

  const fixtureQueries = [
    { label: "Known exact alias", query: "ccu" },
    { label: "Ambiguous station name", query: "station" },
    { label: "Unseen alias (airport)", query: "flight terminal at dum dum" },
    { label: "Unseen alias (mall)", query: "watch a multiplex cinema" },
  ];

  for (const fx of fixtureQueries) {
    const exact = matchByExactAlias(fx.query, landmarkList, aliasList);
    const ai = await matchByEmbeddings(fx.query, landmarkList, aliasList);
    console.log(
      `Fixture [${fx.label}] "${fx.query}":\n` +
        `  Exact Alias -> status=${exact.status}, top=${exact.landmark?.name ?? (exact.candidates.map((c) => c.landmark.name).join(" | ") || "none")}\n` +
        `  AI Embed    -> status=${ai.status}, top=${ai.landmark?.name ?? ai.candidates[0]?.landmark.name} (score=${ai.candidates[0]?.score ?? 0})`
    );
  }

  const ambiguous = matchByExactAlias("station", landmarkList, aliasList);
  assert.equal(
    ambiguous.status,
    "ambiguous",
    "Expected 'station' to be ambiguous"
  );

  const unseenExact = matchByExactAlias(
    "flight terminal at dum dum",
    landmarkList,
    aliasList
  );
  const unseenAi = await matchByEmbeddings(
    "flight terminal at dum dum",
    landmarkList,
    aliasList
  );
  assert.equal(unseenExact.status, "none", "Unseen alias should miss exact");
  assert.equal(
    unseenAi.status,
    "matched",
    "Unseen alias should match via AI embeddings"
  );
  assert.equal(unseenAi.landmark?.name, "Kolkata Airport (NSCBI)");

  const airport = landmarkList.find(
    (l) => l.name === "Kolkata Airport (NSCBI)"
  )!;
  const baseTime = new Date("2026-12-20T09:00:00+05:30");
  const t = (hoursOffset: number) =>
    new Date(baseTime.getTime() + hoursOffset * 3600_000).toISOString();

  const fixtureRides: RankableRide[] = [
    {
      id: "ride-best",
      hostId: "host-1",
      hostName: "Aarav",
      landmarkId: airport.id,
      landmarkName: airport.name,
      landmarkLat: airport.lat,
      landmarkLng: airport.lng,
      pickupPoint: "Library",
      departStart: t(0),
      departEnd: t(1),
      seatsTotal: 4,
      seatsTaken: 1,
      totalFare: 1200,
      status: "open",
    },
    {
      id: "ride-farther-pickup",
      hostId: "host-2",
      hostName: "Bhavya",
      landmarkId: airport.id,
      landmarkName: airport.name,
      landmarkLat: airport.lat,
      landmarkLng: airport.lng,
      pickupPoint: "Hostel Area",
      departStart: t(0.5),
      departEnd: t(1.5),
      seatsTotal: 3,
      seatsTaken: 0,
      totalFare: 1000,
      status: "open",
    },
    {
      id: "ride-incompatible-time",
      hostId: "host-3",
      hostName: "Chetan",
      landmarkId: airport.id,
      landmarkName: airport.name,
      landmarkLat: airport.lat,
      landmarkLng: airport.lng,
      pickupPoint: "Main Gate",
      departStart: t(4),
      departEnd: t(5),
      seatsTotal: 3,
      seatsTaken: 0,
      totalFare: 1000,
      status: "open",
    },
  ];

  const ranked = rankRides(fixtureRides, {
    targetLandmark: airport,
    pickupPoint: "Main Gate",
    departStart: new Date(t(0)),
    departEnd: new Date(t(1)),
  });

  assert.equal(ranked.compatible.length, 2);
  assert.equal(ranked.incompatible.length, 1);
  assert.equal(ranked.compatible[0].ride.id, "ride-best");
  assert.equal(ranked.incompatible[0].ride.id, "ride-incompatible-time");

  console.log("\nRanked top result explanation:");
  console.log(" ", ranked.compatible[0].explanation);
  console.log("  Components:", ranked.compatible[0].components);
  console.log(
    "Incompatible window result:",
    ranked.incompatible[0].incompatibilityReason
  );
  console.log("PASS: Criterion 1 verified.");
}

async function verifyCriterion2And3() {
  console.log(
    "\n=== CRITERION 2 & 3: Last-Seat Concurrency, Thread Privacy & Fare Split ==="
  );

  const hostId = crypto.randomUUID();
  const riderAId = crypto.randomUUID();
  const riderBId = crypto.randomUUID();
  const tempUserIds = [hostId, riderAId, riderBId];
  let tempRideId: string | null = null;

  try {
    // Create 3 isolated temporary auth users + profiles for clean testing
    for (const [idx, uid] of tempUserIds.entries()) {
      const email = `coroute-test-${uid}@example.com`;
      await db.execute(
        sql`INSERT INTO auth.users (id, email) VALUES (${uid}, ${email})`
      );
      await db.insert(profiles).values({
        id: uid,
        name: `Test User ${idx + 1}`,
        contact: `+91-900000000${idx + 1}`,
      });
    }

    const { landmarkList } = await loadLandmarkCatalog();
    const airport = landmarkList[0];

    const [tempRide] = await db
      .insert(rides)
      .values({
        hostId,
        landmarkId: airport.id,
        pickupPoint: "Main Gate",
        departStart: "2026-12-25T10:00:00+05:30",
        departEnd: "2026-12-25T11:00:00+05:30",
        seatsTotal: 2,
        seatsTaken: 1, // Only 1 seat remaining!
        totalFare: 600,
        status: "open",
      })
      .returning();
    tempRideId = tempRide.id;

    // Before approving anyone new: 1 host + 1 taken seat = 2 -> ₹300
    const [reqA] = await db
      .insert(rideRequests)
      .values({
        rideId: tempRide.id,
        requesterId: riderAId,
        seatsRequested: 1,
        status: "pending",
      })
      .returning();

    const [reqB] = await db
      .insert(rideRequests)
      .values({
        rideId: tempRide.id,
        requesterId: riderBId,
        seatsRequested: 1,
        status: "pending",
      })
      .returning();

    // Wait: set seatsTotal = 2 and seatsTaken = 0? Let's verify exact seat count:
    // Here seatsTotal=2, seatsTaken=1 -> 1 seat left. Two competing 1-seat requests!
    const outcomes = await Promise.allSettled([
      decideRideRequest({
        rideId: tempRide.id,
        requestId: reqA.id,
        hostId,
        decision: "approved",
      }),
      decideRideRequest({
        rideId: tempRide.id,
        requestId: reqB.id,
        hostId,
        decision: "approved",
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter((o) => o.status === "rejected");

    assert.equal(fulfilled.length, 1, "Exactly 1 approval must succeed");
    assert.equal(rejected.length, 1, "Exactly 1 competing approval must fail");

    const rejection = rejected[0] as PromiseRejectedResult;
    assert.ok(rejection.reason instanceof RideRequestError);
    assert.equal(rejection.reason.status, 409);

    const [rideAfter] = await db
      .select()
      .from(rides)
      .where(eq(rides.id, tempRide.id));
    assert.equal(rideAfter.seatsTaken, 2, "seatsTaken must hold at 2 (full)");

    console.log(
      `Concurrent approvals for 1 remaining seat -> 1 succeeded, 1 rejected (${rejection.reason.status}: ${rejection.reason.message}). seatsTaken=${rideAfter.seatsTaken}/${rideAfter.seatsTotal}`
    );
    console.log("PASS: Criterion 2 verified.");

    // Determine winner and loser for Criterion 3
    const winnerId =
      fulfilled[0].status === "fulfilled" &&
      fulfilled[0].value.request.requesterId === riderAId
        ? riderAId
        : riderBId;
    const outsiderId = winnerId === riderAId ? riderBId : riderAId;

    await db.insert(rideMessages).values({
      rideId: tempRide.id,
      senderId: hostId,
      body: "Cab arriving at Main Gate at 10:15 AM!",
    });

    const winnerDetail = await getRideDetailForUser(tempRide.id, winnerId);
    const outsiderDetail = await getRideDetailForUser(tempRide.id, outsiderId);
    const outsiderMembership = await getRideMembership(tempRide.id, outsiderId);

    assert.ok(winnerDetail);
    assert.equal(winnerDetail.isConfirmedMember, true);
    assert.equal(winnerDetail.ride.perPersonFare, 200); // ₹600 / (1 host + 2 seatsTaken) = ₹200
    assert.equal(winnerDetail.messages.length, 1);
    assert.ok(
      winnerDetail.confirmedMembers.some((m) => m.contact === "+91-9000000001")
    );

    assert.ok(outsiderDetail);
    assert.equal(outsiderDetail.isConfirmedMember, false);
    assert.equal(outsiderDetail.messages.length, 0);
    assert.equal(outsiderDetail.confirmedMembers.length, 0);
    assert.equal(outsiderMembership?.isConfirmedMember, false);

    console.log(
      `Confirmed rider sees: perPersonFare=₹${winnerDetail.ride.perPersonFare}, messages=${winnerDetail.messages.length}, contactsVisible=${winnerDetail.confirmedMembers.length}`
    );
    console.log(
      `Unrelated account sees: isConfirmedMember=${outsiderDetail.isConfirmedMember}, messages=${outsiderDetail.messages.length}, contactsVisible=${outsiderDetail.confirmedMembers.length} (API returns 403)`
    );
    console.log("PASS: Criterion 3 verified.");
  } finally {
    if (tempRideId) {
      await db.delete(rides).where(eq(rides.id, tempRideId));
    }
    await db.delete(profiles).where(inArray(profiles.id, tempUserIds));
    await db.execute(
      sql`DELETE FROM auth.users WHERE id IN (${sql.join(
        tempUserIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    );
  }
}

async function main() {
  await verifyCriterion1();
  await verifyCriterion2And3();
  console.log("\nALL 3 ACCEPTANCE CRITERIA PASSED!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
