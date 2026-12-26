// Reads a chosen logo into a data: URL small enough to sit inside the encrypted file.
const KEEP = 400000; // bytes. A bigger file is redrawn smaller
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

// Only these kinds of picture are ever shown, whatever the data file says.
export const safeLogo = (value) =>
  typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value) ? value : null;

const toDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

export async function readLogo(file) {
  const original = await toDataUrl(file);
  const picture = new Image();
  picture.src = original;
  await picture.decode();
  if (TYPES.includes(file.type) && file.size <= KEEP) return safeLogo(original) ?? Promise.reject(new Error('not an image'));
  const longest = Math.max(picture.naturalWidth, picture.naturalHeight) || 1;
  const vector = file.type === 'image/svg+xml';
  let small;
  for (const size of [1024, 768, 512]) {
    const scale = vector ? size / longest : Math.min(1, size / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((picture.naturalWidth || size) * scale));
    canvas.height = Math.max(1, Math.round((picture.naturalHeight || size) * scale));
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    small = canvas.toDataURL('image/png');
    if (small.length * 0.75 <= KEEP) break;
  }
  return safeLogo(small) ?? Promise.reject(new Error('not an image'));
}
