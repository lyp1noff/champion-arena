/** Yuko (1 point), waza-ari (2) and ippon (3) counts for one athlete in a bout. */
export type Techniques = { yuko: number; wazaari: number; ippon: number };

export const NO_TECHNIQUES: Techniques = { yuko: 0, wazaari: 0, ippon: 0 };

/** Technique key for a score button value: +1 yuko, +2 waza-ari, +3 ippon. */
export const TECHNIQUE_BY_POINTS = { 1: "yuko", 2: "wazaari", 3: "ippon" } as const;

export function techniquePoints(t: Techniques): number {
  return t.yuko + t.wazaari * 2 + t.ippon * 3;
}

/** Request fields for both athletes, or nothing when the counts do not explain the scores. */
export function techniqueFields(
  t1: Techniques | undefined,
  t2: Techniques | undefined,
  score1: number,
  score2: number,
): Record<string, number> {
  if (!t1 || !t2 || techniquePoints(t1) !== score1 || techniquePoints(t2) !== score2) return {};
  return {
    yuko_athlete1: t1.yuko,
    wazaari_athlete1: t1.wazaari,
    ippon_athlete1: t1.ippon,
    yuko_athlete2: t2.yuko,
    wazaari_athlete2: t2.wazaari,
    ippon_athlete2: t2.ippon,
  };
}
