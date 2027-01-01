// Each person's own colour and wallpaper, remembered on their device in cookies
// so that the page arrives already looking that way.

export const ACCENTS = [
  { id: "orange", label: "Orange", from: "#ee741e", to: "#ffb648" },
  { id: "teal", label: "Teal", from: "#0d9d8d", to: "#5ed3c4" },
  { id: "blue", label: "Blue", from: "#2e90d9", to: "#86ccf7" },
  { id: "green", label: "Green", from: "#319e55", to: "#93d79f" },
  { id: "rose", label: "Rose", from: "#e25880", to: "#ffadc0" },
  { id: "violet", label: "Violet", from: "#8b6ee8", to: "#c9b6ff" },
] as const;

export const WALLS = [
  { id: "classic", label: "Classic" },
  { id: "glow", label: "Glow" },
  { id: "dots", label: "Dots" },
  { id: "plain", label: "Plain" },
] as const;

/** The stored choice if it is one on offer; nothing for the default. */
export const chosen = (list: readonly { id: string }[], value: string | undefined) =>
  list.slice(1).find((x) => x.id === value)?.id;
