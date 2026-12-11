export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
export const OUTPUT_SIZE = 1600
const FORMATS = new Set(['image/jpeg', 'image/png', 'image/webp'])

export async function decodePhoto(file: File) {
  if (!FORMATS.has(file.type) || file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Selecione um JPG, PNG ou WebP válido de até 8 MB.')
  }
  const data = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const jpg = data[0] === 255 && data[1] === 216 && data[2] === 255
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => data[i] === v)
  const webp = String.fromCharCode(...data.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...data.subarray(8, 12)) === 'WEBP'
  if (!(file.type === 'image/jpeg' ? jpg : file.type === 'image/png' ? png : webp)) {
    throw new Error('O conteúdo do arquivo não corresponde ao formato da imagem.')
  }
  let image: ImageBitmap
  try { image = await createImageBitmap(file) } catch { throw new Error('Não consegui abrir a imagem. Escolha outro arquivo.') }
  if (Math.min(image.width, image.height) < 400 || image.width * image.height > 40_000_000) {
    image.close()
    throw new Error('Use uma foto com pelo menos 400 px de cada lado e até 40 megapixels. Recomendamos 1600 × 1600 px.')
  }
  return image
}

export function squareCrop(canvas: HTMLCanvasElement, image: ImageBitmap, x: number, y: number) {
  canvas.width = canvas.height = OUTPUT_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não foi possível recortar neste navegador.')
  const crop = Math.min(image.width, image.height)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (image.width - crop) * x / 100, (image.height - crop) * y / 100, crop, crop, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
}


export function renderPhoto(image: ImageBitmap, position: number): string {
  const canvas = document.createElement('canvas')
  squareCrop(canvas, image, position, position)
  for (const quality of [0.86, 0.72, 0.58, 0.44, 0.32, 0.22]) {
    const result = canvas.toDataURL('image/webp', quality)
    if (result.startsWith('data:image/webp;base64,') && result.length <= 320022) return result
  }
  throw new Error('Não consegui compactar a foto. Escolha uma imagem menos detalhada.')
}
