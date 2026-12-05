/**
 * Utilitas kompresi & konversi media ke format hemat ruang (WebP / WebM).
 */

/**
 * Mengonversi berkas gambar atau base64 gambar ke format WebP terkompresi.
 * @param fileOrDataUrl Berkas file gambar atau string Data URL
 * @param maxDimension Dimensi maksimum panjang/lebar gambar (default: 800px)
 * @param quality Kualitas kompresi WebP antara 0.1 - 1.0 (default: 0.82)
 */
export async function convertToWebP(
  fileOrDataUrl: File | string,
  maxDimension = 800,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const processImg = (src: string) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let { width, height } = img
        // Pertahankan resolusi lebih tinggi untuk screenshot layar lebar (mis. SIMRS) agar teks kecil tetap terbaca
        const effectiveMax = width >= 1200 && width / Math.max(1, height) >= 1.4 ? Math.max(maxDimension, 1600) : maxDimension

        if (width > height && width > effectiveMax) {
          height = Math.round((height * effectiveMax) / width)
          width = effectiveMax
        } else if (height > effectiveMax) {
          width = Math.round((width * effectiveMax) / height)
          height = effectiveMax
        }

        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(img, 0, 0, width, height)
        }
        resolve(canvas.toDataURL('image/webp', quality))
      }
      img.onerror = reject
      img.src = src
    }

    if (typeof fileOrDataUrl === 'string') {
      processImg(fileOrDataUrl)
    } else {
      const reader = new FileReader()
      reader.onload = (e) => processImg(e.target?.result as string)
      reader.onerror = reject
      reader.readAsDataURL(fileOrDataUrl)
    }
  })
}
