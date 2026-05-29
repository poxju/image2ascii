export type CharsetPreset = "standard" | "simple" | "blocks" | "binary";

export interface ConvertOptions {
  width: number;
  charset: CharsetPreset;
  colored: boolean;
  charAspect: number;
  dither: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  grayscale: number;
  sepia: number;
  invert: number;
  threshold: number;
  sharpness: number;
  edgeDetection: number;
  spaceDensity: number;
  qualityEnhancements: boolean;
  transparentFrame: number;
}

export interface AsciiCell {
  char: string;
  r: number;
  g: number;
  b: number;
}

export interface ConvertResult {
  plain: string;
  html: string;
  lines: number;
  columns: number;
  cells: AsciiCell[][];
}

const CHARSETS: Record<CharsetPreset, string> = {
  standard:
    " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  simple: " .:-=+*#%@",
  blocks: " ░▒▓█",
  binary: " █",
};

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = l * 255;
    return [v, v, v];
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    hue2rgb(p, q, h + 1 / 3) * 255,
    hue2rgb(p, q, h) * 255,
    hue2rgb(p, q, h - 1 / 3) * 255,
  ];
}

function adjustPixel(
  r: number,
  g: number,
  b: number,
  options: ConvertOptions,
): [number, number, number] {
  let [h, s, l] = rgbToHsl(r, g, b);
  h = (h + options.hue / 360 + 1) % 1;
  s = clamp01(s * (options.saturation / 100));
  [r, g, b] = hslToRgb(h, s, l);

  const bright = options.brightness / 100;
  r *= bright;
  g *= bright;
  b *= bright;

  const factor = options.contrast / 100;
  r = ((r / 255 - 0.5) * factor + 0.5) * 255;
  g = ((g / 255 - 0.5) * factor + 0.5) * 255;
  b = ((b / 255 - 0.5) * factor + 0.5) * 255;

  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const grayMix = options.grayscale / 100;
  r = r + (lum - r) * grayMix;
  g = g + (lum - g) * grayMix;
  b = b + (lum - b) * grayMix;

  const sepiaMix = options.sepia / 100;
  if (sepiaMix > 0) {
    const sr = 0.393 * r + 0.769 * g + 0.189 * b;
    const sg = 0.349 * r + 0.686 * g + 0.168 * b;
    const sb = 0.272 * r + 0.534 * g + 0.131 * b;
    r = r + (sr - r) * sepiaMix;
    g = g + (sg - g) * sepiaMix;
    b = b + (sb - b) * sepiaMix;
  }

  const invertMix = options.invert / 100;
  r = r + (255 - r) * invertMix;
  g = g + (255 - g) * invertMix;
  b = b + (255 - b) * invertMix;

  return [clampByte(r), clampByte(g), clampByte(b)];
}

function getBrightness(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function applySharpness(
  rgb: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
): void {
  if (amount <= 0) return;

  const kernel = [
    0, -1, 0,
    -1, 5, -1,
    0, -1, 0,
  ];
  const strength = amount / 10;
  const copy = rgb.slice();

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let ki = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const idx = ((y + ky) * width + (x + kx)) * 3 + c;
            sum += copy[idx]! * kernel[ki]!;
            ki++;
          }
        }
        const idx = (y * width + x) * 3 + c;
        const original = copy[idx]!;
        rgb[idx] = clampByte(original + (sum - original) * strength);
      }
    }
  }
}

function applyEdgeDetection(
  brightness: Float32Array,
  width: number,
  height: number,
  amount: number,
): void {
  if (amount <= 0) return;

  const copy = brightness.slice();
  const strength = amount / 10;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -copy[(y - 1) * width + (x - 1)]! +
        copy[(y - 1) * width + (x + 1)]! +
        -2 * copy[y * width + (x - 1)]! +
        2 * copy[y * width + (x + 1)]! +
        -copy[(y + 1) * width + (x - 1)]! +
        copy[(y + 1) * width + (x + 1)]!;
      const gy =
        -copy[(y - 1) * width + (x - 1)]! +
        -2 * copy[(y - 1) * width + x]! +
        -copy[(y - 1) * width + (x + 1)]! +
        copy[(y + 1) * width + (x - 1)]! +
        2 * copy[(y + 1) * width + x]! +
        copy[(y + 1) * width + (x + 1)]!;
      const edge = Math.min(1, Math.hypot(gx, gy));
      const idx = y * width + x;
      brightness[idx] = clamp01(copy[idx]! * (1 - strength) + edge * strength);
    }
  }
}

function pickCharIndex(chars: string, brightness: number): number {
  return Math.min(chars.length - 1, Math.floor(brightness * chars.length));
}

interface ProcessedImage {
  rgb: Uint8ClampedArray;
  brightness: Float32Array;
  width: number;
  height: number;
}

function processImage(
  image: HTMLImageElement,
  options: ConvertOptions,
  targetWidth: number,
  targetHeight: number,
): ProcessedImage {
  const sampleScale = options.qualityEnhancements ? 2 : 1;
  const sampleWidth = targetWidth * sampleScale;
  const sampleHeight = targetHeight * sampleScale;

  const canvas = document.createElement("canvas");
  canvas.width = sampleWidth;
  canvas.height = sampleHeight;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas is not supported");
  }

  ctx.imageSmoothingEnabled = options.qualityEnhancements;
  ctx.drawImage(image, 0, 0, sampleWidth, sampleHeight);

  const { data } = ctx.getImageData(0, 0, sampleWidth, sampleHeight);
  const rgb = new Uint8ClampedArray(targetWidth * targetHeight * 3);

  for (let y = 0; y < targetHeight; y++) {
    for (let x = 0; x < targetWidth; x++) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;

      for (let sy = 0; sy < sampleScale; sy++) {
        for (let sx = 0; sx < sampleScale; sx++) {
          const px = x * sampleScale + sx;
          const py = y * sampleScale + sy;
          const i = (py * sampleWidth + px) * 4;
          const adjusted = adjustPixel(
            data[i]!,
            data[i + 1]!,
            data[i + 2]!,
            options,
          );
          rSum += adjusted[0];
          gSum += adjusted[1];
          bSum += adjusted[2];
          count++;
        }
      }

      const gridIndex = (y * targetWidth + x) * 3;
      rgb[gridIndex] = Math.round(rSum / count);
      rgb[gridIndex + 1] = Math.round(gSum / count);
      rgb[gridIndex + 2] = Math.round(bSum / count);
    }
  }

  applySharpness(rgb, targetWidth, targetHeight, options.sharpness);

  const brightness = new Float32Array(targetWidth * targetHeight);
  for (let i = 0; i < targetWidth * targetHeight; i++) {
    const r = rgb[i * 3]!;
    const g = rgb[i * 3 + 1]!;
    const b = rgb[i * 3 + 2]!;
    let value = getBrightness(r, g, b);

    if (options.threshold > 0) {
      value = value >= options.threshold / 255 ? 1 : 0;
    }

    brightness[i] = value;
  }

  applyEdgeDetection(brightness, targetWidth, targetHeight, options.edgeDetection);

  return { rgb, brightness, width: targetWidth, height: targetHeight };
}

export function renderProcessedPreview(
  image: HTMLImageElement,
  options: ConvertOptions,
  maxDimension = 900,
): string {
  let width = image.width;
  let height = image.height;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const processed = processImage(image, options, width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not supported");
  }

  const imageData = ctx.createImageData(width, height);
  const showLuminance =
    options.threshold > 0 || options.edgeDetection > 0;

  for (let i = 0; i < width * height; i++) {
    const di = i * 4;
    if (showLuminance) {
      const v = Math.round(processed.brightness[i]! * 255);
      imageData.data[di] = v;
      imageData.data[di + 1] = v;
      imageData.data[di + 2] = v;
    } else {
      imageData.data[di] = processed.rgb[i * 3]!;
      imageData.data[di + 1] = processed.rgb[i * 3 + 1]!;
      imageData.data[di + 2] = processed.rgb[i * 3 + 2]!;
    }
    imageData.data[di + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

export async function loadImage(source: string | File): Promise<HTMLImageElement> {
  const url =
    typeof source === "string" ? source : URL.createObjectURL(source);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (typeof source !== "string") {
        URL.revokeObjectURL(url);
      }
      resolve(img);
    };
    img.onerror = () => {
      if (typeof source !== "string") {
        URL.revokeObjectURL(url);
      }
      reject(new Error("Failed to load image"));
    };
    img.src = url;
  });
}

export function convertImage(
  image: HTMLImageElement,
  options: ConvertOptions,
): ConvertResult {
  const chars = CHARSETS[options.charset];
  const columns = Math.max(10, Math.min(400, Math.round(options.width)));
  const rows = Math.max(
    1,
    Math.floor((image.height / image.width) * columns * options.charAspect),
  );

  const processed = processImage(image, options, columns, rows);
  const { rgb: rgbGrid, brightness: brightnessGrid } = processed;

  if (options.dither) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const index = y * columns + x;
        const old = brightnessGrid[index]!;
        const charIndex = pickCharIndex(chars, old);
        const newValue = charIndex / (chars.length - 1);
        const error = old - newValue;
        brightnessGrid[index] = newValue;

        if (x + 1 < columns) {
          brightnessGrid[index + 1] = clamp01(
            brightnessGrid[index + 1]! + (error * 7) / 16,
          );
        }
        if (y + 1 < rows) {
          if (x > 0) {
            brightnessGrid[index + columns - 1] = clamp01(
              brightnessGrid[index + columns - 1]! + (error * 3) / 16,
            );
          }
          brightnessGrid[index + columns] = clamp01(
            brightnessGrid[index + columns]! + (error * 5) / 16,
          );
          if (x + 1 < columns) {
            brightnessGrid[index + columns + 1] = clamp01(
              brightnessGrid[index + columns + 1]! + error / 16,
            );
          }
        }
      }
    }
  }

  const plainLines: string[] = [];
  const htmlLines: string[] = [];
  const cells: AsciiCell[][] = [];

  for (let y = 0; y < rows; y++) {
    let plainLine = "";
    let htmlLine = "";
    const row: AsciiCell[] = [];

    for (let x = 0; x < columns; x++) {
      const gridIndex = y * columns + x;
      const brightness = brightnessGrid[gridIndex]!;
      const charIndex = options.dither
        ? Math.min(
            chars.length - 1,
            Math.round(brightness * (chars.length - 1)),
          )
        : pickCharIndex(chars, brightness);
      const ch = chars[charIndex] ?? chars[chars.length - 1]!;

      const r = rgbGrid[gridIndex * 3]!;
      const g = rgbGrid[gridIndex * 3 + 1]!;
      const b = rgbGrid[gridIndex * 3 + 2]!;

      plainLine += ch;
      row.push({ char: ch, r, g, b });
      if (options.colored) {
        htmlLine += `<span style="color:rgb(${r},${g},${b})">${escapeHtml(ch)}</span>`;
      } else {
        htmlLine += escapeHtml(ch);
      }
    }

    plainLines.push(plainLine);
    htmlLines.push(htmlLine);
    cells.push(row);
  }

  const plain = plainLines.join("\n");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>ASCII Art</title>
<style>
  body { margin: 0; background: #111; display: flex; justify-content: center; padding: 1rem; }
  pre { margin: 0; font: 10px/10px "SF Mono", Menlo, Consolas, monospace; white-space: pre; letter-spacing: 0; }
</style>
</head>
<body><pre>${htmlLines.join("\n")}</pre></body>
</html>`;

  return { plain, html, lines: rows, columns, cells };
}

export interface PngExportOptions {
  colored: boolean;
  spaceDensity: number;
  transparentFrame: number;
  fontSize?: number;
}

export async function resultToPngBlob(
  result: ConvertResult,
  options: PngExportOptions,
): Promise<Blob> {
  const fontSize = options.fontSize ?? 10;
  const rows = result.cells.length;
  const cols = result.columns;
  const charWidth = fontSize * 0.6 * options.spaceDensity;
  const charHeight = fontSize;
  const pad = options.transparentFrame;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(cols * charWidth + pad * 2);
  canvas.height = Math.ceil(rows * charHeight + pad * 2);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not supported");
  }

  if (pad === 0) {
    ctx.fillStyle = "#080a0e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.font = `${fontSize}px "SF Mono", Menlo, Consolas, monospace`;
  ctx.textBaseline = "top";

  for (let y = 0; y < rows; y++) {
    const row = result.cells[y]!;
    for (let x = 0; x < cols; x++) {
      const cell = row[x]!;
      if (options.colored) {
        ctx.fillStyle = `rgb(${cell.r},${cell.g},${cell.b})`;
      } else {
        const lum = Math.round(
          0.299 * cell.r + 0.587 * cell.g + 0.114 * cell.b,
        );
        ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
      }
      ctx.fillText(cell.char, pad + x * charWidth, pad + y * charHeight);
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to create PNG"));
    }, "image/png");
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const DEFAULT_OPTIONS: ConvertOptions = {
  width: 100,
  charset: "simple",
  colored: false,
  charAspect: 0.5,
  dither: false,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  grayscale: 0,
  sepia: 0,
  invert: 0,
  threshold: 0,
  sharpness: 0,
  edgeDetection: 0,
  spaceDensity: 1,
  qualityEnhancements: false,
  transparentFrame: 0,
};
