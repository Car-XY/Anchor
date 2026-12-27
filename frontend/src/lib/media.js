// gets a picked file ready for the logbook. photos are redrawn at 2,048 px in the browser, which also
// drops where they were taken. photos and videos get a small still for the grid
const EDGE = 2048;
const THUMB = 480;
const MB = 1024 * 1024;
export const LIMITS = { photo: 15 * MB, video: 100 * MB, file: 20 * MB };
export const ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm,.mov,.pdf,.doc,.docx,.txt,.md';

const extOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');
const VIDEO = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
const FILES = ['pdf', 'doc', 'docx', 'txt', 'md'];

/** photo, video, file, or null for something the logbook doesn't take */
export function kindOf(file) {
  const ext = extOf(file.name);
  if (VIDEO[ext] || /^video\/(mp4|quicktime|webm)$/.test(file.type)) return 'video';
  if (FILES.includes(ext)) return 'file';
  if (/^image\/(?!svg)/.test(file.type) || ['heic', 'heif', 'jpg', 'jpeg', 'png', 'webp'].includes(ext)) return 'photo';
  return null;
}

export const sizeText = (n) => (n < 1000 * 1000 ? `${Math.max(1, Math.round(n / 1000))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`);

function draw(source, w, h, edge) {
  const scale = Math.min(1, edge / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; // see-through PNGs would come out black as a JPEG
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}
const jpeg = (canvas, q) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('blank'))), 'image/jpeg', q));

async function openImage(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Safari opens HEIC in an <img> but not always here
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

// a frame a little way in, because the first one is often black. gives up after a few seconds
function still(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (canvas) => {
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    const timer = setTimeout(() => done(null), 6000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = () => done(null);
    v.onloadeddata = () => (v.currentTime = Math.min(1, (v.duration || 0) / 2));
    v.onseeked = () => done(v.videoWidth ? draw(v, v.videoWidth, v.videoHeight, THUMB) : null);
    v.src = url;
  });
}

/** { kind, blob, name, mime, thumb } ready to upload. thumb is a jpeg data URL or null */
export async function prepare(file) {
  const kind = kindOf(file);
  if (!kind) throw new Error("The logbook doesn't take this kind of file.");
  if (!file.size) throw new Error('This file is empty.');
  let out = { kind, blob: file, name: file.name, mime: file.type || 'application/octet-stream', thumb: null };
  if (kind === 'photo') {
    let img;
    try {
      img = await openImage(file);
    } catch {
      throw new Error(/^hei[cf]$/.test(extOf(file.name)) || /hei[cf]/.test(file.type) ? "This browser can't open HEIC photos. Save it as a JPEG and add that." : "This photo couldn't be opened.");
    }
    const w = img.width;
    const h = img.height;
    const blob = await jpeg(draw(img, w, h, EDGE), 0.86);
    out = { kind, blob, name: `${file.name.replace(/\.[^.]+$/, '')}.jpg`, mime: 'image/jpeg', thumb: draw(img, w, h, THUMB).toDataURL('image/jpeg', 0.76) };
    img.close?.();
  } else if (kind === 'video') {
    out.mime = VIDEO[extOf(file.name)] ?? file.type;
    if (file.size <= LIMITS.video) out.thumb = (await still(file))?.toDataURL('image/jpeg', 0.76) ?? null;
  }
  if (out.blob.size > LIMITS[kind]) throw new Error(`This ${kind === 'file' ? 'document' : kind} is ${sizeText(out.blob.size)}. The limit is ${LIMITS[kind] / MB} MB.`);
  return out;
}
