import assert from "node:assert/strict";
import test from "node:test";

import { formatMetric, summarizeFields } from "./formatters.ts";

test("formatMetric keeps the matched Zotero label", () => {
  assert.equal(formatMetric({ label: "SCIIF", value: "9.8" }), "SCIIF: 9.8");
  assert.equal(formatMetric(null), "Local API 中未匹配");
});

test("summarizeFields is deterministic", () => {
  assert.equal(summarizeFields(["title", "extra", "itemType"]), "extra, itemType, title");
});

