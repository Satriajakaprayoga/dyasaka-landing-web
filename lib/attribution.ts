import type { BookingSource } from './types';

export type Attribution = {
  source: BookingSource;
  utm_campaign: string | null;
};

export const BOOKING_SOURCES: { value: BookingSource; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'referral', label: 'Referral' },
  { value: 'other', label: 'Lainnya' },
  { value: 'direct', label: 'Direct' },
];

const KEY = 'dyasaka-attribution';

const ALIASES: Record<string, BookingSource> = {
  instagram: 'instagram',
  ig: 'instagram',
  insta: 'instagram',
  facebook: 'facebook',
  fb: 'facebook',
  meta: 'facebook',
  tiktok: 'tiktok',
  'tik-tok': 'tiktok',
  whatsapp: 'whatsapp',
  wa: 'whatsapp',
  referral: 'referral',
  other: 'other',
  direct: 'direct',
};

function isHost(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

function cleanHost(host: string) {
  return host.toLowerCase().replace(/^www\./, '');
}

function sourceFromUtm(value: string | null): BookingSource | null {
  const key = value?.trim().toLowerCase();
  if (!key) return null;
  return ALIASES[key] ?? 'other';
}

function sourceFromReferrer(
  referrer: string,
  currentHost: string,
): BookingSource {
  if (!referrer) return 'direct';
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return 'direct';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'direct';

  const host = cleanHost(url.hostname);
  if (currentHost && host === cleanHost(currentHost)) return 'direct';

  if (isHost(host, 'instagram.com')) return 'instagram';
  if (isHost(host, 'facebook.com') || isHost(host, 'fb.com')) return 'facebook';
  if (isHost(host, 'tiktok.com')) return 'tiktok';
  if (isHost(host, 'wa.me') || isHost(host, 'whatsapp.com')) return 'whatsapp';
  return 'referral';
}

/**
 * First meaningful attribution for one landing:
 * UTM source first, external referrer second, direct otherwise.
 * `currentHost` lets a same-site referrer count as direct.
 */
export function parseAttribution(
  search: string,
  referrer: string,
  currentHost = '',
): Attribution {
  const params = new URLSearchParams(
    search.startsWith('?') ? search : search ? `?${search}` : '',
  );
  const campaign =
    (params.get('utm_campaign') ?? '').trim().slice(0, 100) || null;
  const utmSource = sourceFromUtm(params.get('utm_source'));

  return {
    source: utmSource ?? sourceFromReferrer(referrer, currentHost),
    utm_campaign: campaign,
  };
}

/** Keep the first real channel; a direct first view may upgrade to a UTM. */
export function chooseAttribution(
  stored: Attribution | null,
  next: Attribution,
): Attribution {
  if (!stored) return next;
  if (stored.source === 'direct' && next.source !== 'direct') return next;
  return stored;
}

export function readAttribution(): Attribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Attribution> | null;
    if (!parsed || typeof parsed.source !== 'string') return null;
    if (!BOOKING_SOURCES.some((s) => s.value === parsed.source)) return null;
    return {
      source: parsed.source as BookingSource,
      utm_campaign:
        typeof parsed.utm_campaign === 'string'
          ? parsed.utm_campaign.slice(0, 100)
          : null,
    };
  } catch {
    return null;
  }
}

export function saveAttribution(attribution: Attribution): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(attribution));
  } catch {
    // Private mode/storage disabled: booking falls back to direct.
  }
}

export function clearAttribution(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export function sourceLabel(source: string | null): string {
  return (
    BOOKING_SOURCES.find((s) => s.value === source)?.label ??
    'Tidak diketahui'
  );
}
