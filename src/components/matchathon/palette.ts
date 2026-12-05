// Categorical colours for skill communities and teams. Repeats after 12.
export const PALETTE = [
  "#2f6fd0",
  "#e8743b",
  "#19a979",
  "#d64e8a",
  "#8f6fd8",
  "#c9a227",
  "#2aa3b8",
  "#c2453d",
  "#5b8c3a",
  "#9c6b4e",
  "#4a5fa8",
  "#b05fb0",
];

export const colorAt = (i: number) =>
  PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length]!;
export const UNASSIGNED = "#9aa3b2";
