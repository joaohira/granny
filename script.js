const defaultPalette = ["#F2C14E", "#FF7A59", "#5A76FF", "#F4EFE7", "#1B1B25"];

const controlsList = document.getElementById("controlsList");
const previewKnot = document.getElementById("previewKnot");
const paletteSummary = document.getElementById("paletteSummary");
const swatchGrid = document.getElementById("swatchGrid");
const statusMessage = document.getElementById("statusMessage");
const colorRowTemplate = document.getElementById("colorRowTemplate");
const addColorButton = document.getElementById("addColorButton");
const randomizeButton = document.getElementById("randomizeButton");
const previewModeButton = document.getElementById("previewModeButton");
const previewModeKicker = document.getElementById("previewModeKicker");
const previewModeTitle = document.getElementById("previewModeTitle");
const previewModeNote = document.getElementById("previewModeNote");
const copyPaletteButton = document.getElementById("copyPaletteButton");
const storageKey = "granny-hex-studio-state";

let palette = [...defaultPalette];
let previewSeed = Math.floor(Math.random() * 4294967295);
let previewMode = "mosaic";
let backgroundIndex = palette.length - 1;
const combinationHistory = new Map();

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function rotateColors(colors, offset) {
  if (!colors.length) {
    return [];
  }

  const normalizedOffset = offset % colors.length;
  return [...colors.slice(normalizedOffset), ...colors.slice(0, normalizedOffset)];
}

function pickColorSeries(colors, random, count = 6) {
  const base = colors.length ? colors : defaultPalette;
  const shuffled = [...base].sort(() => random() - 0.5);

  while (shuffled.length < count) {
    shuffled.push(shuffled[shuffled.length % base.length]);
  }

  return shuffled.slice(0, count);
}

function getPaletteKey(colors = palette, mode = previewMode) {
  return `${mode}|${colors.join("|")}`;
}

function createPreviewPlan(colors, seed, mode) {
  const visualPalette = colors.length ? colors : [...defaultPalette];
  const random = createSeededRandom(hashString(`${mode}|${visualPalette.join("|")}|${seed}`));
  const tileCount = 100;
  const tiles = [];

  for (let index = 0; index < tileCount; index += 1) {
    const series = pickColorSeries(rotateColors(visualPalette, index % visualPalette.length), random, 6);
    const shuffledSeries = rotateColors(series, Math.floor(random() * series.length));
    tiles.push(shuffledSeries);
  }

  const signature = `${mode}|${tiles.map((series) => series.join(",")).join("|")}`;
  return { tiles, signature };
}

function createPetalRing(color, count, radius, width, height, rotationOffset, topOffset = 0) {
  const ring = document.createElement("div");
  ring.className = "sunburst-ring";

  for (let petalIndex = 0; petalIndex < count; petalIndex += 1) {
    const petal = document.createElement("div");
    petal.className = "sunburst-petal";
    petal.style.setProperty("--petal-color", color);
    petal.style.width = `${width}%`;
    petal.style.height = `${height}%`;
    petal.style.left = "50%";
    petal.style.top = `calc(50% - ${topOffset}%)`;
    petal.style.transform = `translate(-50%, -50%) rotate(${rotationOffset + (360 / count) * petalIndex}deg) translateY(-${radius}%)`;
    ring.appendChild(petal);
  }

  return ring;
}

function updatePreviewModeUI() {
  const modeCopy =
    previewMode === "sunburst"
      ? {
          kicker: "Sunburst",
          title: "Camadas florais em granny square",
          note: "Núcleo, cinco camadas florais e a borda fechando o square.",
          button: "Modo: Sunburst",
        }
      : {
          kicker: "Mosaico",
          title: "Combinações aleatórias dos squares",
          note: "Cada clique reorganiza as camadas usando a mesma paleta base.",
          button: "Modo: Mosaico",
        };

  previewModeKicker.textContent = modeCopy.kicker;
  previewModeTitle.textContent = modeCopy.title;
  previewModeNote.textContent = modeCopy.note;
  previewModeButton.textContent = modeCopy.button;
  previewModeButton.setAttribute("aria-pressed", previewMode === "sunburst" ? "true" : "false");
}

function normalizeHex(value) {
  const trimmed = value.trim().replace(/^#/, "").toUpperCase();
  if (/^[0-9A-F]{3}$/.test(trimmed)) {
    return `#${trimmed
      .split("")
      .map((character) => character + character)
      .join("")}`;
  }

  if (/^[0-9A-F]{6}$/.test(trimmed)) {
    return `#${trimmed}`;
  }

  return null;
}

function loadSavedState() {
  try {
    const rawState = window.localStorage.getItem(storageKey);
    if (!rawState) {
      return;
    }

    const parsedState = JSON.parse(rawState);

    if (Array.isArray(parsedState.palette)) {
      const restoredPalette = parsedState.palette
        .map((hex) => normalizeHex(String(hex)))
        .filter(Boolean);

      if (restoredPalette.length >= 3) {
        palette = restoredPalette;
      }
    }

    if (parsedState.mode === "sunburst" || parsedState.mode === "mosaic") {
      previewMode = parsedState.mode;
    }

    if (Number.isInteger(parsedState.backgroundIndex)) {
      backgroundIndex = parsedState.backgroundIndex;
    }
  } catch {
    window.localStorage.removeItem(storageKey);
  }

  backgroundIndex = Math.min(Math.max(backgroundIndex, 0), Math.max(palette.length - 1, 0));
}

function saveState() {
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ palette, mode: previewMode, backgroundIndex }),
    );
  } catch {
    setStatus("Não foi possível salvar a paleta neste navegador.", "warn");
  }
}

function getBackgroundColor() {
  return palette[backgroundIndex] ?? palette[palette.length - 1] ?? defaultPalette[0];
}

function setBackgroundIndex(nextIndex) {
  if (!palette.length) {
    backgroundIndex = 0;
    return;
  }

  backgroundIndex = Math.min(Math.max(nextIndex, 0), palette.length - 1);
  saveState();
  renderPreview();
  renderPaletteSummary();
  renderSwatchGrid();
}

function readableTextColor(hex) {
  const match = normalizeHex(hex);
  if (!match) {
    return "#ffffff";
  }

  const red = Number.parseInt(match.slice(1, 3), 16);
  const green = Number.parseInt(match.slice(3, 5), 16);
  const blue = Number.parseInt(match.slice(5, 7), 16);
  const luminance = (red * 299 + green * 587 + blue * 114) / 1000;
  return luminance > 150 ? "#16161d" : "#ffffff";
}

function setStatus(message, tone = "good") {
  statusMessage.textContent = message;
  statusMessage.classList.remove("status-good", "status-warn");
  statusMessage.classList.add(tone === "warn" ? "status-warn" : "status-good");
}

function renderPreview() {
  previewKnot.innerHTML = "";

  const visualPalette = palette.length ? palette : [...defaultPalette];
  const { tiles, signature } = createPreviewPlan(visualPalette, previewSeed, previewMode);
  const paletteKey = getPaletteKey(visualPalette, previewMode);
  const history = combinationHistory.get(paletteKey) ?? new Set();
  history.add(signature);
  combinationHistory.set(paletteKey, history);

  const mosaic = document.createElement("div");
  mosaic.className = "preview-mosaic";
  mosaic.dataset.mode = previewMode;

  for (let index = 0; index < tiles.length; index += 1) {
    const tile = document.createElement("article");
    tile.className = previewMode === "sunburst" ? "preview-tile preview-tile--sunburst" : "preview-tile";

    let shuffledSeries = tiles[index];
    const backgroundColor = getBackgroundColor();

    tile.style.setProperty("--tile-background", backgroundColor);

    if (shuffledSeries[0] === backgroundColor) {
      shuffledSeries[0] = shuffledSeries[4];
    }

    // shuffledSeries = ['#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']; // Example colors for demonstration

    tile.style.setProperty("--tile-outermost", shuffledSeries[0]);
    tile.style.setProperty("--tile-outer", shuffledSeries[1]);
    tile.style.setProperty("--tile-middle", shuffledSeries[2]);
    tile.style.setProperty("--tile-inner", shuffledSeries[3]);
    tile.style.setProperty("--tile-innermost", shuffledSeries[4]);
    tile.style.setProperty("--tile-core", shuffledSeries[5]);

    if (previewMode === "sunburst") {
      const frame = document.createElement("div");
      frame.className = "sunburst-frame";

      const outerPetals =   createPetalRing(shuffledSeries[0], 16, 0, 10, 16, 0, 2.5);
      const outerRing =     createPetalRing(shuffledSeries[0], 16, 150, 10, 22, -20, 7);
      const middleRing =    createPetalRing(shuffledSeries[1], 16, 100, 11, 24, 15, 7.5);
      const innerRing =     createPetalRing(shuffledSeries[2], 16, 60, 12, 26, 27, 10);
      const innerCoreRing = createPetalRing(shuffledSeries[3], 16, 0, 13, 28, 0, 12.5);

      const core = document.createElement("div");
      core.className = "sunburst-core";
      core.style.background = shuffledSeries[4];

      tile.append(frame, outerPetals, outerRing, middleRing, innerRing, innerCoreRing, core);
      mosaic.appendChild(tile);
      continue;
    }

    const outermost = document.createElement("div");
    outermost.className = "tile-ring tile-ring-outermost";

    const outer = document.createElement("div");
    outer.className = "tile-ring tile-ring-outer";

    const middle = document.createElement("div");
    middle.className = "tile-ring tile-ring-middle";

    const inner = document.createElement("div");
    inner.className = "tile-ring tile-ring-inner";

    const innerMost = document.createElement("div");
    innerMost.className = "tile-ring tile-ring-innermost";

    const core = document.createElement("div");
    core.className = "tile-core";

    tile.append(outermost, outer, middle, inner, innerMost, core);
    mosaic.appendChild(tile);
  }

  previewKnot.appendChild(mosaic);
}

function renderPaletteSummary() {
  paletteSummary.innerHTML = "";
  palette.forEach((hex, index) => {
    const pill = document.createElement("span");
    pill.className = index === backgroundIndex ? "summary-pill summary-pill--background" : "summary-pill";
    pill.innerHTML = `<span class="summary-dot" style="background:${hex}"></span>${index + 1} · ${hex}`;
    paletteSummary.appendChild(pill);
  });
}

function renderSwatchGrid() {
  const combined = [
    { label: "Central", color: palette[0] ?? defaultPalette[0] },
    { label: "Contraste", color: palette[1] ?? defaultPalette[1] },
    { label: "Profundidade", color: palette[2] ?? defaultPalette[2] },
    { label: "Acabamento", color: palette[3] ?? defaultPalette[3] },
  ];

  swatchGrid.innerHTML = "";

  combined.forEach((entry) => {
    const card = document.createElement("div");
    card.className = "mini-card";
    card.innerHTML = `
      <div>
        <div class="label">${entry.label}</div>
        <strong>${entry.color}</strong>
      </div>
      <div class="mini-chip" style="background:${entry.color}; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.18);"></div>
    `;
    swatchGrid.appendChild(card);
  });
}

function syncFromInputs() {
  const inputs = controlsList.querySelectorAll("input[data-index]");
  const nextPalette = [];
  let hasInvalid = false;

  inputs.forEach((input) => {
    const normalized = normalizeHex(input.value);
    if (normalized) {
      nextPalette.push(normalized);
      input.classList.remove("invalid");
      const chip = input.closest(".color-row")?.querySelector(".swatch-chip");
      if (chip) {
        chip.style.background = normalized;
      }
    } else {
      hasInvalid = true;
      input.classList.add("invalid");
    }
  });

  if (nextPalette.length) {
    palette = nextPalette;
  }

  backgroundIndex = Math.min(backgroundIndex, palette.length - 1);

  saveState();

  if (hasInvalid) {
    setStatus("Há um hex inválido na lista.", "warn");
  } else {
    setStatus("Paleta atualizada em tempo real.");
  }

  renderPreview();
  renderPaletteSummary();
  renderSwatchGrid();
}

function wireRowInteractions(row, index) {
  const input = row.querySelector("input");
  const chip = row.querySelector(".swatch-chip");
  const backgroundCheckbox = row.querySelector(".background-checkbox");
  const moveUp = row.querySelector(".move-up");
  const moveDown = row.querySelector(".move-down");
  const remove = row.querySelector(".remove");

  input.dataset.index = String(index);
  input.value = palette[index];
  chip.style.background = palette[index];
  chip.style.color = readableTextColor(palette[index]);
  backgroundCheckbox.checked = index === backgroundIndex;

  input.addEventListener("input", () => {
    const normalized = normalizeHex(input.value);
    if (normalized) {
      input.classList.remove("invalid");
      chip.style.background = normalized;
      palette[index] = normalized;
      saveState();
      renderPreview();
      renderPaletteSummary();
      renderSwatchGrid();
      setStatus("Paleta atualizada em tempo real.");
    } else {
      input.classList.add("invalid");
      setStatus("Digite um hex válido para continuar.", "warn");
    }
  });

  backgroundCheckbox.addEventListener("change", () => {
    if (!backgroundCheckbox.checked && index === backgroundIndex) {
      backgroundCheckbox.checked = true;
      return;
    }

    if (backgroundCheckbox.checked) {
      setBackgroundIndex(index);
      renderControls();
      setStatus("Cor do fundo atualizada.");
    }
  });

  chip.addEventListener("click", () => {
    const picker = document.createElement("input");
    picker.type = "color";
    picker.value = normalizeHex(input.value) ?? palette[index];
    picker.style.position = "fixed";
    picker.style.left = "-9999px";
    document.body.appendChild(picker);
    picker.addEventListener("input", () => {
      input.value = picker.value.toUpperCase();
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    picker.click();
    window.setTimeout(() => picker.remove(), 0);
  });

  moveUp.addEventListener("click", () => moveColor(index, index - 1));
  moveDown.addEventListener("click", () => moveColor(index, index + 1));
  remove.addEventListener("click", () => removeColor(index));
}

function renderControls() {
  controlsList.innerHTML = "";
  palette.forEach((_, index) => {
    const fragment = colorRowTemplate.content.cloneNode(true);
    const row = fragment.querySelector(".color-row");
    wireRowInteractions(row, index);
    controlsList.appendChild(fragment);
  });
}

function refresh() {
  renderControls();
  renderPreview();
  renderPaletteSummary();
  renderSwatchGrid();
}

function moveColor(fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= palette.length || fromIndex === toIndex) {
    return;
  }

  const nextPalette = [...palette];
  const [moved] = nextPalette.splice(fromIndex, 1);
  nextPalette.splice(toIndex, 0, moved);
  palette = nextPalette;
  if (backgroundIndex === fromIndex) {
    backgroundIndex = toIndex;
  } else if (fromIndex < backgroundIndex && toIndex >= backgroundIndex) {
    backgroundIndex -= 1;
  } else if (fromIndex > backgroundIndex && toIndex <= backgroundIndex) {
    backgroundIndex += 1;
  }
  saveState();
  refresh();
  setStatus("Cores reorganizadas.");
}

function removeColor(index) {
  if (palette.length <= 3) {
    setStatus("Mantenha pelo menos três cores na paleta.", "warn");
    return;
  }

  if (index === backgroundIndex) {
    backgroundIndex = Math.max(0, Math.min(index, palette.length - 2));
  } else if (index < backgroundIndex) {
    backgroundIndex -= 1;
  }

  palette = palette.filter((_, currentIndex) => currentIndex !== index);
  backgroundIndex = Math.min(backgroundIndex, palette.length - 1);
  saveState();
  refresh();
  setStatus("Cor removida da composição.");
}

function addColor(hex = "#E7B7A6") {
  const normalized = normalizeHex(hex) ?? "#E7B7A6";
  palette = [...palette, normalized];
  saveState();
  refresh();
  setStatus("Nova cor adicionada.");
}

function rerollPreview() {
  const visualPalette = palette.length ? palette : [...defaultPalette];
  const paletteKey = getPaletteKey(visualPalette, previewMode);
  const history = combinationHistory.get(paletteKey) ?? new Set();
  const maxAttempts = 40;
  let nextSeed = previewSeed;
  let nextPlan = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    nextSeed = Math.floor(Math.random() * 4294967295);
    nextPlan = createPreviewPlan(visualPalette, nextSeed, previewMode);
    if (!history.has(nextPlan.signature)) {
      break;
    }
    nextPlan = null;
  }

  if (!nextPlan) {
    setStatus("Não encontrei uma combinação nova para essa paleta.", "warn");
    return;
  }

  previewSeed = nextSeed;
  renderPreview();
  setStatus("Nova combinação gerada.");
}

function togglePreviewMode() {
  previewMode = previewMode === "mosaic" ? "sunburst" : "mosaic";
  saveState();
  updatePreviewModeUI();
  renderPreview();
  setStatus(previewMode === "sunburst" ? "Modo sunburst ativado." : "Modo mosaico ativado.");
}

async function copyPalette() {
  const text = palette.join(" \n");
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Hex copiados para a área de transferência.");
  } catch {
    setStatus("Não foi possível copiar automaticamente.", "warn");
  }
}

addColorButton.addEventListener("click", () => addColor());
randomizeButton.addEventListener("click", rerollPreview);
previewModeButton.addEventListener("click", togglePreviewMode);
copyPaletteButton.addEventListener("click", copyPalette);

loadSavedState();
updatePreviewModeUI();
refresh();
saveState();
