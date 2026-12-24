import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (file) => readFile(new URL(file, import.meta.url), "utf8");

test("customer widget history polling preserves the reader's position", async () => {
  const runtime = await read("../src/assets/misma-widget-runtime.js");
  const start = runtime.indexOf("function refreshHistory(){");
  const end = runtime.indexOf("function recognitionConstructor()", start);
  assert.ok(start >= 0 && end > start, "refreshHistory should exist");
  const refresh = runtime.slice(start, end);

  assert.doesNotMatch(refresh, /messages\.innerHTML\s*=/);
  assert.match(refresh, /querySelectorAll\("\.bubble\[data-message-id\]"\)/);
  assert.match(refresh, /messages\.appendChild\(node\)/);
  assert.match(refresh, /if\(changed&&follow\)scrollMessagesToBottom\(\)/);
  assert.match(runtime, /function isNearMessageBottom\(\)/);
  assert.match(runtime, /function createBubbleNode\(text,kind,messageId\)/);
  assert.match(runtime, /data\.userMessageId/);
  assert.match(runtime, /data\.aiMessageId/);
});

test("customer product recommendations use requested counts and a single horizontal carousel", async () => {
  const runtime = await read("../src/assets/misma-widget-runtime.js");
  const edge = await read("../supabase/functions/misma-widget/index.ts");

  assert.match(runtime, /misma-recommendations-track/);
  assert.match(runtime, /flex-flow:row nowrap/);
  assert.match(runtime, /items\.forEach\(function\(item\)/);
  assert.doesNotMatch(runtime, /items\.slice\(0,3\)/);
  assert.match(runtime, /Price on request/);
  assert.match(runtime, /addFact\("Condition"/);
  assert.match(edge, /function requestedProductCount\(message: string\): number/);
  assert.match(edge, /\.slice\(0, requestedCount\)/);
  assert.match(edge, /function parseProductBudget\(message: string\): ParsedProductPrice \| null/);
  assert.match(edge, /function extractRecommendationFacts\(/);
  assert.match(edge, /function isSafeRecommendationImage\(/);
  assert.match(edge, /source_verified", true/);
  assert.match(edge, /PRODUCT DISCOVERY:/);
  assert.match(edge, /Never print a CARDS line/);
});

test("vehicle structured data retains verified product attributes", async () => {
  const edge = await read("../supabase/functions/misma-widget/index.ts");
  assert.match(edge, /Brand: " \+ brand/);
  assert.match(edge, /Model: " \+ model/);
  assert.match(edge, /Year: " \+ year/);
  assert.match(edge, /Condition: " \+ condition/);
});

test("generic product discovery queries retain verified first-party matches", async () => {
  const edge = await read("../supabase/functions/misma-widget/index.ts");
  const start = edge.indexOf("async function findWebsiteRecommendations(");
  const end = edge.indexOf("\\nfunction detectWebsitePlatform", start);
  assert.ok(start >= 0 && end > start, "findWebsiteRecommendations should exist");
  const finder = edge.slice(start, end);

  assert.ok(finder.includes("if (!terms.length && !browseIntent) return [];"));
  assert.ok(finder.includes("preferredTypes.has(item.type)"));
  assert.ok(finder.includes("item.score > 0 || browseIntent"));
  assert.ok(finder.includes('.eq("source_verified", true)'));
  assert.ok(finder.includes('.eq("website_id", websiteId)'));
  assert.ok(finder.includes(".limit(300)"));
});