import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { landmarkAliases, landmarks } from "@/db/schema";

export type LandmarkRecord = {
  id: number;
  name: string;
  lat: number | null;
  lng: number | null;
};

export type AliasRecord = {
  landmarkId: number;
  alias: string;
  weight: number;
};

export type MatchCandidate = {
  landmark: LandmarkRecord;
  score: number;
  matchedVia: string;
};

export type LandmarkMatchResult = {
  status: "matched" | "ambiguous" | "none";
  method: "exact_alias" | "ai_embeddings" | "user_confirmed";
  query: string;
  landmark: LandmarkRecord | null;
  candidates: MatchCandidate[];
  reason: string;
};

const LANDMARK_PHRASES: Record<string, string[]> = {
  "Kolkata Airport (NSCBI)": [
    "Kolkata Airport Netaji Subhas Chandra Bose International",
    "boarding a flight at Dum Dum Kolkata",
    "domestic and international flight terminal Kolkata",
  ],
  "Howrah Junction": [
    "Howrah Junction railway station Kolkata",
    "train departing from Howrah terminus",
  ],
  "Sealdah Station": [
    "Sealdah railway station Kolkata",
    "eastern suburban train terminus Sealdah",
  ],
  "Dhanbad Junction": [
    "Dhanbad Junction railway station",
    "nearest train station to IIT ISM campus",
  ],
  "Gomoh Junction": [
    "Gomoh Junction Netaji Subhas Chandra Bose railway station",
    "grand chord line train station Gomoh",
  ],
  "Ranchi Airport (Birsa Munda)": [
    "Ranchi Birsa Munda Airport Jharkhand",
    "flight terminal in Ranchi Jharkhand",
  ],
  "Asansol Junction": [
    "Asansol Junction railway station West Bengal",
    "train station in Asansol",
  ],
  "Bank More (Dhanbad)": [
    "Bank More market commercial area Dhanbad",
    "city shopping bazaar in Dhanbad",
  ],
  "Ozone Galleria Mall (Saraidhela)": [
    "Ozone Galleria shopping mall Saraidhela Dhanbad",
    "multiplex cinema movie theater in Saraidhela",
  ],
  "Prabhatam Grand Mall (Dhanbad)": [
    "Prabhatam Grand shopping mall Dhanbad",
    "food court and cinema hall in Dhanbad",
  ],
};

const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const MIN_EMBEDDING_SIMILARITY = 0.32;
const AMBIGUITY_MARGIN = 0.05;

const globalForEmbeddings = globalThis as unknown as {
  extractorPromise?: Promise<FeatureExtractionPipeline>;
  landmarkVectors?: Map<number, number[][]>;
};

function normalizeQuery(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, " ");
}

function dotProduct(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

async function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!globalForEmbeddings.extractorPromise) {
    globalForEmbeddings.extractorPromise = pipeline(
      "feature-extraction",
      EMBEDDING_MODEL,
      { dtype: "q8" }
    ) as unknown as Promise<FeatureExtractionPipeline>;
  }
  return globalForEmbeddings.extractorPromise;
}

async function embedText(text: string): Promise<number[]> {
  const extractor = await getExtractor();
  const output = await extractor(text, {
    pooling: "mean",
    normalize: true,
  });
  return Array.from(output.data as Float32Array);
}

async function getLandmarkVectors(
  landmarkList: LandmarkRecord[],
  aliasList: AliasRecord[]
): Promise<Map<number, number[][]>> {
  if (
    globalForEmbeddings.landmarkVectors &&
    globalForEmbeddings.landmarkVectors.size === landmarkList.length
  ) {
    return globalForEmbeddings.landmarkVectors;
  }

  const vectors = new Map<number, number[][]>();
  for (const lm of landmarkList) {
    const aliases = aliasList
      .filter((a) => a.landmarkId === lm.id)
      .map((a) => a.alias);
    const phrases = [
      lm.name,
      ...(LANDMARK_PHRASES[lm.name] ?? []),
      ...aliases.filter((a) => a.length >= 4),
    ];
    const phraseVectors: number[][] = [];
    for (const phrase of phrases) {
      phraseVectors.push(await embedText(phrase));
    }
    vectors.set(lm.id, phraseVectors);
  }

  globalForEmbeddings.landmarkVectors = vectors;
  return vectors;
}

export function matchByExactAlias(
  rawQuery: string,
  landmarkList: LandmarkRecord[],
  aliasList: AliasRecord[]
): LandmarkMatchResult {
  const query = normalizeQuery(rawQuery);
  const landmarkMap = new Map(landmarkList.map((l) => [l.id, l]));
  const bestByLandmark = new Map<number, MatchCandidate>();

  for (const lm of landmarkList) {
    if (normalizeQuery(lm.name) === query) {
      bestByLandmark.set(lm.id, {
        landmark: lm,
        score: 1,
        matchedVia: lm.name,
      });
    }
  }

  for (const entry of aliasList) {
    if (normalizeQuery(entry.alias) === query) {
      const lm = landmarkMap.get(entry.landmarkId);
      if (!lm) continue;
      const existing = bestByLandmark.get(lm.id);
      if (!existing || entry.weight > existing.score) {
        bestByLandmark.set(lm.id, {
          landmark: lm,
          score: entry.weight,
          matchedVia: entry.alias,
        });
      }
    }
  }

  const candidates = Array.from(bestByLandmark.values()).sort(
    (a, b) => b.score - a.score
  );

  if (candidates.length === 0) {
    return {
      status: "none",
      method: "exact_alias",
      query: rawQuery,
      landmark: null,
      candidates: [],
      reason: `No exact alias found for "${rawQuery}"`,
    };
  }

  if (candidates.length === 1) {
    return {
      status: "matched",
      method: "exact_alias",
      query: rawQuery,
      landmark: candidates[0].landmark,
      candidates,
      reason: `Exact alias "${candidates[0].matchedVia}" matched ${candidates[0].landmark.name}`,
    };
  }

  return {
    status: "ambiguous",
    method: "exact_alias",
    query: rawQuery,
    landmark: null,
    candidates,
    reason: `"${rawQuery}" matches ${candidates.length} landmarks. Please confirm your destination.`,
  };
}

export async function matchByEmbeddings(
  rawQuery: string,
  landmarkList: LandmarkRecord[],
  aliasList: AliasRecord[]
): Promise<LandmarkMatchResult> {
  const query = normalizeQuery(rawQuery);
  const vectors = await getLandmarkVectors(landmarkList, aliasList);
  const queryVec = await embedText(query);

  const scored: MatchCandidate[] = landmarkList
    .map((lm) => {
      const vecs = vectors.get(lm.id) ?? [];
      let bestSim = 0;
      for (const vec of vecs) {
        const sim = dotProduct(queryVec, vec);
        if (sim > bestSim) bestSim = sim;
      }
      return {
        landmark: lm,
        score: Math.round(bestSim * 1000) / 1000,
        matchedVia: "semantic embedding",
      };
    })
    .sort((a, b) => b.score - a.score);

  const aboveThreshold = scored.filter(
    (c) => c.score >= MIN_EMBEDDING_SIMILARITY
  );

  if (aboveThreshold.length === 0) {
    return {
      status: "none",
      method: "ai_embeddings",
      query: rawQuery,
      landmark: null,
      candidates: scored.slice(0, 3),
      reason: `No semantic match above threshold (${MIN_EMBEDDING_SIMILARITY}) for "${rawQuery}"`,
    };
  }

  const top1 = aboveThreshold[0];
  const top2 = aboveThreshold[1];

  if (top2 && top1.score - top2.score < AMBIGUITY_MARGIN) {
    return {
      status: "ambiguous",
      method: "ai_embeddings",
      query: rawQuery,
      landmark: null,
      candidates: aboveThreshold.slice(0, 3),
      reason: `AI matcher found close candidates for "${rawQuery}" (${top1.landmark.name}: ${top1.score}, ${top2.landmark.name}: ${top2.score}). Please confirm.`,
    };
  }

  return {
    status: "matched",
    method: "ai_embeddings",
    query: rawQuery,
    landmark: top1.landmark,
    candidates: aboveThreshold.slice(0, 3),
    reason: `AI embeddings matched "${rawQuery}" to ${top1.landmark.name} (similarity ${top1.score})`,
  };
}

export async function loadLandmarkCatalog() {
  const [landmarkList, aliasList] = await Promise.all([
    db
      .select({
        id: landmarks.id,
        name: landmarks.name,
        lat: landmarks.lat,
        lng: landmarks.lng,
      })
      .from(landmarks)
      .orderBy(asc(landmarks.id)),
    db
      .select({
        landmarkId: landmarkAliases.landmarkId,
        alias: landmarkAliases.alias,
        weight: landmarkAliases.weight,
      })
      .from(landmarkAliases),
  ]);

  return { landmarkList, aliasList };
}

export async function resolveDestination(
  query: string,
  confirmedLandmarkId?: number
): Promise<LandmarkMatchResult> {
  const { landmarkList, aliasList } = await loadLandmarkCatalog();

  if (confirmedLandmarkId !== undefined) {
    const confirmed = landmarkList.find((l) => l.id === confirmedLandmarkId);
    if (confirmed) {
      return {
        status: "matched",
        method: "user_confirmed",
        query,
        landmark: confirmed,
        candidates: [{ landmark: confirmed, score: 1, matchedVia: "confirmed" }],
        reason: `User confirmed destination: ${confirmed.name}`,
      };
    }
  }

  // Stage 1a: Fast deterministic alias lookup
  const exactResult = matchByExactAlias(query, landmarkList, aliasList);
  if (exactResult.status !== "none") {
    return exactResult;
  }

  // Stage 1b: Local AI embedding fallback for unseen aliases/phrases
  return matchByEmbeddings(query, landmarkList, aliasList);
}
