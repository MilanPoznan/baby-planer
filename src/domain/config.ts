/**
 * Tunable numbers of the business rules live here, in one place (BUSINESS_LOGIC
 * intro). Values marked "needs review" wait for a pediatrician/nutritionist.
 */
export interface DomainConfig {
  /** A recipe is tagged `quick` when prepMinutes <= this. (BUSINESS_LOGIC §2) */
  quickMaxPrepMinutes: number;
  /**
   * A recipe is `iron_rich` with at least `minStrong` strong sources, or at
   * least `minModerate` distinct moderate sources. (§5.2, needs review)
   */
  ironRich: { minStrong: number; minModerate: number };
}

export const DEFAULT_CONFIG: DomainConfig = {
  quickMaxPrepMinutes: 15,
  ironRich: { minStrong: 1, minModerate: 2 },
};
