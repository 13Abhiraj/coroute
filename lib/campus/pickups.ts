export const CAMPUS_PICKUPS = [
  "Main Gate",
  "Library",
  "Hostel Area",
  "Student Activity Centre",
] as const;

export type CampusPickup = (typeof CAMPUS_PICKUPS)[number];

/**
 * Approximate walking distances (in meters) between approved IIT (ISM) Dhanbad
 * campus pickup points, used by the deterministic ride ranker.
 */
const PICKUP_DISTANCES_METERS: Record<CampusPickup, Record<CampusPickup, number>> = {
  "Main Gate": {
    "Main Gate": 0,
    Library: 450,
    "Student Activity Centre": 600,
    "Hostel Area": 750,
  },
  Library: {
    "Main Gate": 450,
    Library: 0,
    "Student Activity Centre": 250,
    "Hostel Area": 400,
  },
  "Student Activity Centre": {
    "Main Gate": 600,
    Library: 250,
    "Student Activity Centre": 0,
    "Hostel Area": 300,
  },
  "Hostel Area": {
    "Main Gate": 750,
    Library: 400,
    "Student Activity Centre": 300,
    "Hostel Area": 0,
  },
};

export const MAX_PICKUP_DISTANCE_METERS = 1000;

export function getPickupDistanceMeters(a: string, b: string): number {
  if (a === b) return 0;
  const from = PICKUP_DISTANCES_METERS[a as CampusPickup];
  if (!from) return MAX_PICKUP_DISTANCE_METERS;
  return from[b as CampusPickup] ?? MAX_PICKUP_DISTANCE_METERS;
}
