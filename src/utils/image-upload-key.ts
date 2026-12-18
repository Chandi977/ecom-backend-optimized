import { randomUUID } from 'crypto';

// Email images are immutable: a later upload must never change an older email
// or reuse a cached CDN URL, even when both files are named "image.png".
export const buildImageUploadKey = (originalName: string, purpose: unknown, mimeType: string): string => {
  const extension: Record<string, string> = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
  };
  if (purpose === 'combo-content') {
    return `combo-content/${randomUUID()}.${extension[mimeType] || 'img'}`;
  }
  if (purpose !== 'marketing-email') return originalName;
  return `marketing-email/${randomUUID()}.${extension[mimeType] || 'img'}`;
};
