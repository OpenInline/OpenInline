import type { StopReason } from "./fim";

export const special =
  /<\|(?:fim_\w+|cursor|file_sep|endoftext|im_end)\|>|<fim_\w+>|<\[(?:fim-(?:prefix|middle|suffix)|(?:begin|end)▁of▁sentence)\]>|<\/s>/;
export const outputLimit = 4096;

export function clipOutput(text: string) {
  return text.slice(0, outputLimit).replace(/[\uD800-\uDBFF]$/, "");
}

export function boundedOutput(raw: string): { text: string; reason?: StopReason } {
  const marker = special.exec(raw);
  if (marker && marker.index <= outputLimit) {
    // A cursor placeholder can appear inside an unfinished body.
    const text = marker[0] === "<|cursor|>" ? "" : raw.slice(0, marker.index);
    return { text, reason: "marker" };
  }
  if (raw.length <= outputLimit) return { text: raw };
  return { text: clipOutput(raw), reason: "limit" };
}
