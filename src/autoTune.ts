import {
  DEFAULT_OPTIONS,
  type CharsetPreset,
  type ConvertOptions,
} from "./converter";

export interface TuneResult {
  settings: ConvertOptions;
  summary: string;
  mode: "local" | "vision";
}

interface ImageStats {
  meanLum: number;
  stdLum: number;
  meanSat: number;
  edgeDensity: number;
  darkRatio: number;
  aspect: number;
}

const API_KEY_STORAGE = "image2ascii_openai_key";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sampleImageStats(image: HTMLImageElement): ImageStats {
  const maxSide = 160;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas is not supported");
  }

  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  let lumSum = 0;
  let lumSqSum = 0;
  let satSum = 0;
  let darkCount = 0;
  let edgeSum = 0;
  const lumGrid = new Float32Array(width * height);

  for (let i = 0; i < width * height; i++) {
    const di = i * 4;
    const r = data[di]! / 255;
    const g = data[di + 1]! / 255;
    const b = data[di + 2]! / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = max === 0 ? 0 : (max - min) / max;

    lumGrid[i] = lum;
    lumSum += lum;
    lumSqSum += lum * lum;
    satSum += sat;
    if (lum < 0.35) darkCount++;
  }

  const count = width * height;
  const meanLum = lumSum / count;
  const stdLum = Math.sqrt(Math.max(0, lumSqSum / count - meanLum * meanLum));
  const meanSat = satSum / count;
  const darkRatio = darkCount / count;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -lumGrid[(y - 1) * width + (x - 1)]! +
        lumGrid[(y - 1) * width + (x + 1)]! +
        -2 * lumGrid[y * width + (x - 1)]! +
        2 * lumGrid[y * width + (x + 1)]! +
        -lumGrid[(y + 1) * width + (x - 1)]! +
        lumGrid[(y + 1) * width + (x + 1)]!;
      const gy =
        -lumGrid[(y - 1) * width + (x - 1)]! +
        -2 * lumGrid[(y - 1) * width + x]! +
        -lumGrid[(y - 1) * width + (x + 1)]! +
        lumGrid[(y + 1) * width + (x - 1)]! +
        2 * lumGrid[(y + 1) * width + x]! +
        lumGrid[(y + 1) * width + (x + 1)]!;
      edgeSum += Math.hypot(gx, gy);
    }
  }

  const edgeDensity = edgeSum / ((width - 2) * (height - 2));

  return {
    meanLum,
    stdLum,
    meanSat,
    edgeDensity,
    darkRatio,
    aspect: image.width / image.height,
  };
}

function settingsFromStats(stats: ImageStats): ConvertOptions {
  const detail = clamp(stats.edgeDensity * 2.2, 0, 1);
  const width = Math.round(
    clamp(55 + detail * 90 + (stats.aspect > 1.4 ? 15 : 0), 50, 200),
  );

  let charset: CharsetPreset = "simple";
  if (detail > 0.55) charset = "standard";
  else if (detail < 0.22) charset = "blocks";

  const brightness = Math.round(clamp(100 + (0.46 - stats.meanLum) * 130, 72, 138));
  const contrast = Math.round(clamp(100 + (0.17 - stats.stdLum) * 220, 88, 150));
  const grayscale = Math.round(
    stats.meanSat < 0.1 ? 100 : stats.meanSat < 0.22 ? 35 : 0,
  );
  const colored = stats.meanSat > 0.18 && stats.stdLum > 0.08 && grayscale < 80;
  const invert = Math.round(
    stats.meanLum > 0.58 ? clamp((stats.meanLum - 0.52) * 180, 0, 100) : 0,
  );

  let threshold = 0;
  if (stats.stdLum > 0.14 && (stats.darkRatio > 0.55 || stats.darkRatio < 0.2)) {
    threshold = Math.round(clamp(120 + (0.5 - stats.meanLum) * 80, 90, 170));
  }

  const sharpness = Math.round(
    clamp((0.11 - stats.edgeDensity) * 90, 0, 14),
  );
  const edgeDetection = detail > 0.65 ? 2 : detail > 0.45 ? 1 : 0;
  const dither =
    stats.stdLum > 0.1 && charset !== "standard" && threshold === 0;

  return {
    ...DEFAULT_OPTIONS,
    width,
    charset,
    colored,
    dither,
    charAspect: 0.5,
    brightness,
    contrast,
    saturation: stats.meanSat < 0.15 ? 90 : 100,
    hue: 0,
    grayscale,
    sepia: 0,
    invert,
    threshold,
    sharpness,
    edgeDetection,
    spaceDensity: 1,
  };
}

export function tuneLocally(image: HTMLImageElement): TuneResult {
  const stats = sampleImageStats(image);
  const settings = settingsFromStats(stats);

  const parts: string[] = [];
  if (settings.colored) parts.push("color");
  if (settings.dither) parts.push("dither");
  if (settings.threshold > 0) parts.push("threshold");
  parts.push(`${settings.width} chars`, settings.charset);

  return {
    settings,
    summary: `Optimized locally (${parts.join(", ")})`,
    mode: "local",
  };
}

function imageToDataUrl(image: HTMLImageElement, maxSize = 512): string {
  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported");
  ctx.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function parseVisionJson(text: string): Partial<ConvertOptions> {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No JSON in response");
  const raw = JSON.parse(match[0]) as Record<string, unknown>;

  const charsetValues: CharsetPreset[] = ["standard", "simple", "blocks", "binary"];
  const charset = charsetValues.includes(raw.charset as CharsetPreset)
    ? (raw.charset as CharsetPreset)
    : DEFAULT_OPTIONS.charset;

  return {
    width: clamp(Number(raw.width) || DEFAULT_OPTIONS.width, 20, 300),
    charset,
    colored: Boolean(raw.colored),
    dither: Boolean(raw.dither),
    charAspect: clamp(Number(raw.charAspect) || 0.5, 0.35, 0.65),
    brightness: clamp(Number(raw.brightness) || 100, 0, 200),
    contrast: clamp(Number(raw.contrast) || 100, 0, 200),
    saturation: clamp(Number(raw.saturation) || 100, 0, 200),
    hue: clamp(Number(raw.hue) || 0, -180, 180),
    grayscale: clamp(Number(raw.grayscale) || 0, 0, 100),
    sepia: clamp(Number(raw.sepia) || 0, 0, 100),
    invert: clamp(Number(raw.invert) || 0, 0, 100),
    threshold: clamp(Number(raw.threshold) || 0, 0, 255),
    sharpness: clamp(Number(raw.sharpness) || 0, 0, 20),
    edgeDetection: clamp(Number(raw.edgeDetection) || 0, 0, 10),
    spaceDensity: clamp(Number(raw.spaceDensity) || 1, 0.5, 2),
  };
}

export async function tuneWithVision(
  image: HTMLImageElement,
  apiKey: string,
): Promise<TuneResult> {
  const dataUrl = imageToDataUrl(image);
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You tune image-to-ASCII settings. Return JSON only with keys: width (20-300), charset (standard|simple|blocks|binary), colored (bool), dither (bool), charAspect (0.35-0.65), brightness/contrast/saturation (0-200), hue (-180-180), grayscale/sepia/invert (0-100), threshold (0-255), sharpness (0-20), edgeDetection (0-10), spaceDensity (0.5-2). Optimize for readable ASCII art.",
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Analyze this image and return optimal ASCII conversion settings as JSON.",
            },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`Vision API error (${response.status})`);
  }

  const payload = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty vision response");

  const partial = parseVisionJson(content);
  return {
    settings: { ...DEFAULT_OPTIONS, ...partial },
    summary: "Optimized with vision AI",
    mode: "vision",
  };
}

export async function autoTuneImage(
  image: HTMLImageElement,
  apiKey?: string,
): Promise<TuneResult> {
  const key = apiKey?.trim();
  if (key) {
    try {
      return await tuneWithVision(image, key);
    } catch {
      const local = tuneLocally(image);
      return {
        ...local,
        summary: "Vision API failed — used local analysis instead",
      };
    }
  }
  return tuneLocally(image);
}

export function loadApiKey(): string {
  return localStorage.getItem(API_KEY_STORAGE) ?? "";
}

export function saveApiKey(key: string): void {
  if (key.trim()) {
    localStorage.setItem(API_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(API_KEY_STORAGE);
  }
}
