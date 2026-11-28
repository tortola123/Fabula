// Names, colours and small helpers shared by the Figma-style screens (library, top bar, timeline).

import type { BoardType } from "../../lib/types";

export const TYPE_ORDER: BoardType[] = ["storyboard", "map", "steps", "flow", "vision"];

// The Figma bar only has four views; "vision" is an extra type this app has.
export const BAR_TYPES: BoardType[] = ["storyboard", "map", "steps", "flow"];

export const TYPE_LABEL: Record<BoardType, string> = {
  storyboard: "Storyboard",
  map: "Problem Map",
  steps: "Steps",
  flow: "Flow",
  vision: "Vision",
};

// CSS class suffix: fb-tone-pink, fb-tone-mint, ... (colours live in figma-ui.css)
export const TYPE_TONE: Record<BoardType, "pink" | "mint" | "sky" | "butter" | "lilac"> = {
  storyboard: "pink",
  map: "mint",
  steps: "sky",
  flow: "butter",
  vision: "lilac",
};

// "10:38 AM" for today, "Nov 27" otherwise.
export function shortTime(t: number) {
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
}
