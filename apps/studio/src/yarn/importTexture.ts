/**
 * Turn a user-picked image file into a safe, stored yarn texture.
 *
 * The file is UNTRUSTED. It is decoded through createImageBitmap (which runs the
 * image decoders, not the HTML parser, so an SVG or polyglot cannot execute),
 * capped in size, and RE-ENCODED to a fresh PNG. Re-encoding is the point: it
 * strips EXIF, colour profiles, and any trailing payload a polyglot file carried,
 * so what gets stored in the project is plain pixels and nothing else.
 */
const MAX_SIZE = 256;

export interface ImportedTexture {
  id: string;
  name: string;
  dataUri: string;
}

export async function importTexture(file: File): Promise<ImportedTexture> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error('Please choose a PNG, JPEG or WebP image.');
  }
  // 20 MB before decode: a real photo is far smaller, and this stops a hostile
  // file from being decoded into an enormous bitmap.
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('That image is too large; use one under 20 MB.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    // Fit within MAX_SIZE, keeping the aspect ratio. A yarn texture does not need
    // to be large -- it is smeared along a thread a fraction of a millimetre wide.
    const scale = Math.min(1, MAX_SIZE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process the image.');
    ctx.drawImage(bitmap, 0, 0, w, h);

    // Re-encoded PNG: this is the sanitising step, not just a format choice.
    const dataUri = canvas.toDataURL('image/png');
    return {
      id: `tex-${crypto.randomUUID().slice(0, 8)}`,
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'texture',
      dataUri,
    };
  } finally {
    bitmap.close();
  }
}
