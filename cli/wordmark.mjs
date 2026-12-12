// Uppercase geometric SINURA wordmark with Muted Ink Violet gradient per letter
// Automatically adapts contrast for Dark and Light terminal themes.
const LETTERS = [
  ["█████", "█    ", "█████", "    █", "█████"], // S
  ["███", " █ ", " █ ", " █ ", "███"],         // I
  ["█   █", "██  █", "█ █ █", "█  ██", "█   █"], // N
  ["█   █", "█   █", "█   █", "█   █", "█████"], // U
  ["████ ", "█   █", "████ ", "█  █ ", "█   █"], // R
  ["█████", "█   █", "█████", "█   █", "█   █"], // A
];

const DARK_GRADIENT = [
  "\x1b[38;2;246;229;238m", // S - #F6E5EE soft mauve highlight
  "\x1b[38;2;230;184;208m", // I - #E6B8D0 dusty rose-mauve
  "\x1b[38;2;212;143;178m", // N - #D48FB2 muted ink violet accent
  "\x1b[38;2;184;107;146m", // U - #B86B92 mid mauve wash
  "\x1b[38;2;136;59;93m",   // R - #883B5D mulberry ink
  "\x1b[38;2;117;46;76m",   // A - #752E4C deep plum ink
];

const LIGHT_GRADIENT = [
  "\x1b[38;2;39;20;26m",    // S - #27141A deep ink pool
  "\x1b[38;2;84;27;46m",    // I - #541B2E dark plum
  "\x1b[38;2;110;36;61m",   // N - #6E243D rich mulberry
  "\x1b[38;2;117;46;76m",   // U - #752E4C muted ink violet core
  "\x1b[38;2;136;59;93m",   // R - #883B5D mid mauve wash
  "\x1b[38;2;155;81;114m",  // A - #9B5172 soft watercolor bleed
];

export const WORDMARK_WIDTH =
  LETTERS.reduce((acc, l) => acc + l[0].length, 0) + (LETTERS.length - 1) * 2;

export function renderWordmark(palette, compact = false) {
  const colors = palette.mode === "light" ? LIGHT_GRADIENT : DARK_GRADIENT;

  if (compact) {
    const chars = "SINURA".split("");
    const colored = palette.enabled
      ? chars.map((ch, i) => `\x1b[1m${colors[i]}${ch}\x1b[0m`).join("")
      : "SINURA";
    return [colored];
  }

  const logoRows = [];
  for (let r = 0; r < 5; r++) {
    const row = LETTERS.map((letter, idx) =>
      palette.enabled ? `${colors[idx]}${letter[r]}\x1b[0m` : letter[r]
    ).join("  ");
    logoRows.push(row);
  }

  const tagline = palette.muted("academic skills · core · structure · latex");
  return [...logoRows, "", tagline];
}
