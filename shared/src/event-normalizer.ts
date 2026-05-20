import type { RawEvent } from "./models.js";

export interface NormalizationContext {
  archivedMatterIds: Set<string>;
}

export interface NormalizedEvent extends Omit<RawEvent, "matterId" | "windowTitleHash" | "hadInputInActiveWindow" | "activityPolicyVersion"> {
  matterId: string | null;
  windowTitleHash: string | null;
  hadInputInActiveWindow: boolean;
  activityPolicyVersion: string;
}

export function normalizeEvent(raw: RawEvent, context: NormalizationContext): NormalizedEvent {
  return {
    ...raw,
    matterId:
      raw.matterId !== null && context.archivedMatterIds.has(raw.matterId)
        ? null
        : raw.matterId,
    windowTitleHash: raw.windowTitleHash ?? null,
    hadInputInActiveWindow: raw.hadInputInActiveWindow ?? raw.hadInput,
    activityPolicyVersion: raw.activityPolicyVersion ?? "default",
  };
}
