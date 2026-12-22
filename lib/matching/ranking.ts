import {
  getPickupDistanceMeters,
  MAX_PICKUP_DISTANCE_METERS,
} from "@/lib/campus/pickups";

export type TargetLandmark = {
  id: number;
  name: string;
  lat: number | null;
  lng: number | null;
};

export type RankableRide = {
  id: string;
  hostId: string;
  hostName: string;
  landmarkId: number;
  landmarkName: string;
  landmarkLat: number | null;
  landmarkLng: number | null;
  pickupPoint: string;
  departStart: string;
  departEnd: string;
  seatsTotal: number;
  seatsTaken: number;
  totalFare: number | null;
  status: string;
};

export type SearchCriteria = {
  targetLandmark: TargetLandmark;
  pickupPoint: string;
  departStart: Date;
  departEnd: Date;
};

export type RankingComponentScores = {
  destinationScore: number;
  timeOverlapScore: number;
  pickupDistanceScore: number;
  distanceToTargetKm: number;
  overlapMinutes: number;
  pickupDistanceMeters: number;
};

export type RankedRideResult = {
  ride: RankableRide;
  compatible: boolean;
  incompatibilityReason: string | null;
  totalScore: number;
  scorePercent: number;
  components: RankingComponentScores;
  explanation: string;
};

export const RANKING_WEIGHTS = {
  destination: 0.45,
  timeOverlap: 0.35,
  pickupDistance: 0.2,
} as const;

const MAX_NEARBY_LANDMARK_KM = 20;

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function scoreRide(
  ride: RankableRide,
  criteria: SearchCriteria
): RankedRideResult {
  const { targetLandmark, pickupPoint, departStart, departEnd } = criteria;

  // 1. Destination similarity
  let destinationScore = 0;
  let distanceToTargetKm = 0;

  if (ride.landmarkId === targetLandmark.id) {
    destinationScore = 1;
    distanceToTargetKm = 0;
  } else if (
    ride.landmarkLat != null &&
    ride.landmarkLng != null &&
    targetLandmark.lat != null &&
    targetLandmark.lng != null
  ) {
    distanceToTargetKm = round2(
      haversineKm(
        ride.landmarkLat,
        ride.landmarkLng,
        targetLandmark.lat,
        targetLandmark.lng
      )
    );
    if (distanceToTargetKm <= MAX_NEARBY_LANDMARK_KM) {
      destinationScore = round2(
        Math.max(0.2, 1 - distanceToTargetKm / MAX_NEARBY_LANDMARK_KM)
      );
    }
  } else {
    distanceToTargetKm = 999;
  }

  // 2. Departure window overlap
  const rStart = new Date(ride.departStart).getTime();
  const rEnd = new Date(ride.departEnd).getTime();
  const uStart = departStart.getTime();
  const uEnd = departEnd.getTime();

  const overlapMs = Math.min(rEnd, uEnd) - Math.max(rStart, uStart);
  const overlapMinutes = Math.max(0, Math.round(overlapMs / 60000));

  let timeOverlapScore = 0;
  if (overlapMs > 0) {
    const unionMs = Math.max(rEnd, uEnd) - Math.min(rStart, uStart);
    timeOverlapScore =
      unionMs > 0 ? round2(Math.min(1, Math.max(0.2, overlapMs / unionMs))) : 1;
  }

  // 3. Campus pickup walking distance
  const pickupDistanceMeters = getPickupDistanceMeters(
    pickupPoint,
    ride.pickupPoint
  );
  const pickupDistanceScore = round2(
    Math.max(0, 1 - pickupDistanceMeters / MAX_PICKUP_DISTANCE_METERS)
  );

  // Compatibility checks
  const seatsLeft = ride.seatsTotal - ride.seatsTaken;
  let incompatibilityReason: string | null = null;
  if (ride.status !== "open" || seatsLeft <= 0) {
    incompatibilityReason = "No available seats";
  } else if (destinationScore === 0) {
    incompatibilityReason = `Different destination (${ride.landmarkName}, ${distanceToTargetKm} km from ${targetLandmark.name})`;
  } else if (timeOverlapScore === 0) {
    const gapMinutes = Math.round(Math.abs(overlapMs) / 60000);
    incompatibilityReason = `Incompatible time window (gap of ${gapMinutes} min)`;
  }

  const compatible = incompatibilityReason === null;

  const totalScore = compatible
    ? round2(
        RANKING_WEIGHTS.destination * destinationScore +
          RANKING_WEIGHTS.timeOverlap * timeOverlapScore +
          RANKING_WEIGHTS.pickupDistance * pickupDistanceScore
      )
    : 0;

  const scorePercent = Math.round(totalScore * 100);

  const destLabel =
    destinationScore === 1
      ? `Exact match (${ride.landmarkName})`
      : destinationScore > 0
        ? `Nearby hub (${distanceToTargetKm} km away)`
        : `Different hub (${ride.landmarkName})`;

  const pickupLabel =
    pickupDistanceMeters === 0
      ? `Same pickup (${ride.pickupPoint})`
      : `${pickupDistanceMeters}m from ${pickupPoint} (${ride.pickupPoint})`;

  const explanation = compatible
    ? `${scorePercent}% match — Destination: ${Math.round(destinationScore * 100)}% [${destLabel}], Time overlap: ${Math.round(timeOverlapScore * 100)}% [${overlapMinutes} min], Pickup: ${Math.round(pickupDistanceScore * 100)}% [${pickupLabel}]`
    : `Incompatible — ${incompatibilityReason}`;

  return {
    ride,
    compatible,
    incompatibilityReason,
    totalScore,
    scorePercent,
    components: {
      destinationScore,
      timeOverlapScore,
      pickupDistanceScore,
      distanceToTargetKm,
      overlapMinutes,
      pickupDistanceMeters,
    },
    explanation,
  };
}

export function rankRides(
  candidateRides: RankableRide[],
  criteria: SearchCriteria
) {
  const scored = candidateRides.map((r) => scoreRide(r, criteria));

  const compatible = scored
    .filter((r) => r.compatible)
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return (
        new Date(a.ride.departStart).getTime() -
        new Date(b.ride.departStart).getTime()
      );
    });

  const incompatible = scored.filter((r) => !r.compatible);

  return { compatible, incompatible };
}
