import test from "node:test";
import assert from "node:assert/strict";
import {
  chooseAttribution,
  parseAttribution,
  sourceLabel,
  type Attribution,
} from "./attribution.ts";

test("UTM source wins over the referrer", () => {
  assert.deepEqual(
    parseAttribution(
      "?utm_source=instagram&utm_campaign=promo-12",
      "https://www.facebook.com/some-post",
    ),
    { source: "instagram", utm_campaign: "promo-12" },
  );
});

test("UTM aliases map to their channel", () => {
  assert.equal(parseAttribution("?utm_source=ig", "").source, "instagram");
  assert.equal(parseAttribution("?utm_source=fb", "").source, "facebook");
  assert.equal(parseAttribution("?utm_source=wa", "").source, "whatsapp");
});

test("an unknown UTM source becomes other", () => {
  assert.deepEqual(parseAttribution("?utm_source=newsletter", ""), {
    source: "other",
    utm_campaign: null,
  });
});

test("referrer hosts map to known channels", () => {
  assert.equal(
    parseAttribution("", "https://www.instagram.com/p/abc").source,
    "instagram",
  );
  assert.equal(
    parseAttribution("", "https://m.facebook.com/story").source,
    "facebook",
  );
  assert.equal(
    parseAttribution("", "https://vm.tiktok.com/abc").source,
    "tiktok",
  );
  assert.equal(parseAttribution("", "https://wa.me/62812").source, "whatsapp");
});

test("an unknown external referrer is referral", () => {
  assert.equal(
    parseAttribution("", "https://example.com/article").source,
    "referral",
  );
});

test("same-site or empty referrer is direct", () => {
  const sameSite = parseAttribution(
    "",
    "https://www.dyasaka.com/catalog",
    "dyasaka.com",
  );
  assert.equal(sameSite.source, "direct");
  assert.equal(parseAttribution("", "").source, "direct");
});

test("campaign is trimmed and clamped to 100 characters", () => {
  assert.equal(
    parseAttribution("?utm_campaign=%20promo%20", "").utm_campaign,
    "promo",
  );
  const longCampaign = parseAttribution(
    `?utm_campaign=${"x".repeat(120)}`,
    "",
  ).utm_campaign;
  assert.equal(longCampaign?.length, 100);
});

test("first meaningful touch keeps a real channel", () => {
  const direct: Attribution = { source: "direct", utm_campaign: null };
  const instagram: Attribution = {
    source: "instagram",
    utm_campaign: "promo",
  };
  const other: Attribution = { source: "other", utm_campaign: "newsletter" };

  assert.deepEqual(chooseAttribution(null, direct), direct);
  assert.deepEqual(chooseAttribution(direct, instagram), instagram);
  assert.deepEqual(chooseAttribution(instagram, direct), instagram);
  assert.deepEqual(chooseAttribution(other, instagram), other);
});

test("sourceLabel never guesses an unknown source", () => {
  assert.equal(sourceLabel(null), "Tidak diketahui");
  assert.equal(sourceLabel("not-a-source"), "Tidak diketahui");
  assert.equal(sourceLabel("direct"), "Direct");
});
