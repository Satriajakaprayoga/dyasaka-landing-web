import test from "node:test";
import assert from "node:assert/strict";
import {
  SOCIAL_PLATFORM_LABELS,
  resolveSocialEmbed,
  validateSocialEmbed,
} from "./social-embed.ts";

test("YouTube video URLs resolve to an embeddable player", () => {
  const cases = [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?si=abc",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
  ];
  for (const url of cases) {
    assert.deepEqual(resolveSocialEmbed("youtube", url), {
      provider: "youtube",
      src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      layout: "video",
    });
  }
});

test("YouTube channels/playlists are link-only", () => {
  const cases = [
    "https://www.youtube.com/@dyasaka",
    "https://www.youtube.com/channel/UCabc123",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/watch?v=",
  ];
  for (const url of cases) {
    assert.equal(resolveSocialEmbed("youtube", url), null);
  }
});

test("Instagram posts and reels embed; profiles do not", () => {
  assert.deepEqual(
    resolveSocialEmbed("instagram", "https://www.instagram.com/p/CabcDEF123/"),
    {
      provider: "instagram",
      src: "https://www.instagram.com/p/CabcDEF123/embed",
      layout: "post",
    },
  );
  assert.deepEqual(
    resolveSocialEmbed("instagram", "https://instagram.com/reel/CabcDEF123/?igsh=1"),
    {
      provider: "instagram",
      src: "https://www.instagram.com/reel/CabcDEF123/embed",
      layout: "portrait",
    },
  );
  assert.deepEqual(
    resolveSocialEmbed("instagram", "https://www.instagram.com/reels/CabcDEF123/"),
    {
      provider: "instagram",
      src: "https://www.instagram.com/reel/CabcDEF123/embed",
      layout: "portrait",
    },
  );
  assert.equal(
    resolveSocialEmbed("instagram", "https://www.instagram.com/dyasaka/"),
    null,
  );
});

test("TikTok video URLs embed; profiles and short links do not", () => {
  assert.deepEqual(
    resolveSocialEmbed("tiktok", "https://www.tiktok.com/@dyasaka/video/7401234567890123456"),
    {
      provider: "tiktok",
      src: "https://www.tiktok.com/embed/v2/7401234567890123456",
      layout: "portrait",
    },
  );
  assert.equal(
    resolveSocialEmbed("tiktok", "https://www.tiktok.com/@dyasaka"),
    null,
  );
  assert.equal(resolveSocialEmbed("tiktok", "https://vm.tiktok.com/ZMabc123/"), null);
});

test("Facebook video URLs embed through the video plugin; pages do not", () => {
  const embedded = (url: string) => {
    const out = resolveSocialEmbed("facebook", url);
    if (!out) return null;
    const href = new URL(out.src).searchParams.get("href");
    return { provider: out.provider, layout: out.layout, href };
  };

  assert.deepEqual(embedded("https://www.facebook.com/dyasaka/videos/1234567890/"), {
    provider: "facebook",
    layout: "video",
    href: "https://www.facebook.com/dyasaka/videos/1234567890",
  });
  assert.deepEqual(
    embedded("https://www.facebook.com/watch/?v=1234567890&t=5s"),
    {
      provider: "facebook",
      layout: "video",
      href: "https://www.facebook.com/watch?v=1234567890",
    },
  );
  assert.ok(embedded("https://www.facebook.com/reel/1234567890"));
  assert.equal(embedded("https://www.facebook.com/dyasaka"), null);
  assert.equal(embedded("https://fb.watch/abc123/"), null);
});

test("unknown platforms and invalid URLs are link-only", () => {
  assert.equal(resolveSocialEmbed("x", "https://x.com/dyasaka/status/1"), null);
  assert.equal(resolveSocialEmbed("youtube", "bukan url"), null);
  assert.equal(resolveSocialEmbed("youtube", "javascript:alert(1)"), null);
  assert.equal(resolveSocialEmbed("instagram", ""), null);
});

test("platform matching is case-insensitive and trims whitespace", () => {
  assert.deepEqual(resolveSocialEmbed("  YouTube ", "https://youtu.be/dQw4w9WgXcQ"), {
    provider: "youtube",
    src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    layout: "video",
  });
});

test("admin validation accepts only embeddable URLs for the chosen platform", () => {
  const youtube = validateSocialEmbed(
    "youtube",
    " https://www.youtube.com/watch?v=dQw4w9WgXcQ ",
  );
  assert.equal(youtube.ok, true);
  assert.deepEqual(youtube.ok && youtube.embed, {
    provider: "youtube",
    src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    layout: "video",
  });

  const tiktok = validateSocialEmbed(
    "tiktok",
    "https://www.tiktok.com/@dyasaka/video/7401234567890123456",
  );
  assert.equal(tiktok.ok, true);
});

test("admin validation explains why a non-embeddable URL is rejected", () => {
  const errorOf = (platform: string, url: string) => {
    const result = validateSocialEmbed(platform, url);
    assert.equal(result.ok, false);
    return result.ok === false ? result.error : "";
  };

  // Valid platform URL, but only a channel/profile → link-only.
  assert.match(
    errorOf("youtube", "https://www.youtube.com/@dyasaka"),
    /link video/,
  );
  assert.match(
    errorOf("instagram", "https://www.instagram.com/dyasaka/"),
    /postingan\/reel/,
  );
  // Short links need a network hop, so they cannot be embedded offline.
  assert.match(
    errorOf("tiktok", "https://vm.tiktok.com/ZMabc123/"),
    /vm\.tiktok\.com/,
  );
  assert.match(errorOf("facebook", "https://fb.watch/abc123/"), /fb\.watch/);
  assert.match(
    errorOf("facebook", "https://www.facebook.com/dyasaka"),
    /link video/,
  );
});

test("admin validation catches a URL from a different platform", () => {
  const result = validateSocialEmbed(
    "youtube",
    "https://www.instagram.com/reel/DgOHkzcTMkC/",
  );
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.error : "", /bukan link YouTube/);

  const unknown = validateSocialEmbed("twitter", "https://x.com/dyasaka/status/1");
  assert.equal(unknown.ok, false);
  assert.match(unknown.ok === false ? unknown.error : "", /belum didukung/);
});

test("admin validation rejects empty and non-http URLs", () => {
  assert.match(
    validateSocialEmbed("youtube", "   ").ok === false
      ? (validateSocialEmbed("youtube", "   ") as { error: string }).error
      : "",
    /tidak boleh kosong/,
  );
  const invalid = validateSocialEmbed("youtube", "youtube.com/watch?v=abc");
  assert.equal(invalid.ok, false);
  assert.match(invalid.ok === false ? invalid.error : "", /http/);

  assert.equal(SOCIAL_PLATFORM_LABELS.tiktok, "TikTok");
});
