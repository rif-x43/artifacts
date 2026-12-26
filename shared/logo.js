// Redraws a chosen picture as a PNG for the public logo file. Redrawing drops anything hidden in the
// original, such as where a photo was taken.
const LIMIT = 400000; // bytes

const read = (file, as) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader[as](file);
});

export async function makeLogo(file) {
  const picture = new Image();
  picture.src = await read(file, 'readAsDataURL');
  await picture.decode();
  const width = picture.naturalWidth || 512;
  const height = picture.naturalHeight || 512;
  const vector = file.type === 'image/svg+xml';
  let blob;
  for (const size of [1024, 768, 512, 384, 256]) {
    const scale = vector ? size / Math.max(width, height) : Math.min(1, size / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((done) => { canvas.toBlob(done, 'image/png'); });
    if (blob && blob.size <= LIMIT) break;
  }
  if (!blob) throw new Error('could not be drawn');
  return { blob, preview: await read(blob, 'readAsDataURL') };
}
