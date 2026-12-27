export interface Cut {
  start: number;
  end: number;
}

/** Up to six four-second moments spread evenly over the clip, as on the site. */
export const planMontage = (duration: number): Cut[] => {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const count = Math.min(6, Math.max(1, Math.floor(duration / 4)));
  const part = duration / count;
  const length = Math.min(4, part * 0.75);
  return Array.from({ length: count }, (_, index) => {
    const start = index * part + (part - length) / 2;
    return { start, end: start + length };
  });
};
