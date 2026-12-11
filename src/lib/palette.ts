import tokensCss from "@/styles/tokens.css?raw";

export const darkPalette = Object.fromEntries(
  [...(tokensCss.split(".dark")[1] ?? "").matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
) as Record<string, string>;
