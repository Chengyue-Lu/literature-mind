import type { MetricMatch } from "../../types/zotero";

export function formatMetric(metric: MetricMatch | null): string {
  return metric ? `${metric.label}: ${metric.value}` : "Local API 中未匹配";
}

export function summarizeFields(fields: string[]): string {
  return [...fields].sort((left, right) => left.localeCompare(right)).join(", ");
}

