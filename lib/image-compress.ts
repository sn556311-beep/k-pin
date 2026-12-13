export interface CompressedScreenshot {
  dataUrl: string;
  base64: string;
  mimeType: "image/jpeg";
  width: number;
  height: number;
  sizeBytes: number;
}

const MAX_WIDTH_PX = 1280;
const DEFAULT_JPEG_QUALITY = 0.8;
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2MB

function estimateBase64Bytes(base64: string): number {
  return Math.ceil((base64.length * 3) / 4);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          "Unsupported image format. Please upload a standard PNG or JPEG screenshot."
        )
      );
    };
    img.src = objectUrl;
  });
}

/**
 * Resizes and compresses a screenshot client-side using HTML Canvas
 * (max width 1280px, JPEG quality 0.8) so mobile uploads stay under 2MB.
 */
export async function compressScreenshot(
  file: File
): Promise<CompressedScreenshot> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (screenshot or photo).");
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error("Couldn't read image dimensions. Please try another screenshot.");
  }

  let scale = srcWidth > MAX_WIDTH_PX ? MAX_WIDTH_PX / srcWidth : 1;
  // Extra safeguard for extremely tall scrolling screenshots (e.g., > 4096px height)
  if (srcHeight * scale > 4096) {
    scale = 4096 / srcHeight;
  }

  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser canvas isn't available to compress this image.");
  }

  // Fill white background so transparent PNG areas remain legible
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let quality = DEFAULT_JPEG_QUALITY;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  let base64 = dataUrl.split(",")[1] ?? "";
  let sizeBytes = estimateBase64Bytes(base64);

  // Step down quality slightly if an unusually dense screenshot still exceeds 2MB
  while (sizeBytes > MAX_PAYLOAD_BYTES && quality > 0.45) {
    quality = Number((quality - 0.12).toFixed(2));
    dataUrl = canvas.toDataURL("image/jpeg", quality);
    base64 = dataUrl.split(",")[1] ?? "";
    sizeBytes = estimateBase64Bytes(base64);
  }

  if (sizeBytes > MAX_PAYLOAD_BYTES) {
    throw new Error(
      "That image is still over 2MB after compression. Try cropping closer to the place name."
    );
  }

  return {
    dataUrl,
    base64,
    mimeType: "image/jpeg",
    width: targetWidth,
    height: targetHeight,
    sizeBytes,
  };
}
