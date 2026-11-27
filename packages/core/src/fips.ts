/** Basic FIPS helpers. The full name→FIPS crosswalk lives in /pipeline (Phase 2+). */
export const isCountyFips = (s: string) => /^\d{5}$/.test(s);
export const stateFipsOf = (countyFips: string) => countyFips.slice(0, 2);
