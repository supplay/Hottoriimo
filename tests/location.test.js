import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptStore, isLive, MAX_AGE } from "../src/location.js";

const now = Date.parse("2026-12-22T02:00:00Z");
const live = { lat: 33.8, lng: 130.9, isOperating: true, updatedAt: new Date(now).toISOString() };
const initial = { store: undefined, history: [] };

test("3分を境に位置を非表示にする", () => {
  assert.equal(MAX_AGE, 180000);
  assert.ok(isLive(live, now + MAX_AGE - 1));
  assert.equal(isLive(live, now + MAX_AGE), false);
});

test("時刻不明、未来の異常値、座標欠損は表示しない", () => {
  for (const invalid of [{updatedAt: null}, {updatedAt: "invalid"},
    {updatedAt: new Date(now + 120000).toISOString()}, {lat: null}, {lng: 181}]) {
    assert.equal(isLive({ ...live, ...invalid }, now), false);
  }
});

test("終了後の履歴を消し、遅れて届いた古い営業情報を無視する", () => {
  const open = acceptStore(initial, live, now);
  assert.equal(open.history.length, 1);
  const closed = acceptStore(open, { ...live, isOperating: false,
    updatedAt: new Date(now + 1000).toISOString() }, now + 1000);
  assert.deepEqual(closed.history, []);
  assert.equal(isLive(closed.store, now + 1000), false);
  assert.equal(acceptStore(closed, live, now + 2000), closed);
});

test("同じ座標でも新たな測位で復帰できる。古い取得結果だけでは復帰しない", () => {
  const later = now + MAX_AGE;
  const stale = acceptStore(initial, live, later);
  assert.deepEqual(stale.history, []);
  const fresh = acceptStore(stale, { ...live, updatedAt: new Date(later).toISOString() }, later);
  assert.ok(isLive(fresh.store, later));
  assert.equal(fresh.history.length, 1);
});
