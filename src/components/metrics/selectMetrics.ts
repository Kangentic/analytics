// Keeps the metrics a board panel chose, in the bar's own order. With no choice, or a choice that
// matches none of the bar's metrics, every metric is shown, as before the choice existed.
export function selectMetrics<T extends { id: string }>(metrics: T[], selected?: string[]): T[] {
  if (!selected?.length) {
    return metrics;
  }

  const chosen = metrics.filter(({ id }) => selected.includes(id));

  return chosen.length ? chosen : metrics;
}

// Stores a choice in the options' order. Choosing all of them, or none, stores nothing, so the
// panel keeps showing every metric, including any a later version adds.
export function normalizeMetricsSelection(
  selected: string[],
  optionIds: string[],
): string[] | undefined {
  const chosen = optionIds.filter(id => selected.includes(id));

  if (chosen.length === 0 || chosen.length === optionIds.length) {
    return undefined;
  }

  return chosen;
}
