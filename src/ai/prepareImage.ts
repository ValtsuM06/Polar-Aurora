import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX_EDGE_PX = 1024;

/** Shrinks a photo so its longer edge is at most 1024 px and returns it as base64 JPEG. */
export async function prepareImage(uri: string): Promise<{ base64: string; mediaType: 'image/jpeg' }> {
  const loaded = await ImageManipulator.manipulate(uri).renderAsync();
  const landscape = loaded.width >= loaded.height;
  const needsResize = Math.max(loaded.width, loaded.height) > MAX_EDGE_PX;
  const ctx = ImageManipulator.manipulate(uri);
  if (needsResize) ctx.resize(landscape ? { width: MAX_EDGE_PX } : { height: MAX_EDGE_PX });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
  if (!saved.base64) throw new Error('image encoding failed');
  return { base64: saved.base64, mediaType: 'image/jpeg' };
}
