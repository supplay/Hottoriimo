import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_AGE } from "../src/location.js";
import { expireStore } from "../infrastructure/amplify/expire/store.mjs";

test("期限切れの更新条件と座標消去を同一リクエストに含める", async () => {
  const now = Date.parse("2026-12-22T00:10:00Z");
  let request;
  assert.equal(await expireStore(input => { request = input; }, "Store", now), true);
  assert.equal(request.Key.id.S, "KEI-VAN-001");
  assert.equal(Date.parse(request.ExpressionAttributeValues[":cutoff"].S), now - MAX_AGE);
  assert.match(request.ConditionExpression, /#at <= :cutoff AND #open = :yes/);
  assert.match(request.ConditionExpression, /OR \(#open = :no AND/);
  assert.match(request.UpdateExpression, /REMOVE #lat, #lng/);
  assert.equal(request.ExpressionAttributeValues[":no"].BOOL, false);
});

test("条件不一致は更新せず、通信エラーは再試行のため呼び出し元に返す", async () => {
  const skip = () => { throw Object.assign(new Error(), { name: "ConditionalCheckFailedException" }); };
  assert.equal(await expireStore(skip, "Store", Date.now()), false);
  await assert.rejects(expireStore(() => { throw new Error("offline"); }, "Store", Date.now()), /offline/);
});