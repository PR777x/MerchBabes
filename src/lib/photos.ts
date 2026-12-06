import 'server-only';
import type { db } from '@/lib/supabase/server';

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX = 5 * 1024 * 1024;

/** Uploads into the user's own folder of the public "photos" bucket. Returns the public URL, or null if no file. */
export async function uploadPhoto(s: Awaited<ReturnType<typeof db>>, userId: string, file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = TYPES[file.type];
  if (!ext) throw new Error('Photos must be JPG, PNG or WebP. iPhone HEIC photos need converting first.');
  if (file.size > MAX) throw new Error('Photos must be under 5 MB.');
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await s.storage.from('photos').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error('The photo didn’t upload. Try again.');
  return s.storage.from('photos').getPublicUrl(path).data.publicUrl as string;
}
