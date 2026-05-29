import {
  downloadBytes,
  downloadText,
  isTauri,
  saveErrorMessage,
} from "./save";
import {
  autoTuneImage,
  loadApiKey,
  saveApiKey,
} from "./autoTune";
import {
  convertImage,
  DEFAULT_OPTIONS,
  loadImage,
  renderProcessedPreview,
  resultToPngBlob,
  type CharsetPreset,
  type ConvertOptions,
  type ConvertResult,
} from "./converter";

interface AppState {
  image: HTMLImageElement | null;
  fileName: string | null;
  result: ConvertResult | null;
  sourceUrl: string | null;
}

const state: AppState = {
  image: null,
  fileName: null,
  result: null,
  sourceUrl: null,
};

type RangeControl = {
  input: HTMLInputElement;
  output: HTMLOutputElement;
  format: (value: number) => string;
};

const rangeControls: RangeControl[] = [];

function range(id: string, format: (value: number) => string): RangeControl {
  const control = {
    input: document.querySelector(`#${id}`) as HTMLInputElement,
    output: document.querySelector(`#${id}-value`) as HTMLOutputElement,
    format,
  };
  rangeControls.push(control);
  return control;
}

const ranges = {
  width: range("width", (v) => String(v)),
  charAspect: range("char-aspect", (v) => (v / 100).toFixed(2)),
  spaceDensity: range("space-density", (v) => (v / 100).toFixed(1)),
  brightness: range("brightness", (v) => `${v}%`),
  contrast: range("contrast", (v) => `${v}%`),
  saturation: range("saturation", (v) => `${v}%`),
  hue: range("hue", (v) => `${v}°`),
  grayscale: range("grayscale", (v) => `${v}%`),
  sepia: range("sepia", (v) => `${v}%`),
  invert: range("invert", (v) => `${v}%`),
  threshold: range("threshold", (v) => String(v)),
  sharpness: range("sharpness", (v) => String(v)),
  edgeDetection: range("edge-detection", (v) => String(v)),
};

const els = {
  btnOpen: document.querySelector("#btn-open") as HTMLButtonElement,
  btnCopy: document.querySelector("#btn-copy") as HTMLButtonElement,
  btnSaveTxt: document.querySelector("#btn-save-txt") as HTMLButtonElement,
  btnSaveHtml: document.querySelector("#btn-save-html") as HTMLButtonElement,
  btnSavePng: document.querySelector("#btn-save-png") as HTMLButtonElement,
  charset: document.querySelector("#charset") as HTMLSelectElement,
  colored: document.querySelector("#colored") as HTMLInputElement,
  dither: document.querySelector("#dither") as HTMLInputElement,
  btnAiOptimize: document.querySelector("#btn-ai-optimize") as HTMLButtonElement,
  aiApiKey: document.querySelector("#ai-api-key") as HTMLInputElement,
  btnResetSettings: document.querySelector("#btn-reset-settings") as HTMLButtonElement,
  fileInput: document.querySelector("#file-input") as HTMLInputElement,
  dropZone: document.querySelector("#drop-zone") as HTMLDivElement,
  dropPlaceholder: document.querySelector("#drop-placeholder") as HTMLDivElement,
  sourcePreview: document.querySelector("#source-preview") as HTMLImageElement,
  sourceMeta: document.querySelector("#source-meta") as HTMLSpanElement,
  sourceEmpty: document.querySelector("#source-empty") as HTMLDivElement,
  sourceViewport: document.querySelector("#source-viewport") as HTMLDivElement,
  outputMeta: document.querySelector("#output-meta") as HTMLSpanElement,
  asciiOutput: document.querySelector("#ascii-output") as HTMLPreElement,
  asciiColored: document.querySelector("#ascii-colored") as HTMLPreElement,
  emptyState: document.querySelector("#empty-state") as HTMLDivElement,
  asciiViewport: document.querySelector("#ascii-viewport") as HTMLDivElement,
};

function showToast(message: string) {
  let toast = document.querySelector(".toast") as HTMLDivElement | null;
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("visible");
  window.setTimeout(() => toast?.classList.remove("visible"), 2200);
}

function setExportEnabled(enabled: boolean) {
  els.btnCopy.disabled = !enabled;
  els.btnSaveTxt.disabled = !enabled;
  els.btnSaveHtml.disabled = !enabled;
  els.btnSavePng.disabled = !enabled;
}

function updateActionButtons() {
  els.btnAiOptimize.disabled = !state.image;
  setExportEnabled(!!state.result);
}

function getOptions(): ConvertOptions {
  return {
    width: Number(ranges.width.input.value),
    charset: els.charset.value as CharsetPreset,
    colored: els.colored.checked,
    charAspect: Number(ranges.charAspect.input.value) / 100,
    dither: els.dither.checked,
    brightness: Number(ranges.brightness.input.value),
    contrast: Number(ranges.contrast.input.value),
    saturation: Number(ranges.saturation.input.value),
    hue: Number(ranges.hue.input.value),
    grayscale: Number(ranges.grayscale.input.value),
    sepia: Number(ranges.sepia.input.value),
    invert: Number(ranges.invert.input.value),
    threshold: Number(ranges.threshold.input.value),
    sharpness: Number(ranges.sharpness.input.value),
    edgeDetection: Number(ranges.edgeDetection.input.value),
    spaceDensity: Number(ranges.spaceDensity.input.value) / 100,
    qualityEnhancements: DEFAULT_OPTIONS.qualityEnhancements,
    transparentFrame: DEFAULT_OPTIONS.transparentFrame,
  };
}

function updateRangeLabels() {
  for (const control of rangeControls) {
    control.output.textContent = control.format(Number(control.input.value));
  }

  const density = Number(ranges.spaceDensity.input.value) / 100;
  els.asciiOutput.style.letterSpacing = `${(density - 1) * 4}px`;
  els.asciiColored.style.letterSpacing = `${(density - 1) * 4}px`;
}

function applyOptionsToUi(options: ConvertOptions) {
  ranges.width.input.value = String(options.width);
  ranges.charAspect.input.value = String(Math.round(options.charAspect * 100));
  ranges.spaceDensity.input.value = String(Math.round(options.spaceDensity * 100));
  ranges.brightness.input.value = String(options.brightness);
  ranges.contrast.input.value = String(options.contrast);
  ranges.saturation.input.value = String(options.saturation);
  ranges.hue.input.value = String(options.hue);
  ranges.grayscale.input.value = String(options.grayscale);
  ranges.sepia.input.value = String(options.sepia);
  ranges.invert.input.value = String(options.invert);
  ranges.threshold.input.value = String(options.threshold);
  ranges.sharpness.input.value = String(options.sharpness);
  ranges.edgeDetection.input.value = String(options.edgeDetection);
  els.charset.value = options.charset;
  els.colored.checked = options.colored;
  els.dither.checked = options.dither;
  updateRangeLabels();
}

function applyDefaultsToUi(defaults: ConvertOptions) {
  applyOptionsToUi(defaults);
}

function resetAdjustments() {
  applyDefaultsToUi(DEFAULT_OPTIONS);
  convertCurrent();
}

async function runAiOptimize() {
  if (!state.image) return;

  els.btnAiOptimize.disabled = true;
  els.btnAiOptimize.textContent = "Analyzing…";

  try {
    const result = await autoTuneImage(state.image, els.aiApiKey.value);
    applyOptionsToUi(result.settings);
    convertCurrent();
    showToast(result.summary);
  } catch (error) {
    console.error(error);
    showToast("AI optimize failed");
  } finally {
    els.btnAiOptimize.textContent = "✦ AI Optimize";
    updateActionButtons();
  }
}

function extractColoredPreview(html: string): string {
  const match = html.match(/<pre>([\s\S]*)<\/pre>/);
  return match?.[1] ?? "";
}

function renderSourcePreview() {
  if (!state.image) {
    els.sourcePreview.hidden = true;
    els.dropZone.classList.remove("hidden");
    els.dropPlaceholder.hidden = false;
    els.sourceEmpty.classList.remove("hidden");
    els.sourceMeta.textContent = "—";
    return;
  }

  els.sourceEmpty.classList.add("hidden");
  els.dropZone.classList.add("hidden");
  els.sourcePreview.hidden = false;

  const opts = getOptions();
  try {
    els.sourcePreview.src = renderProcessedPreview(state.image, opts);
  } catch {
    if (state.sourceUrl) {
      els.sourcePreview.src = state.sourceUrl;
    }
  }
  els.sourceMeta.textContent = `${state.fileName ?? "image"} · ${state.image.width}×${state.image.height}px`;
}

function renderOutput() {
  if (!state.result) {
    els.asciiOutput.textContent = "";
    els.asciiColored.innerHTML = "";
    els.asciiOutput.hidden = false;
    els.asciiColored.hidden = true;
    els.emptyState.classList.remove("hidden");
    els.outputMeta.textContent = "—";
    updateActionButtons();
    return;
  }

  els.emptyState.classList.add("hidden");
  updateActionButtons();

  const colored = els.colored.checked;
  els.asciiOutput.hidden = colored;
  els.asciiColored.hidden = !colored;

  if (colored) {
    els.asciiColored.innerHTML = extractColoredPreview(state.result.html);
  } else {
    els.asciiOutput.textContent = state.result.plain;
  }

  els.outputMeta.textContent = `${state.result.columns} × ${state.result.lines} chars`;
}

function convertCurrent() {
  if (!state.image) {
    state.result = null;
    renderSourcePreview();
    renderOutput();
    return;
  }

  try {
    const opts = getOptions();
    state.result = convertImage(state.image, opts);
    renderSourcePreview();
    renderOutput();
  } catch (error) {
    console.error(error);
    showToast("Conversion failed");
  }
}

async function loadFromFile(file: File) {
  try {
    if (state.sourceUrl) {
      URL.revokeObjectURL(state.sourceUrl);
    }
    state.sourceUrl = URL.createObjectURL(file);
    const image = await loadImage(file);
    state.image = image;
    state.fileName = file.name;
    convertCurrent();
  } catch {
    showToast("Could not load image");
  }
}

async function loadFromPath(path: string) {
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const bytes = await readFile(path);
  const name = path.split("/").pop() ?? "image";
  const ext = name.split(".").pop()?.toLowerCase() ?? "png";
  const mime =
    ext === "jpg" || ext === "jpeg"
      ? "image/jpeg"
      : ext === "gif"
        ? "image/gif"
        : ext === "webp"
          ? "image/webp"
          : ext === "bmp"
            ? "image/bmp"
            : "image/png";

  const file = new File([bytes], name, { type: mime });
  await loadFromFile(file);
}

async function openImageDialog() {
  if (!isTauri()) {
    els.fileInput.click();
    return;
  }

  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    filters: [
      {
        name: "Images",
        extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"],
      },
    ],
  });

  if (!selected || Array.isArray(selected)) return;
  await loadFromPath(selected);
}

async function saveAsTxt() {
  if (!state.result) return;

  const defaultName = (state.fileName?.replace(/\.[^.]+$/, "") ?? "ascii") + ".txt";

  try {
    if (isTauri()) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      const path = await save({
        defaultPath: defaultName,
        filters: [{ name: "Text", extensions: ["txt"] }],
      });
      if (!path) return;
      await writeTextFile(path, state.result.plain);
    } else {
      downloadText(state.result.plain, defaultName, "text/plain;charset=utf-8");
    }
    showToast("Saved as text");
  } catch (error) {
    console.error(error);
    showToast(saveErrorMessage(error));
  }
}

async function saveAsHtml() {
  if (!state.result) return;

  const defaultName = (state.fileName?.replace(/\.[^.]+$/, "") ?? "ascii") + ".html";

  try {
    if (isTauri()) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      const path = await save({
        defaultPath: defaultName,
        filters: [{ name: "HTML", extensions: ["html"] }],
      });
      if (!path) return;
      await writeTextFile(path, state.result.html);
    } else {
      downloadText(state.result.html, defaultName, "text/html;charset=utf-8");
    }
    showToast("Saved as HTML");
  } catch (error) {
    console.error(error);
    showToast(saveErrorMessage(error));
  }
}

async function saveAsPng() {
  if (!state.result) return;

  const defaultName = (state.fileName?.replace(/\.[^.]+$/, "") ?? "ascii") + ".png";

  try {
    const opts = getOptions();
    const blob = await resultToPngBlob(state.result, {
      colored: opts.colored,
      spaceDensity: opts.spaceDensity,
      transparentFrame: DEFAULT_OPTIONS.transparentFrame,
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());

    if (isTauri()) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeFile } = await import("@tauri-apps/plugin-fs");
      const path = await save({
        defaultPath: defaultName,
        filters: [{ name: "PNG Image", extensions: ["png"] }],
      });
      if (!path) return;
      await writeFile(path, bytes);
    } else {
      downloadBytes(bytes, defaultName, "image/png");
    }
    showToast("Saved as PNG");
  } catch (error) {
    console.error(error);
    showToast(saveErrorMessage(error));
  }
}

async function copyToClipboard() {
  if (!state.result) return;
  await navigator.clipboard.writeText(state.result.plain);
  showToast("Copied to clipboard");
}

function wireEvents() {
  els.btnOpen.addEventListener("click", () => {
    void openImageDialog();
  });
  els.btnCopy.addEventListener("click", () => {
    void copyToClipboard();
  });
  els.btnSaveTxt.addEventListener("click", () => {
    void saveAsTxt();
  });
  els.btnSaveHtml.addEventListener("click", () => {
    void saveAsHtml();
  });
  els.btnSavePng.addEventListener("click", () => {
    void saveAsPng();
  });

  els.fileInput.addEventListener("change", () => {
    const file = els.fileInput.files?.[0];
    if (file) void loadFromFile(file);
    els.fileInput.value = "";
  });

  for (const control of rangeControls) {
    control.input.addEventListener("input", () => {
      updateRangeLabels();
      convertCurrent();
    });
  }

  els.charset.addEventListener("change", convertCurrent);
  els.colored.addEventListener("change", convertCurrent);
  els.dither.addEventListener("change", convertCurrent);
  els.btnAiOptimize.addEventListener("click", () => {
    void runAiOptimize();
  });
  els.aiApiKey.addEventListener("change", () => {
    saveApiKey(els.aiApiKey.value);
  });
  els.btnResetSettings.addEventListener("click", resetAdjustments);

  els.dropZone.addEventListener("click", () => els.fileInput.click());
  els.sourceViewport.addEventListener("click", (event) => {
    if (!state.image && event.target === els.sourceViewport) {
      els.fileInput.click();
    }
  });

  els.dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    els.dropZone.classList.add("drag-over");
    els.sourceViewport.classList.add("drag-over");
  });
  els.dropZone.addEventListener("dragleave", () => {
    els.dropZone.classList.remove("drag-over");
    els.sourceViewport.classList.remove("drag-over");
  });
  els.sourceViewport.addEventListener("dragover", (event) => {
    event.preventDefault();
    els.sourceViewport.classList.add("drag-over");
  });
  els.sourceViewport.addEventListener("dragleave", () => {
    els.sourceViewport.classList.remove("drag-over");
  });
  els.dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    els.dropZone.classList.remove("drag-over");
    els.sourceViewport.classList.remove("drag-over");
    const file = event.dataTransfer?.files[0];
    if (file?.type.startsWith("image/")) {
      void loadFromFile(file);
    }
  });
  els.sourceViewport.addEventListener("drop", (event) => {
    event.preventDefault();
    els.sourceViewport.classList.remove("drag-over");
    const file = event.dataTransfer?.files[0];
    if (file?.type.startsWith("image/")) {
      void loadFromFile(file);
    }
  });
}

window.addEventListener("DOMContentLoaded", () => {
  els.aiApiKey.value = loadApiKey();
  wireEvents();
  applyDefaultsToUi(DEFAULT_OPTIONS);
  updateActionButtons();
  renderOutput();
});
