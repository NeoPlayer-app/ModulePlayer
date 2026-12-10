import { ChiptuneJsPlayer as player } from "../lib/chiptune/chiptune3.js";
import { Visualizer } from "../lib/visualizer/visualizer.js";
import { dnd } from "../lib/chiptune/dnd.js";

const { getCurrentWindow } = window.__TAURI__.window;
const appWindow = getCurrentWindow();

const $ = (e) => document.getElementById(e);
const $$ = (c) => document.querySelectorAll(`.${c}`);

const setAppVersionLabels = async () => {
  const version = await window.__TAURI__.app.getVersion();
  const versionLabel = `v${version}`;
  $("titlebarVersion").textContent = versionLabel;
  $("welcomeVersion").textContent = versionLabel;
  $("aboutVersion").textContent = versionLabel;
  const title = `NeoPlayer ${versionLabel}`;
  document.title = title;
  await appWindow.setTitle(title);
};

setAppVersionLabels().catch((error) => console.error("Could not load application version", error));

const pad = (t) =>
  t
    .split(":")
    .map((v) => String(v).padStart(2, "0"))
    .join(":");

const fmtMSS = (a) => (a - (a %= 60)) / 60 + (a > 9 ? ":" : ":0") + a;

window.ctx = new player();

const canvas = $("moduleVisualizer");
const fullscreenContainer = $("visualizerFullscreen");

let fileName = "";
let fileSize = 0;
let currentPos = 0;
let activeSubsongIndex = -1;
let subsongSelectionInitialized = false;
let activeInstrumentTab = "samples";
let channelRenderToken = 0;
let lastPatternRowKey = "";
let lastPlaybackRefresh = 0;
let playbackRefreshPending = false;
let patternInfo = [];
let currentPatternNumber = -1;
let followPlayingPattern = true;
let activeModArchiveId = null;
let isSeeking = false;
let lastTransportPaint = 0;
let endCleanupTimer = null;
let playbackRun = 0;

const settings = {
  volume: $("cfgVolume"),
  stereo: $("cfgStereo"),
  tempo: $("cfgTempo"),
  pitch: $("cfgPitch"),
  repeat: $("cfgRepeat"),
};

const themeColors = {
  mocha: {
    name: "Catppuccin Mocha",
    colors: {
      bg: "#1e1e2e", bg2: "#181825", panel: "#313244", surface: "#45475a",
      border: "#585b70", cyan: "#94e2d5", blue: "#89b4fa", purple: "#cba6f7",
      red: "#f38ba8", green: "#a6e3a1", text: "#cdd6f4", muted: "#a6adc8", subtle: "#6c7086",
      warning: "#f9e2af",
    },
  },
  latte: {
    name: "Catppuccin Latte",
    colors: {
      bg: "#eff1f5", bg2: "#e6e9ef", panel: "#dce0e8", surface: "#ccd0da",
      border: "#bcc0cc", cyan: "#179299", blue: "#1e66f5", purple: "#8839ef",
      red: "#d20f39", green: "#40a02b", text: "#4c4f69", muted: "#6c6f85", subtle: "#8c8fa1",
      warning: "#df8e1d",
    },
  },
  matrix: {
    name: "Matrix",
    colors: {
      bg: "#050b08", bg2: "#07110b", panel: "#0b1b10", surface: "#12351d",
      border: "#1c5730", cyan: "#00ff66", blue: "#70ff9a", purple: "#27d957",
      red: "#ff5f6d", green: "#00ff66", text: "#c8ffd7", muted: "#66b77e", subtle: "#39724b",
      warning: "#9dffb0",
    },
  },
  dracula: {
    name: "Dracula",
    colors: {
      bg: "#282a36", bg2: "#21222c", panel: "#343746", surface: "#44475a",
      border: "#6272a4", cyan: "#8be9fd", blue: "#8be9fd", purple: "#bd93f9",
      red: "#ff5555", green: "#50fa7b", text: "#f8f8f2", muted: "#c9cbe0", subtle: "#7d829b",
      warning: "#f1fa8c",
    },
  },
  nord: {
    name: "Nord",
    colors: {
      bg: "#2e3440", bg2: "#272d38", panel: "#3b4252", surface: "#434c5e",
      border: "#4c566a", cyan: "#88c0d0", blue: "#81a1c1", purple: "#b48ead",
      red: "#bf616a", green: "#a3be8c", text: "#eceff4", muted: "#d8dee9", subtle: "#7b88a1",
      warning: "#ebcb8b",
    },
  },
  "solarized-light": {
    name: "Solarized Light",
    colors: {
      bg: "#fdf6e3", bg2: "#eee8d5", panel: "#f5efdc", surface: "#e4dcc7",
      border: "#93a1a1", cyan: "#2aa198", blue: "#268bd2", purple: "#6c71c4",
      red: "#dc322f", green: "#859900", text: "#586e75", muted: "#657b83", subtle: "#839496",
      warning: "#b58900",
    },
  },
  "rose-pine": {
    name: "Rose Pine",
    colors: {
      bg: "#191724", bg2: "#1f1d2e", panel: "#26233a", surface: "#312e4a",
      border: "#524f67", cyan: "#9ccfd8", blue: "#c4a7e7", purple: "#c4a7e7",
      red: "#eb6f92", green: "#31748f", text: "#e0def4", muted: "#908caa", subtle: "#6e6a86",
      warning: "#f6c177",
    },
  },
};
const themeColorKeys = Object.keys(themeColors.mocha.colors);
const requiredThemeColorKeys = themeColorKeys.filter((key) => key !== "warning");
let customThemes = [];
try {
  const savedThemes = JSON.parse(localStorage.getItem("neoPlayerCustomThemes") || "[]");
  if (Array.isArray(savedThemes)) customThemes = savedThemes;
} catch { /* Ignore an invalid saved theme list. */ }

const syncVisualizerTheme = () => {
  if (!window.viz) return;
  const styles = getComputedStyle(document.documentElement);
  const color = (name) => styles.getPropertyValue(`--${name}`).trim();
  window.viz.setTheme({
    background: color("bg2"),
    waveform: color("cyan"),
    goniometer: color("purple"),
    spectrum: [
      color("bg2"),
      color("blue"),
      color("purple"),
      color("red"),
      color("warning"),
      color("cyan"),
      color("text"),
    ],
  });
};

const getColorScheme = (hexColor) => {
  let hex = hexColor.slice(1);
  if (hex.length <= 4) hex = [...hex.slice(0, 3)].map((digit) => digit + digit).join("");
  const channels = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.45 ? "light" : "dark";
};

const applyTheme = (id) => {
  const root = document.documentElement;
  const selected = id.startsWith("custom:")
    ? customThemes[Number(id.slice(7))]
    : themeColors[id];
  if (!selected) return false;
  root.removeAttribute("style");
  root.dataset.theme = id.startsWith("custom:") ? "custom" : id;
  root.style.colorScheme = getColorScheme(selected.colors.bg);
  Object.entries(selected.colors).forEach(([key, color]) => root.style.setProperty(`--${key}`, color));
  localStorage.setItem("neoPlayerTheme", id);
  $("themeSelect").value = id;
  syncVisualizerTheme();
  return true;
};

const refreshThemeOptions = () => {
  const select = $("themeSelect");
  select.querySelectorAll("option[data-custom-theme]").forEach((option) => option.remove());
  customThemes.forEach((theme, index) => {
    const option = document.createElement("option");
    option.value = `custom:${index}`;
    option.dataset.customTheme = "true";
    option.textContent = `${theme.name} · Custom`;
    select.append(option);
  });
};

const validateTheme = (theme) => {
  if (
    !theme || typeof theme.name !== "string" || !theme.name.trim() ||
    theme.name.length > 48 || !theme.colors || typeof theme.colors !== "object"
  ) return false;
  const isHexColor = (color) => typeof color === "string" && /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(color);
  return Object.keys(theme.colors).every((key) => themeColorKeys.includes(key)) &&
    requiredThemeColorKeys.every((key) => isHexColor(theme.colors[key])) &&
    (theme.colors.warning === undefined || isHexColor(theme.colors.warning));
};

customThemes = customThemes.filter(validateTheme);
refreshThemeOptions();
const activeThemeId = localStorage.getItem("neoPlayerTheme") || "mocha";
if (!applyTheme(activeThemeId)) applyTheme("mocha");

const saved = JSON.parse(localStorage.getItem("neoPlayerSettings") || "{}");

Object.entries(settings).forEach(([key, el]) => {
  if (saved[key] !== undefined) {
    el.value = saved[key];
  }
});

window.viz = new Visualizer(ctx.gain, canvas, {
  fft: 11,
});
syncVisualizerTheme();

// The visualizer library requests fullscreen on the canvas itself on double-click.
// Fullscreen the container instead so the OSD remains inside the fullscreen tree.
canvas.ondblclick = null;

const setPlayButtonState = (playing) => {
  const button = $("playBtn");
  button.dataset.playing = String(playing);
  button.classList.toggle("active", playing);
  $("playIcon").hidden = playing;
  $("pauseIcon").hidden = !playing;
  button.title = playing ? "Pause" : "Play";
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-pressed", String(playing));
};

const updateSeekProgress = (position) => {
  const seek = $("playbackSeek");
  const duration = Number(seek.max) || 0;
  const current = Math.max(0, Math.min(duration, Number(position) || 0));
  const percent = duration ? (current / duration) * 100 : 0;
  seek.value = String(current);
  seek.style.background = `linear-gradient(to right, var(--purple) 0%, var(--purple) ${percent}%, var(--border) ${percent}%, var(--border) 100%) center / 100% 4px no-repeat`;
};

const saveSettings = () => {
  localStorage.setItem(
    "neoPlayerSettings",
    JSON.stringify({
      volume: Number(settings.volume.value),
      stereo: Number(settings.stereo.value),
      tempo: parseFloat(settings.tempo.value),
      pitch: parseFloat(settings.pitch.value),
      repeat: Number(settings.repeat.value),
    }),
  );
};

const showOSD = () => {
  const osd = $("fullscreenOverlay");
  osd.classList.remove("hidden");
  osd.classList.add("visible");
};

const updateFSInfo = () => {
  $("fsInfo").textContent =
    `${$("modChannels").textContent} CH • ` +
    `${$("modPatterns").textContent} PAT • ` +
    `${pad(fmtMSS(currentPos))} / ${$("modDurTot").textContent}`;
};

const toggleFullscreen = async () => {
  if (!document.fullscreenElement) {
    await fullscreenContainer.requestFullscreen();
  } else {
    await document.exitFullscreen();
  }
};

const updateTitles = () => {
  $$("section-desc").forEach((el) => {
    el.title = el.textContent;
  });
};

const instrumentTabs = [...document.querySelectorAll("[data-instrument-tab]")];

instrumentTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    const selectedTab = tab.dataset.instrumentTab;
    activeInstrumentTab = selectedTab;
    instrumentTabs.forEach((item) => {
      const selected = item === tab;
      item.classList.toggle("active", selected);
      item.setAttribute("aria-selected", String(selected));
    });
    document.querySelectorAll("[data-instrument-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.instrumentPanel !== selectedTab;
    });
    if (selectedTab === "channels") renderChannelList();
    if (selectedTab === "patterns") {
      loadPatternInfo();
      renderCurrentPattern({ pattern: ctx.pattern, row: ctx.row });
    }
  });
});

const detailsTab = $("detailsTab");
const subsongsTab = $("subsongsTab");
const moduleTabs = [...document.querySelectorAll("[data-module-tab]")];

const selectModuleTab = (selectedTab) => {
  moduleTabs.forEach((tab) => {
    const selected = tab === selectedTab;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  document.querySelectorAll("[data-module-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.modulePanel !== selectedTab.dataset.moduleTab;
  });
};

detailsTab.addEventListener("click", () => selectModuleTab(detailsTab));
subsongsTab.addEventListener("click", () => selectModuleTab(subsongsTab));
$("playbackTab").addEventListener("click", (event) => {
  selectModuleTab(event.currentTarget);
  refreshPlaybackState(true);
});

const renderSubsongList = (songs = []) => {
  const list = $("subsongList");
  list.replaceChildren();

  if (!Array.isArray(songs) || songs.length === 0) {
    subsongsTab.hidden = true;
    selectModuleTab(detailsTab);
    activeSubsongIndex = -1;
    return;
  }

  subsongsTab.hidden = false;
  const options = [
    { index: -1, name: "All subsongs" },
    ...songs.map((name, index) => ({ index, name })),
  ];

  options.forEach(({ index, name }) => {
    const option = document.createElement("button");
    const selected = index === activeSubsongIndex;
    option.type = "button";
    option.className = `subsong-option${selected ? " active" : ""}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(selected));
    option.textContent = name;
    option.addEventListener("click", async () => {
      if (index === activeSubsongIndex) return;
      list.querySelectorAll(".subsong-option").forEach((item) => {
        item.disabled = true;
      });
      try {
        const changed = await ctx.selectSubsongAsync(index);
        if (!changed) throw new Error("Could not select this subsong");
        activeSubsongIndex = index;
        list.querySelectorAll(".subsong-option").forEach((item, itemIndex) => {
          const isSelected = options[itemIndex].index === index;
          item.classList.toggle("active", isSelected);
          item.setAttribute("aria-selected", String(isSelected));
        });
        currentPos = 0;
        $("modElapsed").textContent = pad(fmtMSS(0));
        ctx.seek(0);
        refreshPlaybackState(true);
      } catch (error) {
        console.error("Could not select subsong", error);
      } finally {
        list.querySelectorAll(".subsong-option").forEach((item) => {
          item.disabled = false;
        });
      }
    });
    list.append(option);
  });
};

const renderChannelList = async () => {
  const token = ++channelRenderToken;
  const list = $("modChannelList");
  list.replaceChildren();

  try {
    const channels = await ctx.getChannelInfo();
    if (token !== channelRenderToken) return;

    if (!channels.length) {
      list.textContent = "No channels";
      return;
    }

    channels.forEach((channel) => {
      const row = document.createElement("div");
      row.className = "channel-row";

      const name = document.createElement("span");
      name.className = "channel-name";
      name.textContent = channel.name?.trim() || `Channel ${String(channel.index + 1).padStart(2, "0")}`;

      const muteButton = document.createElement("button");
      muteButton.type = "button";
      muteButton.className = "channel-mute-button";
      muteButton.disabled = channel.muted === null;

      const updateButton = () => {
        if (channel.muted === null) {
          muteButton.textContent = "N/A";
          muteButton.setAttribute("aria-pressed", "false");
          muteButton.title = "Channel controls are unavailable";
          return;
        }
        const muted = channel.muted === true;
        muteButton.textContent = muted ? "Muted" : "On";
        muteButton.setAttribute("aria-pressed", String(muted));
        muteButton.title = muted ? "Unmute channel" : "Mute channel";
      };
      updateButton();

      muteButton.addEventListener("click", async () => {
        if (channel.muted === null) return;
        muteButton.disabled = true;
        const nextMuted = !channel.muted;
        try {
          const changed = await ctx.callModuleExtension(
            "interactive",
            "set_channel_mute_status",
            channel.index,
            nextMuted,
          );
          if (changed) channel.muted = nextMuted;
        } catch (error) {
          console.error("Could not update channel mute state", error);
        } finally {
          updateButton();
          muteButton.disabled = channel.muted === null;
        }
      });

      row.append(name, muteButton);
      list.append(row);
    });
  } catch (error) {
    if (token !== channelRenderToken) return;
    list.textContent = "Channel controls unavailable";
    console.error("Could not load channel information", error);
  }
};

const loadPatternInfo = async () => {
  if (!ctx.processNode || !ctx.meta) return;
  try {
    patternInfo = await ctx.getPatternInfo();
    const select = $("patternSelect");
    const previous = Number(select.value);
    select.replaceChildren();
    patternInfo.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.index;
      option.textContent = `${String(item.index + 1).padStart(2, "0")} · ${item.name || `${item.rows} rows`}`;
      select.append(option);
    });
    select.disabled = patternInfo.length === 0;
    if (patternInfo.length) {
      const chosen = patternInfo.some((item) => item.index === previous)
        ? previous
        : Math.max(0, ctx.pattern || 0);
      select.value = String(chosen);
      if (currentPatternNumber !== chosen)
        renderCurrentPattern({ pattern: chosen, row: ctx.row || 0 });
    }
  } catch (error) {
    $("currentPatternInfo").textContent = "Pattern data unavailable";
    console.error("Could not load pattern information", error);
  }
};

const renderCurrentPattern = async ({ pattern, row } = {}) => {
  const grid = $("currentPatternRow");
  if (!Number.isInteger(pattern) || pattern < 0) {
    $("currentPatternInfo").textContent = "Load a module to inspect patterns.";
    grid.replaceChildren();
    return;
  }
  const info = patternInfo[pattern];
  const rowCount = info?.rows || 0;
  if (!rowCount) return;
  const selectedRow = Math.max(
    0,
    Math.min(Number.isInteger(row) ? row : 0, rowCount - 1),
  );
  currentPatternNumber = pattern;
  $("patternSelect").value = String(pattern);
  const rowSelect = $("patternRowSelect");
  if (
    rowSelect.options.length !== rowCount ||
    rowSelect.dataset.pattern !== String(pattern)
  ) {
    rowSelect.replaceChildren();
    for (let index = 0; index < rowCount; index++) {
      const option = document.createElement("option");
      option.value = index;
      option.textContent = String(index).padStart(3, "0");
      rowSelect.append(option);
    }
    rowSelect.dataset.pattern = String(pattern);
  }
  rowSelect.disabled = false;
  rowSelect.value = String(selectedRow);
  const key = `${pattern}:${selectedRow}`;
  if (key === lastPatternRowKey) return;
  lastPatternRowKey = key;
  const playingHere = ctx.pattern === pattern;
  $("currentPatternInfo").textContent =
    `${info?.name ? `${info.name} · ` : ""}${rowCount} rows${playingHere ? ` · now ${String((ctx.row || 0) + 1).padStart(2, "0")}` : ""}`;
  try {
    const channels = await ctx.formatPatternRow(pattern, selectedRow);
    if (key !== lastPatternRowKey) return;
    grid.replaceChildren();
    const names = ctx.meta?.song?.channels || [];
    channels.forEach(({ channel, formatted, highlight }) => {
      const channelRow = document.createElement("div");
      channelRow.className = "pattern-channel-row";
      const channelNumber = document.createElement("span");
      channelNumber.className = "pattern-row-number";
      channelNumber.textContent = String(channel + 1).padStart(2, "0");
      const channelName = document.createElement("span");
      channelName.className = "pattern-channel-name";
      channelName.textContent =
        names[channel]?.trim() || `Channel ${String(channel + 1).padStart(2, "0")}`;
      const cell = document.createElement("code");
      cell.className = "pattern-cell";
      cell.title = highlight || `Channel ${channel + 1}`;
      cell.textContent = formatted || "··········";
      channelRow.append(channelNumber, channelName, cell);
      grid.append(channelRow);
    });
  } catch (error) {
    if (key !== lastPatternRowKey) return;
    grid.textContent = "Pattern data unavailable";
    console.error("Could not format pattern row", error);
  }
};

$("patternSelect").addEventListener("change", () => {
  followPlayingPattern = false;
  $("patternFollow").classList.remove("active");
  $("patternFollow").setAttribute("aria-pressed", "false");
  lastPatternRowKey = "";
  renderCurrentPattern({ pattern: Number($("patternSelect").value), row: 0 });
});

$("patternRowSelect").addEventListener("change", () => {
  followPlayingPattern = false;
  $("patternFollow").classList.remove("active");
  $("patternFollow").setAttribute("aria-pressed", "false");
  lastPatternRowKey = "";
  renderCurrentPattern({
    pattern: Number($("patternSelect").value),
    row: Number($("patternRowSelect").value),
  });
});

$("patternFollow").addEventListener("click", () => {
  followPlayingPattern = !followPlayingPattern;
  $("patternFollow").classList.toggle("active", followPlayingPattern);
  $("patternFollow").setAttribute("aria-pressed", String(followPlayingPattern));
  if (followPlayingPattern) {
    lastPatternRowKey = "";
    renderCurrentPattern({ pattern: ctx.pattern, row: ctx.row });
  }
});

const refreshPlaybackState = async (force = false) => {
  const now = Date.now();
  if (
    !ctx.processNode ||
    !ctx.meta ||
    playbackRefreshPending ||
    (!force && now - lastPlaybackRefresh < 1000)
  )
    return;
  playbackRefreshPending = true;
  lastPlaybackRefresh = now;

  try {
    const state = await ctx.getPlaybackState();
    $("playOrder").textContent = state.order >= 0 ? state.order + 1 : "—";
    $("playPatternRow").textContent =
      state.pattern >= 0 && state.row >= 0
        ? `${state.pattern + 1} / ${state.row + 1}`
        : "—";
    $("playSpeed").textContent = state.speed > 0 ? state.speed : "—";
    const tempo = state.tempoExact || state.tempo;
    $("playTempo").textContent =
      tempo > 0 ? `${Number(tempo).toFixed(2)} BPM` : "—";
    $("playChannels").textContent = state.currentPlayingChannels;
    $("playEstimatedTempo").textContent =
      state.estimatedBpm > 0
        ? `${Number(state.estimatedBpm).toFixed(2)} BPM`
        : "—";
    if (activeInstrumentTab === "patterns") {
      if (followPlayingPattern)
        renderCurrentPattern({ pattern: state.pattern, row: state.row });
    }
  } catch (error) {
    console.error("Could not refresh playback state", error);
  } finally {
    playbackRefreshPending = false;
  }
};

const playModule = (buffer, source = {}) => {
  cancelEndCleanup();
  ctx.meta = null;
  ctx.duration = 0;
  currentPos = 0;
  activeSubsongIndex = -1;
  activeModArchiveId = source.modArchiveId || null;
  subsongSelectionInitialized = false;
  lastPatternRowKey = "";
  currentPatternNumber = -1;
  patternInfo = [];
  channelRenderToken++;
  $("patternSelect").replaceChildren(new Option("Loading patterns…", ""));
  $("patternSelect").disabled = true;
  $("playState").textContent = "Loading";
  setPlayButtonState(true);
  $("playbackSeek").max = "0";
  updateSeekProgress(0);
  $("playbackSeek").disabled = true;
  $("modarchiveNotice").hidden = !activeModArchiveId;
  if (activeModArchiveId) {
    $("modarchiveNotice").textContent = `Mod Archive ID ${activeModArchiveId}: support uses a public download endpoint and may stop working at any time.`;
    $("modarchiveNotice").title = $("modarchiveNotice").textContent;
  }
  $("samplesTab").click();
  ctx.play(buffer);
};

const cancelEndCleanup = () => {
  playbackRun++;
  if (endCleanupTimer !== null) {
    clearTimeout(endCleanupTimer);
    endCleanupTimer = null;
  }
};

const resetModuleUi = () => {
  cancelEndCleanup();
  fileName = "";
  fileSize = 0;
  currentPos = 0;
  activeSubsongIndex = -1;
  subsongSelectionInitialized = false;
  activeModArchiveId = null;
  patternInfo = [];
  currentPatternNumber = -1;
  lastPatternRowKey = "";
  channelRenderToken++;
  ctx.meta = null;
  ctx.duration = 0;

  ["fileName", "fileSize", "modTitle", "modArtist", "fileFormat", "modTracker", "modChannels", "modPatterns", "modInstruments", "modSamples"].forEach((id) => {
    $(id).textContent = "Unknown";
  });
  $("modInst").textContent = "None";
  $("modSampleList").textContent = "None";
  $("modChannelList").replaceChildren();
  $("subsongList").replaceChildren();
  subsongsTab.hidden = true;
  $("modDurTot").textContent = pad(fmtMSS(0));
  $("modElapsed").textContent = pad(fmtMSS(0));
  $("playState").textContent = "Stopped";
  $("playOrder").textContent = "—";
  $("playPatternRow").textContent = "—";
  $("playSpeed").textContent = "—";
  $("playTempo").textContent = "—";
  $("playChannels").textContent = "—";
  $("playEstimatedTempo").textContent = "—";
  $("fsTitle").textContent = "Untitled";
  $("fsTracker").textContent = "Unknown";
  $("fsInfo").textContent = "";
  $("modarchiveNotice").hidden = true;
  $("emptyStateMessage").textContent = "";
  $("emptyState").hidden = false;
  $("patternSelect").replaceChildren(new Option("—", ""));
  $("patternSelect").disabled = true;
  $("patternRowSelect").replaceChildren(new Option("—", ""));
  $("patternRowSelect").disabled = true;
  $("currentPatternInfo").textContent = "Load a module to inspect patterns.";
  $("currentPatternRow").replaceChildren();
  setPlayButtonState(false);
  $("playbackSeek").max = "0";
  updateSeekProgress(0);
  $("playbackSeek").disabled = true;
  $("urlOverlay").classList.add("hidden");
  $("emptyModuleUrl").value = "";
  $("urlModalMessage").textContent = "";
  $("samplesTab").click();
  detailsTab.click();
};

document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) {
    $("fullscreenOverlay").classList.add("hidden");
    $("fullscreenOverlay").classList.remove("visible");
    return;
  }

  showOSD();
});

document.addEventListener("keydown", async (event) => {
  if (event.key === "Escape") {
    $("settingsOverlay").classList.add("hidden");
    $("urlOverlay").classList.add("hidden");
    closeAboutModal();
  }
  if (event.key === "F11" || event.code === "KeyF") {
    event.preventDefault();
    await toggleFullscreen();
  }

  if (event.code === "Space") {
    event.preventDefault();
    $("playBtn").click();
  }
});

$("fsExitButton").addEventListener("click", async () => {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
  }
});

canvas.addEventListener("click", async () => {
  if (!document.fullscreenElement) {
    await fullscreenContainer.requestFullscreen();
  }
});

fullscreenContainer.addEventListener("mousemove", () => {
  if (document.fullscreenElement) {
    showOSD();
  }
});

const handleSeekWheel = (e) => {
  e.preventDefault();

  const STEP = e.shiftKey
    ? 30
    : Math.max(1, Math.round(Math.abs(e.deltaY) / 25));

  const durationText = $("modDurTot").textContent;
  const [min, sec] = durationText.split(":").map(Number);

  const maxPos = min * 60 + sec;

  let newPos = currentPos + (e.deltaY > 0 ? STEP : -STEP);

  newPos = Math.max(0, Math.min(newPos, maxPos));

  ctx.seek(newPos);

  if (document.fullscreenElement) {
    showOSD();
  }
};

document
  .querySelector(".time .left")
  ?.addEventListener("wheel", handleSeekWheel, {
    passive: false,
  });

fullscreenContainer.addEventListener("wheel", handleSeekWheel, {
  passive: false,
});

ctx.onInitialized(() => {
  ctx.setVol(Number(settings.volume.value));
  ctx.setStereoSeparation(Number(settings.stereo.value));
  ctx.setTempo(parseFloat(settings.tempo.value));
  ctx.setPitch(parseFloat(settings.pitch.value));
  ctx.setRepeatCount(Number(settings.repeat.value));

  dnd(window, (file) => {
    playModule(file);
  });
});

$("openFileBtn").addEventListener("click", () => {
  $("fileInput").click();
});

$("fileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  fileName = file.name;
  fileSize = file.size;

  const reader = new FileReader();

  reader.onload = () => {
    playModule(reader.result);
  };

  reader.readAsArrayBuffer(file);
});

ctx.onProgress((pos) => {
  if (!ctx.meta) return;
  if ($("playBtn").dataset.playing !== "false") {
    $("playState").textContent = "Playing";
    setPlayButtonState(true);
  }
  currentPos = Number(pos.pos) || 0;
  const now = performance.now();
  if (!isSeeking && now - lastTransportPaint >= 33) {
    lastTransportPaint = now;
    $("modElapsed").textContent = pad(fmtMSS(Math.round(currentPos)));
    updateSeekProgress(currentPos);
    updateFSInfo();
  }
  refreshPlaybackState();
  if (activeInstrumentTab === "patterns") {
    renderCurrentPattern({ pattern: pos.pattern, row: pos.row });
  }
});

ctx.onEnded(() => {
  if (activeSubsongIndex === -1) {
    if (endCleanupTimer !== null) return;
    $("playState").textContent = "Ended";
    setPlayButtonState(false);
    const endedPlayback = playbackRun;
    endCleanupTimer = setTimeout(() => {
      endCleanupTimer = null;
      if (endedPlayback !== playbackRun || activeSubsongIndex !== -1) return;
      ctx.stop();
      resetModuleUi();
    }, 1000);
    return;
  }
  $("playState").textContent = "Ended";
  setPlayButtonState(false);
});

ctx.onError((error) => {
  $("playState").textContent = "Error";
  setPlayButtonState(false);
  $("emptyStateMessage").textContent = error.message || "This module could not be played.";
  console.error("Module playback failed", error);
});

ctx.onMetadata((meta) => {
  $("emptyState").hidden = true;
  $("emptyStateMessage").textContent = "";
  const instruments = meta.song.instruments || [];
  const samples = meta.song.samples || [];
  const formatList = (items) =>
    items
      .map((line, i) => `${String(i + 1).padStart(2, "0")}: ${line}`)
      .join("\n");

  $("fileName").textContent = fileName;
  $("fileSize").textContent = `${fileSize} B`;
  $("fileFormat").textContent = meta.type_long;
  $("modTracker").textContent = meta.tracker || "Unknown";
  $("modTitle").textContent = meta.title || "Untitled";
  $("modArtist").textContent = meta.artist || "Unknown";
  $("modInstruments").textContent = instruments.length;
  $("modSamples").textContent = samples.length;
  $("modChannels").textContent = meta.song.channels?.length || 0;
  $("modPatterns").textContent = meta.song.patterns?.length || 0;
  $("modInst").textContent = formatList(instruments) || "None";
  $("modSampleList").textContent = formatList(samples) || "None";

  if (meta.songs?.length > 1 && !subsongSelectionInitialized) {
    subsongSelectionInitialized = true;
    ctx.selectSubsong(-1);
  }
  if ($("playState").textContent === "Loading")
    $("playState").textContent = "Playing";

  renderSubsongList(meta.songs);
  lastPatternRowKey = "";
  if (activeInstrumentTab === "channels") renderChannelList();
  if (activeInstrumentTab === "patterns") loadPatternInfo();
  refreshPlaybackState(true);
  $("fsTitle").textContent = meta.title || fileName || "Untitled";
  $("fsTracker").textContent = `${fileName} • ${meta.tracker || "Unknown"}`;
  $("fsInfo").textContent = updateFSInfo();
  $("modDurTot").textContent = pad(fmtMSS(Math.round(meta.dur)));
  $("playbackSeek").max = String(Math.max(0, Number(meta.dur) || 0));
  updateSeekProgress(0);
  lastTransportPaint = 0;
  $("playbackSeek").disabled = !(Number(meta.dur) > 0);
  if (document.fullscreenElement) {
    showOSD();
  }

  updateTitles();
});

$("playBtn").addEventListener("click", () => {
  if (!ctx.meta) return;
  ctx.togglePause();
  const playing = $("playBtn").dataset.playing !== "true";
  setPlayButtonState(playing);
  $("playState").textContent = playing ? "Playing" : "Paused";

  if (document.fullscreenElement) {
    showOSD();
  }
});

$("playbackSeek").addEventListener("input", (event) => {
  isSeeking = true;
  const position = Number(event.target.value) || 0;
  updateSeekProgress(position);
  $("modElapsed").textContent = pad(fmtMSS(Math.round(position)));
});

$("playbackSeek").addEventListener("change", (event) => {
  currentPos = Number(event.target.value) || 0;
  updateSeekProgress(currentPos);
  $("modElapsed").textContent = pad(fmtMSS(Math.round(currentPos)));
  ctx.seek(currentPos);
  isSeeking = false;
});

$("playbackSeek").addEventListener("pointercancel", () => {
  isSeeking = false;
  updateSeekProgress(currentPos);
  $("modElapsed").textContent = pad(fmtMSS(Math.round(currentPos)));
});

$("stopBtn").addEventListener("click", () => {
  ctx.stop();
  isSeeking = false;
  resetModuleUi();
});

$("rewindBtn").addEventListener("click", () => {
  ctx.seek(currentPos - 10);
});

$("forwardBtn").addEventListener("click", () => {
  ctx.seek(currentPos + 10);
});

$("titlebar-minimize").addEventListener("click", () => appWindow.minimize());

$("titlebar-close").addEventListener("click", () => appWindow.close());

$("settingsBtn")?.addEventListener("click", () =>
  $("settingsOverlay").classList.remove("hidden"),
);

$("settingsOverlay")?.addEventListener("click", (e) => {
  if (e.target === $("settingsOverlay")) {
    $("settingsOverlay").classList.add("hidden");
  }
});

$("aboutBtn").addEventListener("click", () => {
  $("aboutOverlay").classList.remove("hidden");
  $("closeAboutBtn").focus();
});

const closeAboutModal = () => {
  const wasOpen = !$("aboutOverlay").classList.contains("hidden");
  $("aboutOverlay").classList.add("hidden");
  if (wasOpen) $("aboutBtn").focus();
};

$("closeAboutBtn").addEventListener("click", closeAboutModal);

$("aboutOverlay").addEventListener("click", async (event) => {
  if (event.target === $("aboutOverlay")) {
    closeAboutModal();
    return;
  }
  const link = event.target instanceof Element ? event.target.closest("a[data-external]") : null;
  if (!link) return;
  event.preventDefault();
  try {
    await window.__TAURI__.opener.openUrl(link.href);
  } catch (error) {
    console.error("Could not open external link", error);
  }
});

$("urlOverlay").addEventListener("click", (event) => {
  if (event.target === $("urlOverlay")) $("urlOverlay").classList.add("hidden");
});
$("cancelUrlLoad").addEventListener("click", () => $("urlOverlay").classList.add("hidden"));

$("emptyOpenFile").addEventListener("click", () => $("fileInput").click());
$("emptySettings").addEventListener("click", () => $("settingsOverlay").classList.remove("hidden"));
$("emptyUrlToggle").addEventListener("click", () => {
  $("urlModalMessage").textContent = "";
  $("urlOverlay").classList.remove("hidden");
  $("emptyModuleUrl").focus();
});

$("emptyUrlForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("emptyModuleUrl").value.trim();
  const message = $("urlModalMessage");
  const modArchiveId = /^\d+$/.test(input) ? input : null;
  try {
    let url;
    if (modArchiveId) {
      const endpoint = new URL("https://api.modarchive.org/downloads.php");
      endpoint.searchParams.set("moduleid", modArchiveId);
      url = endpoint.href;
      message.textContent = `Mod Archive ID ${modArchiveId}: this API may stop working at any time. Loading…`;
    } else {
      const parsed = new URL(input);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error("Enter an HTTP(S) URL or a numeric Mod Archive ID.");
      url = parsed.href;
      message.textContent = "Loading module…";
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Server returned ${response.status}`);
    const buffer = await response.arrayBuffer();
    const parsed = new URL(url);
    fileName = modArchiveId
      ? `ModArchive-${modArchiveId}`
      : decodeURIComponent(parsed.pathname.split("/").pop() || parsed.hostname);
    fileSize = buffer.byteLength;
    playModule(buffer, {modArchiveId});
    $("urlOverlay").classList.add("hidden");
    message.textContent = "";
  } catch (error) {
    message.textContent = `Could not load this URL: ${error.message}`;
  }
});

$("themeSelect").addEventListener("change", (event) => applyTheme(event.target.value));
$("installThemeBtn").addEventListener("click", () => $("themeImportInput").click());
$("themeImportInput").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const theme = JSON.parse(await file.text());
    if (!validateTheme(theme)) throw new Error("Theme JSON needs a name and a valid hex value for every palette color.");
    theme.name = theme.name.trim();
    const duplicate = customThemes.findIndex((item) => item.name.toLowerCase() === theme.name.toLowerCase());
    if (duplicate >= 0) customThemes[duplicate] = theme;
    else customThemes.push(theme);
    localStorage.setItem("neoPlayerCustomThemes", JSON.stringify(customThemes));
    refreshThemeOptions();
    const index = duplicate >= 0 ? duplicate : customThemes.length - 1;
    applyTheme(`custom:${index}`);
    $("themeMessage").textContent = `${theme.name} installed.`;
  } catch (error) {
    $("themeMessage").textContent = error.message || "Could not install this theme.";
  } finally {
    event.target.value = "";
  }
});

$("exportThemeBtn").addEventListener("click", () => {
  const id = $("themeSelect").value;
  const theme = id.startsWith("custom:") ? customThemes[Number(id.slice(7))] : themeColors[id];
  if (!theme) return;
  const file = new Blob([JSON.stringify(theme, null, 2)], {type: "application/json"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `${theme.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  $("themeMessage").textContent = `${theme.name} exported as a shareable JSON file.`;
});

settings.volume.addEventListener("input", () => {
  const value = Number(settings.volume.value);

  ctx.setVol(value);

  $("cfgVolumeValue").textContent = `${Math.round(value * 100)}%`;

  saveSettings();
});

settings.stereo.addEventListener("input", () => {
  const value = Number(settings.stereo.value);

  ctx.setStereoSeparation(value);

  $("cfgStereoValue").textContent = `${value}%`;

  saveSettings();
});

settings.tempo.addEventListener("input", () => {
  const value = settings.tempo.value;

  ctx.setTempo(value);

  $("cfgTempoValue").textContent = `${Number(value).toFixed(2)}x`;

  saveSettings();
});

settings.pitch.addEventListener("input", () => {
  const value = settings.pitch.value;

  ctx.setPitch(value);

  $("cfgPitchValue").textContent = `${Number(value).toFixed(2)}x`;

  saveSettings();
});

settings.repeat.addEventListener("change", () => {
  ctx.setRepeatCount(Number(settings.repeat.value));
  saveSettings();
});

updateTitles();
