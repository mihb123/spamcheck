export const PARAM_KEYS = ["tab", "status", "q", "footprint", "ip", "page", "per_page", "view", "from", "to", "metric", "day", "dim", "id", "edit", "category"] as const;

export type Params = Partial<Record<(typeof PARAM_KEYS)[number], string>>;
