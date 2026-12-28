import { MAX_DOCUMENT_BYTES } from "./document-type";

/** A phone photo is many megabytes. This makes it small enough, and drops the place it was taken. */
export async function shrinkPhoto(file: File): Promise<Blob | null> {
  if (!file.type.startsWith("image/")) return file.size <= MAX_DOCUMENT_BYTES ? file : null;
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return null;
  for (const [longest, quality] of [[1600, 0.75], [1200, 0.65], [900, 0.6]] as const) {
    const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (small && small.size <= MAX_DOCUMENT_BYTES) return small;
  }
  return null;
}
