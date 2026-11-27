/**
 * Inline playback for product social links.
 *
 * Only *media* URLs can be embedded — a channel or profile page cannot. So a
 * YouTube watch/shorts link plays in an iframe while a channel link stays a
 * plain link; same idea for Instagram posts, TikTok videos and Facebook
 * videos. Anything unrecognised returns null and the page renders a link only.
 */

/** Human-readable platform names, shared by the admin form and the page. */
export const SOCIAL_PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
};

export type SocialEmbed = {
  provider: "youtube" | "instagram" | "tiktok" | "facebook";
  /** URL to put in the iframe `src`. */
  src: string;
  /** Shape of the media, used for a responsive wrapper (no fixed heights). */
  layout: "video" | "portrait" | "post";
};

function parseUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/** YouTube ids are 11 chars; accept a small range to tolerate edge cases. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;

function youtubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase();

  if (host === "youtu.be" || host === "www.youtu.be") {
    const id = url.pathname.slice(1).split("/")[0];
    return YOUTUBE_ID.test(id) ? id : null;
  }

  if (!YOUTUBE_HOSTS.has(host)) return null;

  const fromQuery = url.searchParams.get("v");
  if (fromQuery) return YOUTUBE_ID.test(fromQuery) ? fromQuery : null;

  const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
  const id = match?.[1] ?? "";
  return YOUTUBE_ID.test(id) ? id : null;
}

const INSTAGRAM_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
]);

function instagramEmbed(url: URL): Pick<SocialEmbed, "src" | "layout"> | null {
  if (!INSTAGRAM_HOSTS.has(url.hostname.toLowerCase())) return null;

  // /p/<code>/ (post), /reel/<code>/ (reel — also /reels/<code>/),
  // /tv/<code>/ (legacy IGTV). Profile URLs therefore stay link-only.
  const match = url.pathname.match(/^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  if (!match) return null;
  const type = match[1] === "reels" ? "reel" : match[1];
  return {
    src: `https://www.instagram.com/${type}/${match[2]}/embed`,
    layout: "reel" === type || "tv" === type ? "portrait" : "post",
  };
}

const TIKTOK_HOSTS = new Set([
  "tiktok.com",
  "www.tiktok.com",
  "m.tiktok.com",
]);

function tiktokEmbed(url: URL): Pick<SocialEmbed, "src" | "layout"> | null {
  if (!TIKTOK_HOSTS.has(url.hostname.toLowerCase())) return null;

  // Canonical video URLs are /@user/video/<id>; vm.tiktok.com /t/<code>
  // short links need a network hop, so they stay link-only.
  const match = url.pathname.match(/^\/@[^/]+\/video\/(\d+)/);
  if (!match) return null;
  return {
    src: `https://www.tiktok.com/embed/v2/${match[1]}`,
    layout: "portrait",
  };
}

const FACEBOOK_HOSTS = new Set([
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
  "web.facebook.com",
]);

/** Hosts that belong to a platform, including short-link domains. */
const PLATFORM_HOSTS: Record<string, Set<string>> = {
  youtube: new Set([...YOUTUBE_HOSTS, "youtu.be", "www.youtu.be"]),
  instagram: new Set([...INSTAGRAM_HOSTS, "instagr.am", "www.instagr.am"]),
  tiktok: new Set([
    ...TIKTOK_HOSTS,
    "vm.tiktok.com",
    "vt.tiktok.com",
    "www.vm.tiktok.com",
  ]),
  facebook: new Set([
    ...FACEBOOK_HOSTS,
    "fb.watch",
    "www.fb.watch",
    "fb.com",
    "www.fb.com",
  ]),
};

/** What kind of URL each platform accepts for inline playback. */
const EMBED_HINTS: Record<string, string> = {
  youtube:
    "Gunakan link video, mis. https://www.youtube.com/watch?v=ID atau https://youtu.be/ID — link channel/playlist tidak bisa diputar.",
  instagram:
    "Gunakan link postingan/reel, mis. https://www.instagram.com/reel/KODE/ — link profil tidak bisa diputar.",
  tiktok:
    "Gunakan link video, mis. https://www.tiktok.com/@akun/video/ID — short link vm.tiktok.com harus dibuka dulu lalu salin URL lengkapnya.",
  facebook:
    "Gunakan link video, mis. https://www.facebook.com/…/videos/ID atau https://www.facebook.com/watch?v=ID — link halaman dan fb.watch tidak bisa diputar.",
};


function facebookEmbed(url: URL): Pick<SocialEmbed, "src" | "layout"> | null {
  if (!FACEBOOK_HOSTS.has(url.hostname.toLowerCase())) return null;

  // The video plugin resolves /videos/, /watch/?v=, /reel/ and /share/v/.
  // fb.watch short links can't be canonicalised here, so they stay links.
  const path = url.pathname.replace(/\/+$/, "");
  const isVideo =
    /^\/[^/]+\/videos\//.test(path) ||
    /^\/videos\//.test(path) ||
    /^\/reel\//.test(path) ||
    /^\/share\/v\//.test(path) ||
    (path === "/watch" && url.searchParams.has("v"));
  if (!isVideo) return null;

  // Drop tracking params; keep the path (and ?v= for /watch).
  const canonical = new URL(url.toString());
  canonical.pathname = path;
  canonical.search = url.searchParams.has("v")
    ? `?v=${url.searchParams.get("v")}`
    : "";
  canonical.hash = "";

  return {
    src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
      canonical.toString(),
    )}&show_text=false&width=560`,
    layout: "video",
  };
}

/**
 * Map a stored social link to an embeddable source, or null when the link is
 * not a single piece of media (channel/profile) and can only be a link.
 */
export function resolveSocialEmbed(
  platform: string,
  rawUrl: string,
): SocialEmbed | null {
  const url = parseUrl(rawUrl);
  if (!url) return null;

  switch (platform.trim().toLowerCase()) {
    case "youtube": {
      const id = youtubeVideoId(url);
      if (!id) return null;
      return {
        provider: "youtube",
        src: `https://www.youtube-nocookie.com/embed/${id}`,
        layout: "video",
      };
    }
    case "instagram": {
      const media = instagramEmbed(url);
      return media ? { provider: "instagram", ...media } : null;
    }
    case "tiktok": {
      const media = tiktokEmbed(url);
      return media ? { provider: "tiktok", ...media } : null;
    }
    case "facebook": {
      const media = facebookEmbed(url);
      return media ? { provider: "facebook", ...media } : null;
    }
    default:
      return null;
  }
}

export type SocialEmbedValidation =
  | { ok: true; embed: SocialEmbed }
  | { ok: false; error: string };

/**
 * Admin-side gate for a new social link: the URL must belong to the chosen
 * platform *and* be a single piece of media that can play inline. Link-only
 * destinations (channels, profiles, short links) are rejected instead of
 * being saved as a plain link, with a message telling the admin what to paste.
 */
export function validateSocialEmbed(
  platform: string,
  rawUrl: string,
): SocialEmbedValidation {
  const key = platform.trim().toLowerCase();
  const value = rawUrl.trim();

  if (!value) {
    return { ok: false, error: "URL social media tidak boleh kosong." };
  }

  const url = parseUrl(value);
  if (!url) {
    return {
      ok: false,
      error: "URL harus berupa alamat http:// atau https:// yang valid.",
    };
  }

  const label = SOCIAL_PLATFORM_LABELS[key];
  if (!label) {
    return { ok: false, error: `Platform "${platform}" belum didukung.` };
  }

  const hosts = PLATFORM_HOSTS[key];
  if (!hosts?.has(url.hostname.toLowerCase())) {
    return {
      ok: false,
      error: `URL itu bukan link ${label}. Pilih platform yang sesuai, atau tempel link ${label} yang benar.`,
    };
  }

  const embed = resolveSocialEmbed(key, value);
  if (!embed) {
    return { ok: false, error: EMBED_HINTS[key] };
  }

  return { ok: true, embed };
}
