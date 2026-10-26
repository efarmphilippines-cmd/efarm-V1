// Makes a phone photo smaller BEFORE it is uploaded, right on the user's phone or computer.
// - Big photos (3–8 MB from phone cameras) become a JPEG of about 1 MB or less.
// - The photo is turned the right way up, as the camera recorded it.
// - Hidden photo data (EXIF, such as the GPS location where it was taken) is removed,
//   because only the picture itself is redrawn and saved.
// Nothing is sent anywhere while shrinking; the upload happens later, as before.

export const PRODUCT_PHOTO = { maxSide: 1600, maxBytes: 1024 * 1024 } // about 1 MB
export const PROFILE_PHOTO = { maxSide: 600, maxBytes: 300 * 1024 } // about 300 KB

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

// Opens the photo as a picture we can draw. Throws a friendly error if the browser cannot read it.
async function loadPicture(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // fall through to the older way below
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function toJpeg(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

// Returns a new File (JPEG) without hidden photo data, at most maxSide pixels on its longest side.
export async function shrinkImage(file, { maxSide, maxBytes }) {
  if (!file) return file
  if (!ACCEPTED.includes(file.type)) {
    throw new Error('Use a JPG, PNG or WEBP photo.')
  }

  let picture
  try {
    picture = await loadPicture(file)
  } catch {
    throw new Error('This photo could not be opened. Please choose a different photo (JPG or PNG).')
  }

  const width = picture.width
  const height = picture.height
  const scale = Math.min(1, maxSide / Math.max(width, height))
  // Every photo is redrawn, even small ones, so hidden data such as GPS location is never uploaded.

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff' // transparent PNG areas become white in the JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close?.()

  // Lower the quality step by step until the photo is under the size limit
  let blob = null
  for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
    blob = await toJpeg(canvas, quality)
    if (blob && blob.size <= maxBytes) break
  }
  if (!blob) throw new Error('This photo could not be prepared. Please try a different photo.')

  const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg'
  return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() })
}
