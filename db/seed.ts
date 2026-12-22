import { db } from "./index";
import { landmarkAliases, landmarks } from "./schema";

const LANDMARK_SEED: Array<{ name: string; lat: number; lng: number }> = [
  { name: "Kolkata Airport (NSCBI)", lat: 22.6547, lng: 88.4467 },
  { name: "Howrah Junction", lat: 22.5839, lng: 88.3426 },
  { name: "Sealdah Station", lat: 22.5679, lng: 88.3704 },
  { name: "Dhanbad Junction", lat: 23.7957, lng: 86.4304 },
  { name: "Gomoh Junction", lat: 23.8687, lng: 86.1528 },
  { name: "Ranchi Airport (Birsa Munda)", lat: 23.3143, lng: 85.3217 },
  { name: "Asansol Junction", lat: 23.6913, lng: 86.9747 },
  { name: "Bank More (Dhanbad)", lat: 23.7905, lng: 86.4256 },
  { name: "Ozone Galleria Mall (Saraidhela)", lat: 23.8211, lng: 86.4622 },
  { name: "Prabhatam Grand Mall (Dhanbad)", lat: 23.8165, lng: 86.453 },
];

const ALIAS_SEED: Record<string, Array<{ alias: string; weight: number }>> = {
  "Kolkata Airport (NSCBI)": [
    { alias: "kolkata airport", weight: 1.0 },
    { alias: "nscbi", weight: 1.0 },
    { alias: "ccu", weight: 1.0 },
    { alias: "dumdum", weight: 0.95 },
    { alias: "dum dum", weight: 0.95 },
    { alias: "airport", weight: 0.7 },
    { alias: "kolkata", weight: 0.6 },
  ],
  "Howrah Junction": [
    { alias: "howrah junction", weight: 1.0 },
    { alias: "howrah", weight: 1.0 },
    { alias: "hwh", weight: 1.0 },
    { alias: "kolkata", weight: 0.6 },
    { alias: "station", weight: 0.6 },
    { alias: "railway station", weight: 0.6 },
    { alias: "kolkata station", weight: 0.7 },
  ],
  "Sealdah Station": [
    { alias: "sealdah station", weight: 1.0 },
    { alias: "sealdah", weight: 1.0 },
    { alias: "sdah", weight: 1.0 },
    { alias: "kolkata", weight: 0.6 },
    { alias: "station", weight: 0.6 },
    { alias: "railway station", weight: 0.6 },
    { alias: "kolkata station", weight: 0.7 },
  ],
  "Dhanbad Junction": [
    { alias: "dhanbad junction", weight: 1.0 },
    { alias: "dhanbad", weight: 1.0 },
    { alias: "dhn", weight: 1.0 },
    { alias: "dhanbad station", weight: 1.0 },
    { alias: "station", weight: 0.65 },
    { alias: "railway station", weight: 0.65 },
    { alias: "junction", weight: 0.6 },
  ],
  "Gomoh Junction": [
    { alias: "gomoh junction", weight: 1.0 },
    { alias: "gomoh", weight: 1.0 },
    { alias: "gmo", weight: 1.0 },
    { alias: "netaji subhas chandra bose gomoh", weight: 1.0 },
    { alias: "station", weight: 0.5 },
    { alias: "junction", weight: 0.6 },
  ],
  "Ranchi Airport (Birsa Munda)": [
    { alias: "ranchi airport", weight: 1.0 },
    { alias: "birsa munda airport", weight: 1.0 },
    { alias: "ixr", weight: 1.0 },
    { alias: "ranchi", weight: 0.95 },
    { alias: "airport", weight: 0.65 },
  ],
  "Asansol Junction": [
    { alias: "asansol junction", weight: 1.0 },
    { alias: "asansol", weight: 1.0 },
    { alias: "asn", weight: 1.0 },
    { alias: "station", weight: 0.55 },
    { alias: "junction", weight: 0.6 },
  ],
  "Bank More (Dhanbad)": [
    { alias: "bank more", weight: 1.0 },
    { alias: "bankmore", weight: 1.0 },
    { alias: "dhanbad market", weight: 0.9 },
  ],
  "Ozone Galleria Mall (Saraidhela)": [
    { alias: "ozone galleria", weight: 1.0 },
    { alias: "ozone", weight: 1.0 },
    { alias: "ozone mall", weight: 1.0 },
    { alias: "saraidhela mall", weight: 0.95 },
    { alias: "mall", weight: 0.7 },
    { alias: "movie", weight: 0.6 },
  ],
  "Prabhatam Grand Mall (Dhanbad)": [
    { alias: "prabhatam", weight: 1.0 },
    { alias: "prabhatam mall", weight: 1.0 },
    { alias: "prabhatam grand", weight: 1.0 },
    { alias: "mall", weight: 0.7 },
    { alias: "movie", weight: 0.6 },
  ],
};

async function main() {
  await db.insert(landmarks).values(LANDMARK_SEED).onConflictDoNothing();

  const existingLandmarks = await db.select().from(landmarks);
  const byName = new Map(existingLandmarks.map((l) => [l.name, l.id]));

  const rows: Array<{ landmarkId: number; alias: string; weight: number }> = [];

  for (const [landmarkName, aliases] of Object.entries(ALIAS_SEED)) {
    const landmarkId = byName.get(landmarkName);
    if (!landmarkId) {
      console.warn(`Skipping "${landmarkName}" (not found in landmarks table)`);
      continue;
    }
    for (const entry of aliases) {
      rows.push({
        landmarkId,
        alias: entry.alias.toLowerCase().trim(),
        weight: entry.weight,
      });
    }
  }

  if (rows.length > 0) {
    await db.insert(landmarkAliases).values(rows).onConflictDoNothing();
  }

  console.log(
    `Ensured ${LANDMARK_SEED.length} landmarks and seeded ${rows.length} alias entries (skipping duplicates).`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
