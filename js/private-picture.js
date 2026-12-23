// Pictures that are personal are encrypted, because this repository is public. The key and the
// names of the files are in the profile.
const opened = new Map();

async function open(file, key) {
  const response = await fetch(`images/private/${file}.bin`);
  if (!response.ok) throw new Error(`Picture ${file}: ${response.status}`);
  const data = await response.arrayBuffer();
  const secret = await crypto.subtle.importKey('raw', Uint8Array.from(atob(key), (letter) => letter.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
  const picture = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, secret, data.slice(12));
  return URL.createObjectURL(new Blob([picture], { type: 'image/webp' }));
}

// Gives the address of the picture, or null when it cannot be shown. A failure is tried again next time.
export function privatePicture(file, key) {
  if (!file || !key) return Promise.resolve(null);
  if (!opened.has(file)) {
    opened.set(file, open(file, key).catch((error) => {
      console.error(error);
      opened.delete(file);
      return null;
    }));
  }
  return opened.get(file);
}
