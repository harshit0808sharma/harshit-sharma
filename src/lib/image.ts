/**
 * Returns a lighter version of an image URL when one is available:
 * - Cloudinary URLs get automatic format (WebP/AVIF), quality and an optional max width.
 * - The bundled hero image uses its WebP copy.
 * Any other URL is returned unchanged, so this is always safe to wrap around a src.
 */
export function optimizeImage(url: string | undefined | null, width?: number): string {
  if (!url) return '';

  if (url.includes('res.cloudinary.com') && url.includes('/image/upload/') && !url.includes('f_auto')) {
    const transform = ['f_auto', 'q_auto', width ? `w_${width}` : ''].filter(Boolean).join(',');
    return url.replace('/image/upload/', `/image/upload/${transform}/`);
  }

  if (url === '/assets/hero-image.png') return '/assets/hero-image.webp';

  return url;
}
