const CLOUDINARY_UPLOAD_MARKER = '/image/upload/';

/**
 * Adds responsive Cloudinary format/quality/width delivery transforms for UI thumbnails
 * without altering original URLs stored in state or sent to backend APIs.
 */
export function optimizeCloudinaryImageUrl(
  url?: string | null,
  maxWidth = 520,
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname.endsWith('res.cloudinary.com')) {
      return trimmed;
    }

    const markerIdx = parsed.pathname.indexOf(CLOUDINARY_UPLOAD_MARKER);
    if (markerIdx === -1) {
      return trimmed;
    }

    const prefix = parsed.pathname.slice(0, markerIdx + CLOUDINARY_UPLOAD_MARKER.length);
    const suffix = parsed.pathname.slice(markerIdx + CLOUDINARY_UPLOAD_MARKER.length);
    if (!suffix) {
      return trimmed;
    }

    const firstSegment = suffix.split('/')[0] || '';
    const hasTransform =
      !/^v\d+$/.test(firstSegment) &&
      (/(?:^|,)(?:f|q|w|h|c|dpr)_/.test(firstSegment) || firstSegment.includes(','));

    if (hasTransform) {
      return trimmed;
    }

    const safeWidth = Math.max(120, Math.round(maxWidth));
    parsed.pathname = `${prefix}f_auto,q_auto,w_${safeWidth},c_limit/${suffix}`;
    return parsed.toString();
  } catch {
    return trimmed;
  }
}
