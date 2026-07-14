import { expect, test } from "vitest";

import { formatMetric, summarizeFields } from "./formatters.ts";

test("formatMetric keeps the matched Zotero label", () => {
  expect(formatMetric({ label: "SCIIF", value: "9.8" })).toBe("SCIIF: 9.8");
  expect(formatMetric(null)).toBe("Local API 中未匹配");
});

test("summarizeFields is deterministic", () => {
  expect(summarizeFields(["title", "extra", "itemType"])).toBe("extra, itemType, title");
});
