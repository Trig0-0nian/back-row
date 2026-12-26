/** Reads as light until a seat is in earshot, then turns solid. Percent of ink. */
export function seatTone(words: number, inEarshot: boolean): number {
  return inEarshot ? 86 + Math.max(0, words - 0.8) * 70 : 4 + Math.max(0, Math.min(1, (words - 0.35) / 0.6)) * 38;
}
