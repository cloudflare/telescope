const introductoryProEnds = Date.parse('2027-04-01T00:00:00-04:00');

/** Public plan metadata shared by CBT and corporate page adapters. */
export function cbtPlansData(now = Date.now()): { introductoryProEnds: number | null } {
  return { introductoryProEnds: now < introductoryProEnds ? introductoryProEnds : null };
}
