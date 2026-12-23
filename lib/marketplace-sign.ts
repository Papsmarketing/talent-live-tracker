import { createHmac } from "node:crypto";

const hmac = (key: string, text: string) => createHmac("sha256", key).update(text).digest("hex");

/** Shopee v2: partner_id + path + timestamp, ditambah access_token + shop_id untuk API toko. */
export function signShopee(partnerKey: string, partnerId: string, path: string, timestamp: number, accessToken = "", shopId = "") {
  return hmac(partnerKey, `${partnerId}${path}${timestamp}${accessToken}${shopId}`);
}

/** TikTok Shop: secret + path + (parameter terurut, tanpa sign & access_token) + body + secret. */
export function signTikTok(secret: string, path: string, query: Record<string, string>, body = "") {
  const params = Object.keys(query)
    .filter((k) => k !== "sign" && k !== "access_token")
    .sort()
    .map((k) => k + query[k])
    .join("");
  return hmac(secret, `${secret}${path}${params}${body}${secret}`);
}
