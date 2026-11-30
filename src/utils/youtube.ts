export function extractYouTubeVideoId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.toLowerCase();

    if (host.includes('youtu.be')) {
      const candidate = url.pathname.replace(/^\/+/, '').split('/')[0] || '';
      if (/^[a-zA-Z0-9_-]{6,24}$/.test(candidate)) return candidate;
    }

    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,24}$/.test(vParam)) return vParam;

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) =>
        ['embed', 'shorts', 'live', 'v', 'video'].includes(p)
      );
      if (markerIdx >= 0 && parts[markerIdx + 1]) {
        const candidate = parts[markerIdx + 1];
        if (/^[a-zA-Z0-9_-]{6,24}$/.test(candidate)) return candidate;
      }
    }
  } catch {
    // Fallback regex if URL constructor fails
  }

  const fallback = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{6,24})/);
  return fallback?.[1] || '';
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  if (!videoId) return '';
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

export function getYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1`;
}
