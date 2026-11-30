export type SocialReelPlatform = 'instagram' | 'facebook';

export interface ParsedSocialReel {
  platform: SocialReelPlatform;
  canonicalUrl: string;
  embedUrl: string;
}

const INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
]);

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'fb.watch',
]);

function stripTrackingParams(url: URL, preserveParams: string[] = []): URL {
  const clean = new URL(`${url.origin}${url.pathname}`);
  for (const key of preserveParams) {
    const val = url.searchParams.get(key);
    if (val) {
      clean.searchParams.set(key, val);
    }
  }
  return clean;
}

export function parseAndBuildSocialReelEmbed(
  rawUrl: string
): ParsedSocialReel | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  if (INSTAGRAM_HOSTS.has(host)) {
    const match = parsed.pathname.match(
      /^\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{3,60})\/?/i
    );
    if (!match) return null;
    const rawKind = match[1].toLowerCase();
    const kind = rawKind === 'reels' ? 'reel' : rawKind;
    const code = match[2];
    const canonicalUrl = `https://www.instagram.com/${kind}/${code}/`;
    const embedUrl = `https://www.instagram.com/${kind}/${code}/embed/`;
    return {
      platform: 'instagram',
      canonicalUrl,
      embedUrl,
    };
  }

  if (FACEBOOK_HOSTS.has(host)) {
    const path = parsed.pathname;
    if (host === 'fb.watch') {
      if (!/^\/[A-Za-z0-9_-]{3,80}\/?$/.test(path)) return null;
      const clean = stripTrackingParams(parsed);
      const canonicalUrl = `https://fb.watch${clean.pathname}`;
      return {
        platform: 'facebook',
        canonicalUrl,
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false&width=360`,
      };
    }

    const isFacebookVideoPath =
      /^\/reel\/[A-Za-z0-9_.-]+\/?/i.test(path) ||
      /^\/share\/[rv]\/[A-Za-z0-9_.-]+\/?/i.test(path) ||
      /^\/watch\/?$/i.test(path) ||
      /^\/[^/]+\/videos\/[A-Za-z0-9_.-]+\/?/i.test(path) ||
      /^\/video\.php$/i.test(path);

    if (!isFacebookVideoPath) return null;

    const clean = stripTrackingParams(parsed, ['v']);
    if (/^\/watch\/?$/i.test(path) && !clean.searchParams.get('v')) {
      return null;
    }
    const canonicalUrl = `https://www.facebook.com${clean.pathname}${clean.search}`;
    return {
      platform: 'facebook',
      canonicalUrl,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false&width=360`,
    };
  }

  return null;
}
