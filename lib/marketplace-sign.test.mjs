import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { signShopee, signTikTok } from "./marketplace-sign.ts";

const hmac = (k, t) => createHmac("sha256", k).update(t).digest("hex");

test("shopee: urutan base string", () => {
  assert.equal(signShopee("key", "1", "/api/x", 100), hmac("key", "1/api/x100"));
  assert.equal(signShopee("key", "1", "/api/x", 100, "tok", "9"), hmac("key", "1/api/x100tok9"));
});

test("tiktok: parameter terurut, sign & access_token diabaikan", () => {
  const q = { timestamp: "100", app_key: "a", sign: "x", access_token: "y" };
  assert.equal(signTikTok("s", "/p", q, '{"n":1}'), hmac("s", 's/papp_keyatimestamp100{"n":1}s'));
});
