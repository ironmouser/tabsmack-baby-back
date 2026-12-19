/**
 * Downsamples an image File in the browser using <canvas> until its byte size
 * is at or below `maxBytes` (preserving aspect ratio with zero cropping).
 */
export async function downsampleImageFile(
  file: File,
  options: { maxBytes: number; maxDim?: number }
): Promise<File> {
  const maxBytes = options.maxBytes;
  const maxDimLimit = options.maxDim ?? 2400;

  if (file.size <= maxBytes && !options.maxDim) {
    return file;
  }

  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = rawUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return file;

    // If already within both size and dimension limits, return as-is.
    if (file.size <= maxBytes && Math.max(w, h) <= maxDimLimit) {
      return file;
    }

    let currentMaxDim = Math.min(Math.max(w, h), maxDimLimit);
    const qualities = [0.9, 0.8, 0.7, 0.6];

    for (let pass = 0; pass < 4; pass++) {
      const ratio = Math.min(1, currentMaxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * ratio));
      const targetH = Math.max(1, Math.round(h * ratio));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const quality of qualities) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality)
        );
        if (blob && blob.size <= maxBytes) {
          const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
          return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
        }
      }

      currentMaxDim = Math.round(currentMaxDim * 0.78);
    }

    return file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}
