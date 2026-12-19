import { db } from "./index";
import { landmarkAliases, landmarks } from "./schema";

const ALIAS_SEED: Record<string, Array<{ alias: string; weight: number }>> = {
  "Kolkata Airport (NSCBI)": [
    { alias: "kolkata airport", weight: 1.0 },
    { alias: "nscbi", weight: 1.0 },
    { alias: "ccu", weight: 1.0 },
    { alias: "dumdum", weight: 0.95 },
    { alias: "dum dum", weight: 0.95 },
    { alias: "airport", weight: 0.95 },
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
};

async function main() {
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

  console.log(`Seeded ${rows.length} landmark alias entries (skipping duplicates).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
