import { useEffect, useRef, useState } from "react";
import axios from "axios";
import JSZip from "jszip";
import { loadProject, saveProject } from "../utils/projectStorage";
import {
  Plus, FileDown, FileText, Combine, CheckSquare, BookOpen, Play,
  Settings2, Wand2, RotateCcw, Globe, Tag, Users, MapPin,
  Image as ImageIcon, X, Search, Copy, Trash2,
  Loader2, AlertTriangle, Clock, ArrowRight, Save, ListChecks,
  UploadCloud, History, FileArchive, RefreshCw, Filter, ArrowUpDown,
  ArrowRightLeft, GripVertical, Zap, Hash, Award, Square, Palette,
  ScrollText, FolderPlus, ChevronDown, Music2, Pause, Volume2,
  VolumeX, Repeat2, FolderOpen, BellRing
} from "lucide-react";

const STATUS_META = {
  completed: { label: "Hoàn thành", color: "#35D0BA", icon: CheckSquare },
  processing: { label: "Đang dịch", color: "#7C6CF6", icon: Loader2 },
  error: { label: "Lỗi", color: "#FF5C5C", icon: AlertTriangle },
  pending: { label: "Chờ dịch", color: "#5B6472", icon: Clock },
};

const FILTERS = [
  { id: "all", label: "Tất cả" },
  { id: "completed", label: "Hoàn thành" },
  { id: "processing", label: "Đang dịch" },
  { id: "error", label: "Lỗi" },
  { id: "pending", label: "Chờ dịch" },
];

const STATUS_ORDER = { error: 0, processing: 1, pending: 2, completed: 3 };
const API_BASE = "http://localhost:8000";
// Giới hạn 50k ký tự và tối đa 3 chương mỗi lượt để ưu tiên độ ổn định,
// tránh request quá lớn hoặc phản hồi bị cắt giữa chừng.
const MAX_BATCH_CHARS = 50_000;
const MAX_BATCH_CHAPTERS = 3;


const VN_THEMES = {
  ember: {
    name: "Ember Night",
    description: "Tím hoàng hôn · cam ma thuật",
    accent: "#FF8A5B",
    accent2: "#8B7CFF",
    accentSoft: "rgba(255,138,91,0.18)",
    glow: "rgba(139,124,255,0.28)",
    line: "rgba(139,124,255,0.24)",
    panel: "rgba(12,16,25,0.86)",
    panelStrong: "rgba(13,17,28,0.94)",
    background: "radial-gradient(circle at 12% 8%, rgba(139,124,255,0.20), transparent 31%), radial-gradient(circle at 88% 18%, rgba(255,138,91,0.16), transparent 28%), radial-gradient(circle at 48% 96%, rgba(53,208,186,0.09), transparent 36%), linear-gradient(135deg, #080A12 0%, #090C17 52%, #070A0F 100%)",
  },
  sakura: {
    name: "Sakura Dream",
    description: "Hồng hoa anh đào · đêm tím",
    accent: "#FF7FB2",
    accent2: "#A98BFF",
    accentSoft: "rgba(255,127,178,0.18)",
    glow: "rgba(255,127,178,0.25)",
    line: "rgba(255,127,178,0.24)",
    panel: "rgba(18,13,24,0.86)",
    panelStrong: "rgba(20,14,27,0.94)",
    background: "radial-gradient(circle at 18% 12%, rgba(255,127,178,0.20), transparent 30%), radial-gradient(circle at 80% 18%, rgba(169,139,255,0.17), transparent 30%), radial-gradient(circle at 70% 90%, rgba(255,191,214,0.09), transparent 36%), linear-gradient(135deg, #0D0912 0%, #120B19 52%, #08090F 100%)",
  },
  azure: {
    name: "Azure Moon",
    description: "Trăng xanh · thủy tinh",
    accent: "#68D7FF",
    accent2: "#7C8CFF",
    accentSoft: "rgba(104,215,255,0.17)",
    glow: "rgba(104,215,255,0.24)",
    line: "rgba(104,215,255,0.22)",
    panel: "rgba(8,16,25,0.87)",
    panelStrong: "rgba(8,18,29,0.94)",
    background: "radial-gradient(circle at 76% 10%, rgba(104,215,255,0.20), transparent 29%), radial-gradient(circle at 22% 24%, rgba(124,140,255,0.16), transparent 31%), radial-gradient(circle at 45% 95%, rgba(53,208,186,0.10), transparent 36%), linear-gradient(135deg, #06101A 0%, #071420 52%, #060A10 100%)",
  },
};


const LOG_META = {
  info: { label: "INFO", color: "#8B96AA" },
  start: { label: "START", color: "#8B7CFF" },
  success: { label: "DONE", color: "#35D0BA" },
  warning: { label: "WAIT", color: "#F5A623" },
  error: { label: "ERROR", color: "#FF5C5C" },
};

const formatDuration = (seconds) => {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  if (value < 60) return `${value}s`;
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  if (minutes < 60) return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const minuteRest = minutes % 60;
  return minuteRest ? `${hours}h ${minuteRest}m` : `${hours}h`;
};

const formatUpdatedTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
};

const escapeXml = (value = "") => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&apos;");

const dataUrlToBytes = (dataUrl) => {
  const [header, base64] = dataUrl.split(",", 2);
  if (!header || !base64) return null;
  const mime = header.match(/^data:([^;]+);base64$/)?.[1] || "image/jpeg";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const extension = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : mime.includes("gif") ? "gif" : "jpg";
  return { bytes, mime, extension };
};


const normalizeHeadingKey = (value) => String(value || "")
  .normalize("NFKC")
  .toLocaleLowerCase("vi")
  .replace(/[“”„‟"'’`*_#()[\]{}]/g, "")
  .replace(/_/g, " ")
  .replace(/\s+/g, " ")
  .replace(/[.:;,\-–—]+$/g, "")
  .trim();

const stripChapterPrefix = (value) => {
  let text = String(value || "").trim();

  // Có file bị lồng nhiều tiền tố, ví dụ:
  // "Chương 3: Chương 2: Học viện tinh linh".
  // Gỡ lặp nhiều lần để title cuối chỉ còn tên chương thật.
  for (let index = 0; index < 8; index += 1) {
    const next = text
      .replace(/^(?:chương|chapter)\b\s*(?:\d+|[ivxlcdm]+)?\s*[:.\-–—]?\s*/i, "")
      .replace(/^(?:phần|part)\b\s*(?:\d+|[ivxlcdm]+)?\s*[:.\-–—]?\s*/i, "")
      .trim();
    if (next === text) break;
    text = next;
  }

  return text;
};

const cleanChapterTitle = (value) => {
  const original = String(value || "").replace(/\r\n?/g, "\n").split("\n")[0].trim();
  const cleaned = stripChapterPrefix(original)
    .replace(/\s*\[?epub\]?\s*$/i, "")
    .replace(/[_.-]+$/g, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || original || "Không tiêu đề";
};

const chapterHeading = (chapter, translated = false) => {
  const title = translated && chapter?.translatedTitle
    ? chapter.translatedTitle
    : chapter?.title;
  return cleanChapterTitle(title || `Mục EPUB ${Number(chapter?.num) || 1}`);
};

const chapterItemLabel = (chapter) => `Mục EPUB ${Number(chapter?.num) || 1}`;

const firstContentLine = (value) => String(value || "")
  .replace(/\r\n?/g, "\n")
  .split("\n")
  .find((line) => line.trim())
  ?.trim() || "";

const chapterNavigationLabel = (chapter) => {
  const translatedHeading = firstContentLine(chapter?.transText);
  if (isChapterHeadingLine(translatedHeading)) return translatedHeading;
  return chapterHeading(chapter, true) || chapterItemLabel(chapter);
};

// Tên hàm được giữ lại để không phải đổi hàng loạt chỗ gọi cũ.
// Từ v8.4, nội dung chương là nguồn chuẩn: không dò, không xóa và không đổi dòng đầu.
const stripLeadingChapterHeadings = (value) => String(value || "")
  .replace(/\r\n?/g, "\n")
  .replace(/\u00a0/g, " ")
  .replace(/[ \t]+\n/g, "\n")
  .replace(/\n{4,}/g, "\n\n\n")
  .trim();

// Không tự chèn tiêu đề do app đoán nữa. Nếu EPUB có heading ở đầu nội dung,
// heading đó sẽ được gửi cho model, dịch và xuất ra nguyên vị trí.
const withSingleChapterHeading = (value) => stripLeadingChapterHeadings(value);

const sanitizeChapterRecord = (chapter, fallbackNum = 1) => {
  const num = Number(chapter?.num) || fallbackNum;
  const originalTitle = String(chapter?.title || "").trim();
  const originalTranslatedTitle = String(chapter?.translatedTitle || "").trim();
  const rawText = stripLeadingChapterHeadings(chapter?.rawText || "");
  const transText = stripLeadingChapterHeadings(chapter?.transText || "");

  return {
    ...chapter,
    num,
    // Title chỉ là nhãn hiển thị. Không dùng nó để sửa hoặc cắt phần thân chương.
    title: cleanChapterTitle(originalTitle || `Chương ${num}`),
    originalTitle: originalTitle || undefined,
    importedTitle: originalTitle || undefined,
    headingAliases: originalTitle ? [originalTitle] : [],
    translatedTitle: originalTranslatedTitle || undefined,
    status: chapter?.status === "processing" ? "pending" : (chapter?.status || "pending"),
    rawText,
    transText: transText || undefined,
    raw: rawText.length,
    trans: transText ? transText.length : null,
  };
};

const shouldStopTranslationQueue = (message) => {
  const text = String(message || "").toLocaleLowerCase("vi");
  return [
    "429", "quota", "resource_exhausted", "rate limit", "hết lượt", "hết hạn mức",
    "billing", "api key", "permission_denied", "401", "403", "503", "unavailable",
    "quá tải", "not found", "không tồn tại",
  ].some((keyword) => text.includes(keyword));
};

const shouldIgnoreChapterCardClick = (event) => {
  const target = event.target;
  return Boolean(target?.closest?.(
    'button, a, input, textarea, select, summary, [data-no-card-select], [contenteditable="true"]',
  ));
};

const normalizeManualChapter = (titleInput, textInput) => {
  const body = stripLeadingChapterHeadings(textInput);
  const firstLine = body.split("\n").find((line) => line.trim())?.trim() || "";
  const title = String(titleInput || "").trim() || cleanChapterTitle(firstLine) || "Không tiêu đề";

  return {
    title,
    body,
  };
};

const extractTranslatedTitleFromEditor = (value, chapter) => {
  const firstLine = String(value || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .find((line) => line.trim())
    ?.trim();
  if (!firstLine || !/^(?:chương|chapter)\b/i.test(firstLine)) {
    return chapter?.translatedTitle;
  }
  const title = stripChapterPrefix(firstLine);
  return title ? cleanChapterTitle(title) : chapter?.translatedTitle;
};

const splitLongWordLine = (line) => {
  const text = String(line || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  if (text.length <= 95) return [text];

  const chunks = text
    .match(/[^.!?…。！？]+(?:[.!?…。！？]+[”"’')\]]*|$)/g)
    ?.map((part) => part.trim())
    .filter(Boolean) || [text];

  if (chunks.length <= 1) return [text];

  const lines = [];
  let buffer = "";
  chunks.forEach((chunk) => {
    const candidate = buffer ? `${buffer} ${chunk}` : chunk;
    if (candidate.length > 120 && buffer) {
      lines.push(buffer);
      buffer = chunk;
    } else {
      buffer = candidate;
    }
  });
  if (buffer) lines.push(buffer);
  return lines;
};

const normalizeWordExportLines = (value) => {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => splitLongWordLine(line));
};


const isSceneBreakLine = (value) => {
  const text = String(value || "").trim();
  return /^([.。．·•*＊\-—–~＝=_]){1,20}$/.test(text) || /^\.{3,}$/.test(text);
};

const isChapterHeadingLine = (value) => /^(?:chương|chapter|phần|part|prologue|epilogue|mở đầu|ngoại truyện|kết chương)\b/i.test(String(value || "").trim());

const cleanOnlyExtraBlankLines = (value) => {
  const lines = String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd());

  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  if (!lines.length) return "";

  const nonEmptyCount = lines.filter((line) => line.trim()).length;
  const blankCount = lines.filter((line) => !line.trim()).length;

  // Chỉ coi là lỗi khi bản dịch có dấu hiệu "mỗi đoạn bị chèn 1 dòng trắng".
  // Nếu văn bản chỉ có vài chỗ xuống dòng để ngắt cảnh, sẽ giữ lại.
  const suspiciousEveryParagraphSpacing = nonEmptyCount >= 6 && blankCount >= Math.max(3, Math.floor(nonEmptyCount * 0.45));

  const output = [];
  let blankRun = 0;
  let previousText = "";

  lines.forEach((line) => {
    const currentText = line.trim();
    if (!currentText) {
      blankRun += 1;
      return;
    }

    if (blankRun > 0 && output.length) {
      const shouldKeepBlank = suspiciousEveryParagraphSpacing
        ? isSceneBreakLine(previousText) || isSceneBreakLine(currentText) || isChapterHeadingLine(previousText)
        : true;

      if (shouldKeepBlank && output.at(-1) !== "") output.push("");
    }

    output.push(line);
    previousText = currentText;
    blankRun = 0;
  });

  while (output.length && !output.at(-1).trim()) output.pop();
  return output.join("\n").replace(/\n{3,}/g, "\n\n").trim();
};

const packTranslationBatches = (items) => {
  const batches = [];
  let current = [];
  let currentChars = 0;
  items.forEach((item) => {
    const size = (item.rawText || "").length;
    if (current.length > 0 && (current.length >= MAX_BATCH_CHAPTERS || currentChars + size > MAX_BATCH_CHARS)) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += size;
  });
  if (current.length) batches.push(current);
  return batches;
};

const BGM_DB_NAME = "ln-translator-public-bgm";
const BGM_DB_VERSION = 1;
const BGM_STORE_NAME = "audio";
const BGM_RECORD_KEY = "current-track";

const openBgmDatabase = () => new Promise((resolve, reject) => {
  const request = window.indexedDB.open(BGM_DB_NAME, BGM_DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(BGM_STORE_NAME)) db.createObjectStore(BGM_STORE_NAME);
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Không mở được kho BGM."));
});

const loadSavedBgm = async () => {
  const db = await openBgmDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(BGM_STORE_NAME, "readonly");
      const request = transaction.objectStore(BGM_STORE_NAME).get(BGM_RECORD_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Không đọc được BGM đã lưu."));
    });
  } finally {
    db.close();
  }
};

const saveBgm = async (file) => {
  const db = await openBgmDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(BGM_STORE_NAME, "readwrite");
      transaction.objectStore(BGM_STORE_NAME).put({
        name: file.name,
        type: file.type || "audio/mpeg",
        blob: file,
        updatedAt: Date.now(),
      }, BGM_RECORD_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("Không lưu được BGM."));
      transaction.onabort = () => reject(transaction.error || new Error("Đã hủy lưu BGM."));
    });
  } finally {
    db.close();
  }
};

const removeSavedBgm = async () => {
  const db = await openBgmDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(BGM_STORE_NAME, "readwrite");
      transaction.objectStore(BGM_STORE_NAME).delete(BGM_RECORD_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("Không xóa được BGM."));
    });
  } finally {
    db.close();
  }
};

export default function TranslationStudio() {
  const [activeTab, setActiveTab] = useState("chapters");
  const [selectedModels, setSelectedModels] = useState(["gemini-3.5-flash"]);
  const [editorChapter, setEditorChapter] = useState(null);
  const [editorText, setEditorText] = useState("");
  const [chapters, setChapters] = useState([]);
  const [checkedIds, setCheckedIds] = useState([1, 2]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState("idle"); // idle | uploading | done | error
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortByStatus, setSortByStatus] = useState(false);
  const [draggedId, setDraggedId] = useState(null);
  const [showReplace, setShowReplace] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [replaceMsg, setReplaceMsg] = useState("");
  const [analyzeMode, setAnalyzeMode] = useState("full");
  const [analyzeStatus, setAnalyzeStatus] = useState("idle"); // idle | analyzing | done
  const [restoreMsg, setRestoreMsg] = useState("");

  const [analyzeError, setAnalyzeError] = useState("");
  const [promptText, setPromptText] = useState("");
  const [glossaryText, setGlossaryText] = useState("");
  const [translating, setTranslating] = useState(false);
  const [analyzeStage, setAnalyzeStage] = useState(""); // "extracting" | "merging"
  const [analyzeProgress, setAnalyzeProgress] = useState({ done: 0, total: 0 });
  const [analyzeJobId, setAnalyzeJobId] = useState(null);
  const [analyzeModelInfo, setAnalyzeModelInfo] = useState("");
  const [translationProgress, setTranslationProgress] = useState({ done: 0, total: 0 });
  const [backendOnline, setBackendOnline] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState("loading");
  const hydratedRef = useRef(false);
  const stopTranslationRef = useRef(false);
  const translationAbortRef = useRef(null);

  const [themeId, setThemeId] = useState(() => window.localStorage.getItem("ln-translator-public-theme") || "ember");
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showTranslationLog, setShowTranslationLog] = useState(false);
  const [translationLogs, setTranslationLogs] = useState(() => ([{
    id: "boot",
    time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    type: "info",
    message: "Translation Studio đã sẵn sàng.",
  }]));
  const [, setTranslationTiming] = useState({ avgSeconds: 0, samples: 0 });

  const [showBgmPanel, setShowBgmPanel] = useState(false);
  const [bgmName, setBgmName] = useState("");
  const [bgmUrl, setBgmUrl] = useState("");
  const [bgmIsPlaying, setBgmIsPlaying] = useState(false);
  const [bgmMuted, setBgmMuted] = useState(false);
  const [bgmError, setBgmError] = useState("");
  const [bgmVolume, setBgmVolume] = useState(() => {
    const saved = window.localStorage.getItem("ln-translator-public-bgm-volume");
    if (saved === null) return 0.35;
    const stored = Number(saved);
    return Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 0.35;
  });
  const [bgmLoop, setBgmLoop] = useState(() => window.localStorage.getItem("ln-translator-public-bgm-loop") !== "false");
  const [sfxEnabled, setSfxEnabled] = useState(() => window.localStorage.getItem("ln-translator-public-sfx") !== "false");
  const audioRef = useRef(null);
  const bgmInputRef = useRef(null);
  const bgmObjectUrlRef = useRef("");
  const audioContextRef = useRef(null);

  const appendTranslationLog = (type, message) => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      type,
      message,
    };
    setTranslationLogs((prev) => [entry, ...prev].slice(0, 120));
  };

  const playNotificationTone = async (kind) => {
    if (!sfxEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
      const context = audioContextRef.current;
      if (context.state === "suspended") await context.resume();

      const patterns = {
        batch: [[660, 0.07], [880, 0.10]],
        complete: [[523, 0.07], [659, 0.08], [784, 0.16]],
        error: [[230, 0.13], [180, 0.18]],
      };
      const notes = patterns[kind] || patterns.batch;
      let cursor = context.currentTime + 0.02;
      notes.forEach(([frequency, duration]) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = kind === "error" ? "triangle" : "sine";
        oscillator.frequency.setValueAtTime(frequency, cursor);
        gain.gain.setValueAtTime(0.0001, cursor);
        gain.gain.exponentialRampToValueAtTime(kind === "error" ? 0.075 : 0.055, cursor + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, cursor + duration);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(cursor);
        oscillator.stop(cursor + duration + 0.025);
        cursor += duration + 0.035;
      });
    } catch (error) {
      console.debug("Không phát được âm báo:", error);
    }
  };

  const releaseBgmObjectUrl = () => {
    if (bgmObjectUrlRef.current) {
      URL.revokeObjectURL(bgmObjectUrlRef.current);
      bgmObjectUrlRef.current = "";
    }
  };

  const applyBgmBlob = (blob, name) => {
    const audio = audioRef.current;
    if (audio) audio.pause();
    releaseBgmObjectUrl();
    const nextUrl = URL.createObjectURL(blob);
    bgmObjectUrlRef.current = nextUrl;
    setBgmUrl(nextUrl);
    setBgmName(name || "BGM local");
    setBgmIsPlaying(false);
    setBgmError("");
    if (audio) {
      audio.src = nextUrl;
      audio.load();
    }
    return nextUrl;
  };

  const handleBgmFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const supported = file.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
    if (!supported) {
      setBgmError("Chỉ nhận file nhạc MP3, WAV, OGG, M4A, AAC hoặc FLAC.");
      return;
    }
    if (file.size > 180 * 1024 * 1024) {
      setBgmError("File nhạc lớn hơn 180 MB. Hãy chọn bản nhẹ hơn để trình duyệt không ì.");
      return;
    }

    const nextUrl = applyBgmBlob(file, file.name);
    try {
      await saveBgm(file);
    } catch (error) {
      console.error(error);
      setBgmError("Nhạc vẫn phát trong phiên này nhưng trình duyệt không lưu được file.");
    }

    try {
      const audio = audioRef.current;
      if (audio) {
        audio.src = nextUrl;
        audio.volume = bgmMuted ? 0 : bgmVolume;
        audio.loop = bgmLoop;
        await audio.play();
      }
    } catch (error) {
      console.debug("Trình duyệt chưa cho phát ngay:", error);
    }
  };

  const toggleBgmPlayback = async () => {
    if (!bgmUrl) {
      bgmInputRef.current?.click();
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    try {
      if (audio.paused) await audio.play();
      else audio.pause();
      setBgmError("");
    } catch (error) {
      console.error(error);
      setBgmError("Không phát được file này. Thử chọn một file MP3/WAV/OGG khác.");
    }
  };

  const clearBgm = async () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    releaseBgmObjectUrl();
    setBgmUrl("");
    setBgmName("");
    setBgmIsPlaying(false);
    setBgmError("");
    try {
      await removeSavedBgm();
    } catch (error) {
      console.error("Không xóa được BGM đã lưu:", error);
    }
  };

  const runAnalyze = async () => {
    if (chapters.length === 0) return;
    setAnalyzeStatus("analyzing");
    setAnalyzeError("");
    setAnalyzeModelInfo("");
    setAnalyzeStage("extracting");
    setAnalyzeProgress({ done: 0, total: 0 });

    try {
      const startRes = await axios.post(`${API_BASE}/bible/generate/start`, {
        chapters: chapters.map((c) => c.rawText || ""),
        mode: analyzeMode,
        sample_size: 50,
        models: selectedModels.length ? selectedModels : ["gemini-3.5-flash"],
      });
      const jobId = startRes.data.job_id;
      setAnalyzeJobId(jobId);

      const poll = async () => {
        try {
          const { data: job } = await axios.get(`${API_BASE}/bible/generate/status/${jobId}`);
          setAnalyzeStage(job.stage);
          setAnalyzeProgress(job.progress || { done: 0, total: 0 });

          if (job.status === "done") {
            setPromptText(job.result.prompt || "");
            setGlossaryText(job.result.glossary || "");
            setAnalyzeModelInfo(`Đã quét bằng ${(job.result.extract_models || []).join(", ") || "model ưu tiên"}; hợp nhất bằng ${job.result.merge_model}.`);
            setAnalyzeStatus("done");
            setAnalyzeJobId(null);
            return;
          }
          if (job.status === "error" || job.status === "cancelled") {
            setAnalyzeError(job.error || "Lỗi không rõ nguyên nhân.");
            setAnalyzeStatus("error");
            setAnalyzeJobId(null);
            return;
          }
          window.setTimeout(poll, 1200);
        } catch (err) {
          console.error(err);
          setAnalyzeError("Mất kết nối tới backend khi đang hỏi tiến độ.");
          setAnalyzeStatus("error");
          setAnalyzeJobId(null);
        }
      };
      poll();
    } catch (err) {
      console.error(err);
      setAnalyzeError(err.response?.data?.detail || "Không gọi được backend. Kiểm tra terminal backend và API key mới.");
      setAnalyzeStatus("error");
      setAnalyzeJobId(null);
    }
  };

  const cancelAnalyze = async () => {
    if (!analyzeJobId) return;
    try {
      await axios.post(`${API_BASE}/bible/generate/cancel/${analyzeJobId}`);
    } catch (err) {
      console.error(err);
    }
    setAnalyzeStatus("idle");
    setAnalyzeJobId(null);
    setAnalyzeError("");
  };

  const translateTargets = async (targets, sourceLabel = "hàng đợi") => {
    if (!targets.length || translating) return;
    const preparedTargets = targets.map((chapter, index) => sanitizeChapterRecord(chapter, index + 1));
    const batches = packTranslationBatches(preparedTargets);
    stopTranslationRef.current = false;
    setTranslating(true);
    setTranslationProgress({ done: 0, total: preparedTargets.length });
    setRestoreMsg(`Bắt đầu dịch ${preparedTargets.length} chương từ ${sourceLabel}.`);
    appendTranslationLog("start", `Bắt đầu ${sourceLabel}: ${preparedTargets.length} chương, chia thành ${batches.length} lượt.`);

    let attemptedCount = 0;
    let stoppedEarly = false;

    for (const batch of batches) {
      if (stopTranslationRef.current) {
        stoppedEarly = true;
        break;
      }

      const batchIds = batch.map((item) => item.id);
      const originalStatusById = new Map(batch.map((item) => [item.id, item.status]));
      const controller = new AbortController();
      translationAbortRef.current = controller;

      setChapters((prev) => prev.map((chapter) => (
        batchIds.includes(chapter.id)
          ? { ...chapter, status: "processing", error: undefined }
          : chapter
      )));

      const batchStartedAt = performance.now();
      appendTranslationLog(
        "info",
        `Đang dịch Chương ${batch.map((chapter) => chapter.num).join(", ")} bằng ${selectedModels[0] || "model mặc định"}.`,
      );

      try {
        const { data } = await axios.post(`${API_BASE}/translate/batch`, {
          chapters: batch.map((chapter) => ({
            id: chapter.id,
            title: cleanChapterTitle(chapter.title),
            text: chapter.rawText || "",
          })),
          prompt_context: promptText,
          glossary: glossaryText,
          models: selectedModels.length ? selectedModels : ["gemini-3.5-flash"],
        }, { signal: controller.signal });

        if (stopTranslationRef.current) {
          stoppedEarly = true;
          setChapters((prev) => prev.map((chapter) => (
            batchIds.includes(chapter.id)
              ? {
                  ...chapter,
                  status: originalStatusById.get(chapter.id) || (chapter.transText ? "completed" : "pending"),
                  error: undefined,
                }
              : chapter
          )));
          setRestoreMsg("Đã dừng dịch theo yêu cầu. Chương đang gọi sẽ không bị ghi đè.");
          break;
        }

        setChapters((prev) => prev.map((chapter) => {
          if (!batchIds.includes(chapter.id)) return chapter;
          const translated = data.results[String(chapter.id)];
          const translatedTitle = data.titles?.[String(chapter.id)];
          const cleanedTranslation = translated
            ? cleanOnlyExtraBlankLines(translated)
            : "";
          return cleanedTranslation
            ? {
                ...chapter,
                title: cleanChapterTitle(chapter.title),
                translatedTitle: translatedTitle
                  ? cleanChapterTitle(translatedTitle)
                  : chapter.translatedTitle,
                rawText: chapter.rawText || "",
                status: "completed",
                transText: cleanedTranslation,
                trans: cleanedTranslation.length,
                model: data.model_used,
                clean: 100,
                updatedAt: new Date().toISOString(),
                error: undefined,
              }
            : { ...chapter, status: "error", error: "Model không trả nội dung cho chương này." };
        }));

        const elapsedSeconds = Math.max((performance.now() - batchStartedAt) / 1000, 0.1);
        const successfulCount = batch.filter((chapter) => Boolean(data.results?.[String(chapter.id)])).length;
        if (successfulCount > 0) {
          const secondsPerChapter = elapsedSeconds / successfulCount;
          setTranslationTiming((prev) => {
            const samples = prev.samples + successfulCount;
            const avgSeconds = ((prev.avgSeconds * prev.samples) + (secondsPerChapter * successfulCount)) / samples;
            return { avgSeconds, samples };
          });
        }
        appendTranslationLog(
          successfulCount === batch.length ? "success" : "warning",
          `Xong ${successfulCount}/${batch.length} chương trong ${formatDuration(elapsedSeconds)} · ${data.model_used || "model không rõ"}.`,
        );
        if (successfulCount > 0) playNotificationTone("batch");
      } catch (err) {
        console.error(err);
        const cancelled = axios.isCancel?.(err) || err.code === "ERR_CANCELED" || stopTranslationRef.current;
        if (cancelled) {
          stoppedEarly = true;
          setChapters((prev) => prev.map((chapter) => (
            batchIds.includes(chapter.id)
              ? {
                  ...chapter,
                  status: originalStatusById.get(chapter.id) || (chapter.transText ? "completed" : "pending"),
                  error: undefined,
                }
              : chapter
          )));
          setRestoreMsg("Đã dừng dịch theo yêu cầu. Chương đang gọi sẽ không bị ghi đè.");
          appendTranslationLog("warning", "Đã dừng hàng đợi theo yêu cầu; kết quả lượt đang gọi bị bỏ qua.");
          break;
        }

        const message = err.response?.data?.detail || err.message || "Lỗi dịch không xác định.";
        appendTranslationLog("error", `Lỗi Chương ${batch.map((chapter) => chapter.num).join(", ")}: ${message}`);
        playNotificationTone("error");
        setChapters((prev) => prev.map((chapter) => (
          batchIds.includes(chapter.id)
            ? { ...chapter, status: "error", error: message }
            : chapter
        )));

        if (shouldStopTranslationQueue(message)) {
          stoppedEarly = true;
          attemptedCount += batch.length;
          setTranslationProgress({ done: Math.min(attemptedCount, preparedTargets.length), total: preparedTargets.length });
          const remaining = Math.max(preparedTargets.length - attemptedCount, 0);
          setRestoreMsg(`Đã dừng hàng đợi vì quota/model/API gặp lỗi. Còn ${remaining} chương chưa gọi.`);
          appendTranslationLog("warning", `Hàng đợi tự dừng; còn ${remaining} chương chưa gọi.`);
          break;
        }
      } finally {
        if (translationAbortRef.current === controller) translationAbortRef.current = null;
      }

      attemptedCount += batch.length;
      setTranslationProgress({ done: Math.min(attemptedCount, preparedTargets.length), total: preparedTargets.length });
    }

    if (!stoppedEarly) {
      setRestoreMsg(`Đã xử lý xong ${preparedTargets.length} chương trong ${sourceLabel}.`);
      appendTranslationLog("success", `Hoàn tất ${sourceLabel}: ${preparedTargets.length} chương.`);
      playNotificationTone("complete");
    }
    translationAbortRef.current = null;
    stopTranslationRef.current = false;
    setTranslating(false);
  };

  const stopTranslation = () => {
    if (!translating) return;
    stopTranslationRef.current = true;
    translationAbortRef.current?.abort();
    setRestoreMsg("Đang dừng dịch...");
    appendTranslationLog("warning", "Đã nhận lệnh dừng; đang đóng lượt hiện tại.");
  };

  // Nút Play: tự chạy toàn bộ chương Chờ dịch/Lỗi theo thứ tự, mỗi lượt tối đa 3 chương.
  const handleStartTranslate = async () => {
    if (translating) {
      stopTranslation();
      return;
    }
    const targets = chapters.filter((chapter) => ["pending", "error"].includes(chapter.status));
    if (targets.length === 0) {
      alert("Không còn chương Chờ dịch / Lỗi để chạy tự động.");
      return;
    }
    await translateTargets(targets, "chế độ tự động");
  };

  // Nút riêng: dịch đúng các chương đang tick, kể cả chương đã dịch để ghi đè bản cũ.
  const handleTranslateSelected = async () => {
    const targets = chapters.filter((chapter) => checkedIds.includes(chapter.id) && chapter.status !== "processing");
    if (targets.length === 0) {
      alert("Chưa tick chương nào để dịch.");
      return;
    }
    const overwriteCount = targets.filter((chapter) => chapter.transText).length;
    if (overwriteCount > 0 && !confirm(`Có ${overwriteCount} chương đã có bản dịch. Dịch lại sẽ ghi đè bản cũ. Tiếp tục?`)) return;
    await translateTargets(targets, "các chương đã chọn");
  };

  // ===== TẢI FILE (Raw / Gộp / Epub) =====
  const downloadTextFile = (filename, content) => {
    const blob = new Blob(["\uFEFF" + content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadRaw = () => {
    const targets = chapters.filter((c) => checkedIds.includes(c.id));
    if (targets.length === 0) return alert("Chưa tick chương nào.");
    const content = targets
      .map((chapter) => withSingleChapterHeading(chapter.rawText || "(không có nội dung raw)", chapter))
      .join("\r\n\r\n" + "=".repeat(40) + "\r\n\r\n");
    downloadTextFile(`raw-${Date.now()}.txt`, content);
  };

  const handleDownloadMerged = () => {
    const targets = chapters.filter((c) => checkedIds.includes(c.id));
    if (targets.length === 0) return alert("Chưa tick chương nào.");
    const missing = targets.filter((c) => !c.transText);
    if (missing.length > 0 && !confirm(`${missing.length} chương chưa dịch xong, vẫn tải phần đã có?`)) return;
    const content = targets
      .map((chapter) => withSingleChapterHeading(chapter.transText || "(chưa dịch)", chapter, true))
      .join("\r\n\r\n\r\n");
    downloadTextFile(`ban-dich-gop-${Date.now()}.txt`, content);
  };

  const handleDownloadWord = async () => {
    const selected = chapters.filter((chapter) => checkedIds.includes(chapter.id));
    if (selected.length === 0) return alert("Chưa tick chương nào để xuất Word.");

    const targets = selected.filter((chapter) => chapter.transText);
    if (targets.length === 0) return alert("Các chương đã tick chưa có bản dịch để xuất Word.");

    const missingCount = selected.length - targets.length;
    if (missingCount > 0 && !confirm(`${missingCount} chương chưa có bản dịch. Word sẽ chỉ xuất ${targets.length} chương đã dịch. Tiếp tục?`)) return;

    // Xuất Word với bố cục dễ đọc và tương thích Microsoft Word:
    // Normal mặc định, Times New Roman 14, title chỉ căn giữa + bold,
    // mỗi chương mới sang trang bằng page break thật.
    const normalParagraphRunProps =
      '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>';
    const normalRunProps =
      '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>';
    const titleParagraphRunProps =
      '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>';
    const titleRunProps =
      '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>';

    const paragraphXml = (text, { title = false } = {}) => {
      const paragraphProps = title
        ? `<w:pPr><w:jc w:val="center"/>${titleParagraphRunProps}</w:pPr>`
        : `<w:pPr>${normalParagraphRunProps}</w:pPr>`;
      const runProps = title ? titleRunProps : normalRunProps;
      if (!String(text || "").trim()) return `<w:p>${paragraphProps}</w:p>`;
      return `<w:p>${paragraphProps}<w:r>${runProps}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
    };

    const pageBreakXml = () =>
      `<w:p><w:pPr>${normalParagraphRunProps}</w:pPr><w:r>${normalRunProps}<w:br w:type="page"/></w:r></w:p>`;

    const chapterXml = targets.map((chapter, chapterIndex) => {
      const lines = normalizeWordExportLines(cleanOnlyExtraBlankLines(stripLeadingChapterHeadings(chapter.transText || "", chapter)));

      // Không tự dựng "Chương N" theo vị trí EPUB vì các mục đầu có thể là bìa,
      // giới thiệu hoặc mục lục. Nếu dòng đầu nội dung thật sự là heading, chỉ định dạng
      // chính dòng đó thành tiêu đề; còn lại giữ nguyên nội dung model đã dịch.
      const bodyParagraphs = lines.map((line, lineIndex) => paragraphXml(line, {
        title: lineIndex === 0 && isChapterHeadingLine(line),
      }));

      return [
        ...(chapterIndex > 0 ? [pageBreakXml()] : []),
        ...bodyParagraphs,
      ].join("\n");
    }).join("\n");

    const title = storyMeta.title || uploadedFile?.replace(/\.(epub|txt)$/i, "") || "Bản dịch Light Novel";
    const author = storyMeta.author || "";
    const nowIso = new Date().toISOString();
    const zip = new JSZip();

    zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`);

    zip.folder("_rels").file(".rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`);

    zip.folder("docProps").file("core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>${escapeXml(author || "LN Translator")}</dc:creator>
  <cp:lastModifiedBy>LN Translator</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`);

    zip.folder("docProps").file("app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>LN Translator</Application>
  <AppVersion>1.0</AppVersion>
</Properties>`);

    const word = zip.folder("word");
    word.folder("_rels").file("document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`);

    word.file("styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/>
        <w:kern w:val="2"/>
        <w:sz w:val="24"/>
        <w:szCs w:val="24"/>
        <w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/>
        <w14:ligatures w14:val="standardContextual"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr><w:spacing w:after="160" w:line="278" w:lineRule="auto"/></w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`);

    word.file("footer1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="right"/></w:pPr>
    <w:fldSimple w:instr="PAGE">
      <w:r>
        <w:rPr>
          <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>
          <w:sz w:val="20"/><w:szCs w:val="20"/>
        </w:rPr>
        <w:t>1</w:t>
      </w:r>
    </w:fldSimple>
  </w:p>
</w:ftr>`);

    word.file("document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${chapterXml}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId2"/>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
      <w:cols w:space="708"/>
    </w:sectPr>
  </w:body>
</w:document>`);

    const blob = await zip.generateAsync({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      compression: "DEFLATE",
    });
    const minChapter = Math.min(...targets.map((chapter) => Number(chapter.num) || 1));
    const maxChapter = Math.max(...targets.map((chapter) => Number(chapter.num) || 1));
    const safeTitle = title
      .replace(/[/:*?"<>|\\]/g, "-")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_ .-]+|[_ .-]+$/g, "") || "Ban_dich_Light_Novel";
    const filename = `${safeTitle}_Chuong_${String(minChapter).padStart(3, "0")}-${String(maxChapter).padStart(3, "0")}.docx`;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
    setRestoreMsg(`Đã xuất Word ${targets.length} chương: ${filename}`);
  };

  const handleDownloadEpub = async () => {
    const targets = chapters.filter((chapter) => checkedIds.includes(chapter.id) && chapter.transText);
    if (targets.length === 0) return alert("Chưa có chương đã dịch nào được tick để xuất EPUB.");

    const zip = new JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    zip.folder("META-INF").file("container.xml", `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);

    const oebps = zip.folder("OEBPS");
    const title = storyMeta.title || uploadedFile?.replace(/\.(epub|txt)$/i, "") || "Bản Dịch Light Novel";
    const author = storyMeta.author || "Không rõ";
    const identifier = `ln-translator-public-${title.length}-${targets.length}`;
    oebps.file("style.css", `body{font-family:serif;line-height:1.65;margin:6%;}h1{font-size:1.5em;margin-bottom:1.4em;}p{margin:.6em 0;text-align:justify;}`);

    targets.forEach((chapter, index) => {
      const lines = stripLeadingChapterHeadings(chapter.transText || "", chapter).split(/\r?\n/);
      const firstVisibleIndex = lines.findIndex((line) => line.trim());
      const bodyText = lines
        .map((line, lineIndex) => {
          const text = line.trim();
          if (!text) return "<p>&#160;</p>";
          if (lineIndex === firstVisibleIndex && isChapterHeadingLine(text)) {
            return `<h1>${escapeXml(text)}</h1>`;
          }
          return `<p>${escapeXml(text)}</p>`;
        })
        .join("\n");
      const chapterTitle = chapterNavigationLabel(chapter);
      oebps.file(`chapter-${index + 1}.xhtml`, `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(chapterTitle)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${bodyText}</body></html>`);
    });

    let coverManifest = "";
    let coverMeta = "";
    let coverSpine = "";
    let coverNav = "";
    const coverData = coverImage ? dataUrlToBytes(coverImage) : null;
    if (coverData) {
      const coverFilename = `cover.${coverData.extension}`;
      oebps.file(coverFilename, coverData.bytes);
      oebps.file("cover.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Bìa</title></head><body style="margin:0;text-align:center"><img src="${coverFilename}" alt="Cover" style="max-width:100%;max-height:100%"/></body></html>`);
      coverManifest = `<item id="cover-image" href="${coverFilename}" media-type="${coverData.mime}" properties="cover-image"/>
<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>`;
      coverMeta = '<meta name="cover" content="cover-image"/>';
      coverSpine = '<itemref idref="cover-page" linear="no"/>';
      coverNav = '<navPoint id="cover" playOrder="1"><navLabel><text>Bìa</text></navLabel><content src="cover.xhtml"/></navPoint>';
    }

    const manifestItems = targets.map((_, index) => `<item id="chap${index + 1}" href="chapter-${index + 1}.xhtml" media-type="application/xhtml+xml"/>`).join("\n");
    const spineItems = targets.map((_, index) => `<itemref idref="chap${index + 1}"/>`).join("\n");
    const playOffset = coverData ? 2 : 1;
    const navPoints = targets.map((chapter, index) => `<navPoint id="nav${index + 1}" playOrder="${index + playOffset}"><navLabel><text>${escapeXml(chapterNavigationLabel(chapter))}</text></navLabel><content src="chapter-${index + 1}.xhtml"/></navPoint>`).join("\n");

    oebps.file("content.opf", `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(title)}</dc:title><dc:creator>${escapeXml(author)}</dc:creator><dc:language>vi</dc:language>
    <dc:identifier id="BookId">${identifier}</dc:identifier>${coverMeta}
  </metadata>
  <manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${coverManifest}${manifestItems}</manifest>
  <spine toc="ncx">${coverSpine}${spineItems}</spine>
</package>`);
    oebps.file("toc.ncx", `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${identifier}"/></head><docTitle><text>${escapeXml(title)}</text></docTitle><navMap>${coverNav}${navPoints}</navMap></ncx>`);

    const blob = await zip.generateAsync({ type: "blob", mimeType: "application/epub+zip", compression: "DEFLATE" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title.replaceAll("/", "-").replace(/[:*?"<>|]/g, "-")}.epub`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  // ===== THÊM CHƯƠNG THỦ CÔNG =====
  const [showAddChapter, setShowAddChapter] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [newChapterText, setNewChapterText] = useState("");

  const handleAddChapter = () => {
    if (!newChapterText.trim()) return;
    const nextNum = chapters.length > 0 ? Math.max(...chapters.map((c) => c.num)) + 1 : 1;
    const cleaned = normalizeManualChapter(newChapterTitle, newChapterText);
    if (!cleaned.body) return;
    const newChapter = sanitizeChapterRecord({
      id: Date.now(),
      num: nextNum,
      title: cleaned.title,
      status: "pending",
      model: null,
      raw: cleaned.body.length,
      trans: null,
      clean: null,
      rawText: cleaned.body,
    }, nextNum);
    setChapters((prev) => [...prev, newChapter]);
    setNewChapterTitle("");
    setNewChapterText("");
    setShowAddChapter(false);
  };

  const getProjectSnapshot = () => ({
    schemaVersion: 2,
    uploadedFile,
    chapters,
    checkedIds,
    promptText,
    glossaryText,
    storyMeta,
    coverImage,
    selectedModels,
    analyzeMode,
    exportedAt: new Date().toISOString(),
  });

  const applyProjectSnapshot = (project) => {
    if (!project || !Array.isArray(project.chapters)) throw new Error("File backup không có danh sách chapters hợp lệ.");
    const normalizedChapters = project.chapters.map((chapter, index) => sanitizeChapterRecord(chapter, index + 1));
    const validIds = new Set(normalizedChapters.map((chapter) => chapter.id));
    setUploadedFile(project.uploadedFile || null);
    setChapters(normalizedChapters);
    setCheckedIds(Array.isArray(project.checkedIds) ? project.checkedIds.filter((id) => validIds.has(id)) : []);
    setPromptText(project.promptText || "");
    setGlossaryText(project.glossaryText || "");
    setStoryMeta(project.storyMeta || { title: "", author: "", language: "", genre: "", personality: "", setting: "", powerSystem: "" });
    setCoverImage(project.coverImage || null);
    setSelectedModels(Array.isArray(project.selectedModels) && project.selectedModels.length ? project.selectedModels : ["gemini-3.5-flash"]);
    setAnalyzeMode(project.analyzeMode || "full");
    setUploadStatus(normalizedChapters.length ? "done" : "idle");
  };

  const handleBackup = () => {
    const blob = new Blob([JSON.stringify(getProjectSnapshot(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ln-translator-public-backup.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleRestore = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        applyProjectSnapshot(parsed);
        setRestoreMsg(`Đã khôi phục "${file.name}" · ${parsed.chapters.length} chương.`);
      } catch (error) {
        setRestoreMsg(`Không khôi phục được: ${error.message}`);
      }
    };
    reader.readAsText(file);
  };

  const models = [
    { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash", tag: "Khuyến nghị", note: "Nhanh, cân bằng và phù hợp cho dịch chương lẫn Translation Bible." },
    { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview", tag: "Chất lượng cao", note: "Phù hợp với văn phong khó; có thể yêu cầu billing và quota chặt hơn." },
    { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite", tag: "Fallback nhẹ", note: "Lựa chọn tiết kiệm cho tác vụ đơn giản hoặc khi model chính bận." },
    { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", tag: "Tương thích", note: "Giữ lại để hỗ trợ các project hoặc API key cũ." },
    { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", tag: "Tương thích", note: "Giữ lại như một lựa chọn dự phòng." },
  ];

  const tabs = [
    { id: "chapters", label: "Chương Truyện", icon: ListChecks },
    { id: "ai", label: "Cấu hình AI", icon: Settings2 },
    { id: "prompt", label: "Prompt & Từ điển", icon: Wand2 },
    { id: "info", label: "Thông tin truyện", icon: BookOpen },
  ];

  const counts = {
    total: chapters.length,
    done: chapters.filter((c) => c.status === "completed").length,
    processing: chapters.filter((c) => c.status === "processing").length,
    error: chapters.filter((c) => c.status === "error").length,
  };

  const totalTokens = chapters.reduce((sum, c) => {
    if (c.status !== "completed") return sum;
    return sum + Math.ceil(((c.raw || 0) + (c.trans || 0)) / 4);
  }, 0);

  const modelFreq = {};
  chapters.forEach((c) => { if (c.model) modelFreq[c.model] = (modelFreq[c.model] || 0) + 1; });
  const topModel = Object.entries(modelFreq).sort((a, b) => b[1] - a[1])[0];

  const activeTheme = VN_THEMES[themeId] || VN_THEMES.ember;
  const themeStyle = {
    fontFamily: "'Inter', sans-serif",
    "--vn-accent": activeTheme.accent,
    "--vn-accent-2": activeTheme.accent2,
    "--vn-accent-soft": activeTheme.accentSoft,
    "--vn-glow": activeTheme.glow,
    "--vn-line": activeTheme.line,
    "--vn-panel": activeTheme.panel,
    "--vn-panel-strong": activeTheme.panelStrong,
  };

  const toggleCheck = (id) =>
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const [coverImage, setCoverImage] = useState(null);
  const [storyMeta, setStoryMeta] = useState({
    title: "", author: "", language: "", genre: "", personality: "", setting: "", powerSystem: "",
  });
  const [metadataStatus, setMetadataStatus] = useState("idle"); // idle | loading | done | error


  const handleNewProject = () => {
    if (translating || analyzeStatus === "analyzing") {
      alert("Hãy dừng dịch / phân tích trước khi tạo dự án mới.");
      return;
    }
    if (chapters.length > 0 && !confirm("Tạo dự án mới sẽ xóa phiên đang lưu trong trình duyệt. Hãy Backup trước nếu còn cần. Tiếp tục?")) return;

    setUploadedFile(null);
    setUploadStatus("idle");
    setChapters([]);
    setCheckedIds([]);
    setPromptText("");
    setGlossaryText("");
    setStoryMeta({ title: "", author: "", language: "", genre: "", personality: "", setting: "", powerSystem: "" });
    setCoverImage(null);
    setAnalyzeStatus("idle");
    setAnalyzeError("");
    setAnalyzeModelInfo("");
    setAnalyzeProgress({ done: 0, total: 0 });
    setTranslationProgress({ done: 0, total: 0 });
    setTranslationTiming({ avgSeconds: 0, samples: 0 });
    setEditorChapter(null);
    setEditorText("");
    setTranslationLogs([]);
    setRestoreMsg("Đã tạo dự án mới. Có thể tải EPUB/TXT tiếp theo.");
    setActiveTab("info");
  };

  useEffect(() => {
    let mounted = true;
    loadProject()
      .then((project) => {
        if (mounted && project?.chapters?.length) {
          applyProjectSnapshot(project);
          setRestoreMsg(`Đã tự khôi phục phiên gần nhất · ${project.chapters.length} chương.`);
        }
      })
      .catch((error) => console.error("Không đọc được autosave:", error))
      .finally(() => {
        hydratedRef.current = true;
        if (mounted) setAutosaveStatus("ready");
      });
    return () => { mounted = false; };
    // Chỉ chạy một lần khi mở app.
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return undefined;
    setAutosaveStatus("saving");
    const timer = window.setTimeout(() => {
      saveProject({
        schemaVersion: 2,
        uploadedFile,
        chapters,
        checkedIds,
        promptText,
        glossaryText,
        storyMeta,
        coverImage,
        selectedModels,
        analyzeMode,
      }).then(() => setAutosaveStatus("saved"))
        .catch((error) => {
          console.error("Autosave lỗi:", error);
          setAutosaveStatus("error");
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [chapters, checkedIds, promptText, glossaryText, storyMeta, coverImage, selectedModels, analyzeMode, uploadedFile]);

  useEffect(() => {
    let mounted = true;
    const checkBackend = async () => {
      try {
        await axios.get(`${API_BASE}/`, { timeout: 2500 });
        if (mounted) setBackendOnline(true);
      } catch {
        if (mounted) setBackendOnline(false);
      }
    };
    checkBackend();
    const timer = window.setInterval(checkBackend, 10000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    window.localStorage.setItem("ln-translator-public-theme", themeId);
  }, [themeId]);

  useEffect(() => {
    let mounted = true;
    const audioElement = audioRef.current;
    loadSavedBgm()
      .then((record) => {
        if (!mounted || !record?.blob) return;
        if (bgmObjectUrlRef.current) URL.revokeObjectURL(bgmObjectUrlRef.current);
        const nextUrl = URL.createObjectURL(record.blob);
        bgmObjectUrlRef.current = nextUrl;
        setBgmUrl(nextUrl);
        setBgmName(record.name || "BGM đã lưu");
        setBgmError("");
        if (audioElement) {
          audioElement.src = nextUrl;
          audioElement.load();
        }
      })
      .catch((error) => console.debug("Chưa có BGM đã lưu:", error));

    return () => {
      mounted = false;
      if (audioElement) audioElement.pause();
      if (bgmObjectUrlRef.current) {
        URL.revokeObjectURL(bgmObjectUrlRef.current);
        bgmObjectUrlRef.current = "";
      }
      if (audioContextRef.current?.state !== "closed") audioContextRef.current?.close().catch(() => {});
    };
    // Chỉ khôi phục file nhạc một lần. Không tự phát sau khi mở web.
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = bgmMuted ? 0 : bgmVolume;
      audio.loop = bgmLoop;
    }
    window.localStorage.setItem("ln-translator-public-bgm-volume", String(bgmVolume));
    window.localStorage.setItem("ln-translator-public-bgm-loop", String(bgmLoop));
    window.localStorage.setItem("ln-translator-public-sfx", String(sfxEnabled));
  }, [bgmVolume, bgmLoop, bgmMuted, sfxEnabled]);

  useEffect(() => {
    const unlockAudio = async () => {
      const context = audioContextRef.current;
      if (context?.state === "suspended") {
        try { await context.resume(); } catch { /* Trình duyệt sẽ thử lại ở lần bấm sau. */ }
      }
    };
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);

  const fetchMetadata = async (chaptersForSample) => {
    setMetadataStatus("loading");
    try {
      const sampleText = chaptersForSample.slice(0, 3).map((c) => c.rawText).join("\n\n").slice(0, 20000);
      const res = await axios.post(`${API_BASE}/metadata/extract`, { sample_text: sampleText, models: selectedModels });
      // Tên truyện và tác giả luôn do người dùng tự nhập.
      // AI chỉ tự điền các thông tin tham khảo còn lại.
      setStoryMeta((prev) => ({
        ...prev,
        language: res.data.language || "",
        genre: res.data.genre || "",
        personality: res.data.personality || "",
        setting: res.data.setting || "",
        powerSystem: res.data.powerSystem || "",
      }));
      setMetadataStatus("done");
    } catch (err) {
      console.error(err);
      setMetadataStatus("error");
    }
  };

  const uploadFile = async (file) => {
    setUploadedFile(file.name);
    setUploadStatus("uploading");
    setPromptText("");
    setGlossaryText("");
    setAnalyzeStatus("idle");
    setAnalyzeError("");
    setAnalyzeModelInfo("");
    setEditorChapter(null);
    setEditorText("");
    setStoryMeta({ title: "", author: "", language: "", genre: "", personality: "", setting: "", powerSystem: "" });

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await axios.post(`${API_BASE}/projects/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const importedChapters = res.data.chapters.map((c, i) => sanitizeChapterRecord({
        id: i + 1,
        num: i + 1,
        title: c.title,
        status: "pending",
        model: null,
        raw: c.text.length,
        trans: null,
        clean: null,
        rawText: c.text,
      }, i + 1));

      // Re-import đúng cùng EPUB để lấy lại nội dung nguyên bản mà không làm mất
      // các chương đã dịch. Chỉ ghép theo số thứ tự khi tên file và tổng số mục khớp.
      const canCarryTranslations = uploadedFile === file.name && chapters.length === importedChapters.length;
      let carriedCount = 0;
      const realChapters = canCarryTranslations
        ? importedChapters.map((chapter, index) => {
            const previous = chapters[index];
            if (!previous?.transText) return chapter;
            carriedCount += 1;
            return {
              ...chapter,
              transText: previous.transText,
              translatedTitle: previous.translatedTitle,
              status: "completed",
              model: previous.model,
              trans: previous.transText.length,
              clean: previous.clean ?? 100,
              updatedAt: previous.updatedAt,
            };
          })
        : importedChapters;

      setChapters(realChapters);
      setCheckedIds([]);
      setCoverImage(res.data.cover_image || null);
      setUploadStatus("done");
      if (carriedCount > 0) {
        setRestoreMsg(`Đã nạp lại nội dung gốc và giữ ${carriedCount} chương đã dịch.`);
      }

      // Tự động điền thông tin truyện ngay sau khi tách chương xong
      fetchMetadata(realChapters);
    } catch (err) {
      console.error(err);
      setUploadStatus("error");
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
  };

  const selectRange = () => {
    const from = parseInt(rangeFrom, 10);
    const to = parseInt(rangeTo, 10);
    if (!from || !to || from > to) return;
    const idsInRange = chapters.filter((c) => c.num >= from && c.num <= to).map((c) => c.id);
    const allAlreadyChecked = idsInRange.every((id) => checkedIds.includes(id));

    if (allAlreadyChecked) {
      // Đã chọn hết khoảng này -> bấm lần nữa để BỎ chọn khoảng này
      setCheckedIds((prev) => prev.filter((id) => !idsInRange.includes(id)));
    } else {
      // Chưa chọn hết -> thêm các chương còn thiếu trong khoảng vào danh sách đã chọn
      setCheckedIds((prev) => Array.from(new Set([...prev, ...idsInRange])));
    }
  };

  const toggleSelectAll = () => {
    const allIds = chapters.map((c) => c.id);
    const allAlreadyChecked = allIds.every((id) => checkedIds.includes(id)) && allIds.length > 0;
    setCheckedIds(allAlreadyChecked ? [] : allIds);
  };

  const retryChapter = async (id) => {
    const target = chapters.find((chapter) => chapter.id === id);
    if (!target) return;
    if (target.transText && !confirm(`Dịch lại Chương ${target.num} sẽ ghi đè bản dịch hiện tại. Tiếp tục?`)) return;
    await translateTargets([target], `Chương ${target.num}`);
  };

  const openEditor = (chapter) => {
    const cleanedChapter = sanitizeChapterRecord(chapter, chapter.num);
    setEditorChapter(cleanedChapter);
    setEditorText(withSingleChapterHeading(cleanedChapter.transText || "", cleanedChapter, true));
    setChapters((prev) => prev.map((item) => item.id === chapter.id ? cleanedChapter : item));
  };

  const saveEditor = () => {
    if (!editorChapter) return;
    const translatedTitle = extractTranslatedTitleFromEditor(editorText, editorChapter);
    const editorChapterWithTitle = { ...editorChapter, translatedTitle };
    const cleanedEditorText = stripLeadingChapterHeadings(editorText, editorChapterWithTitle);
    setEditorText(withSingleChapterHeading(cleanedEditorText, editorChapterWithTitle, true));
    setChapters((prev) => prev.map((chapter) => (
      chapter.id === editorChapter.id
        ? {
            ...chapter,
            title: cleanChapterTitle(chapter.title),
            translatedTitle,
            rawText: chapter.rawText || "",
            transText: cleanedEditorText,
            trans: cleanedEditorText.length,
            updatedAt: new Date().toISOString(),
            status: cleanedEditorText.trim() ? "completed" : chapter.status,
          }
        : chapter
    )));
    setEditorChapter((prev) => prev ? { ...prev, title: cleanChapterTitle(prev.title), translatedTitle, transText: cleanedEditorText } : prev);
    setRestoreMsg(`Đã lưu chỉnh sửa Chương ${editorChapter.num}.`);
  };

  const copyChapter = async (chapter) => {
    const text = chapter.transText || chapter.rawText || "";
    if (!text) return;
    await navigator.clipboard.writeText(withSingleChapterHeading(text, chapter, Boolean(chapter.transText)));
    setRestoreMsg(`Đã sao chép Chương ${chapter.num}.`);
  };

  const deleteChapter = (chapter) => {
    if (!confirm(`Xóa Chương ${chapter.num}: ${chapter.title}?`)) return;
    setChapters((prev) => prev.filter((item) => item.id !== chapter.id));
    setCheckedIds((prev) => prev.filter((id) => id !== chapter.id));
  };

  const toggleModel = (id) => {
    setSelectedModels((prev) => {
      if (prev.includes(id)) return prev.length === 1 ? prev : prev.filter((modelId) => modelId !== id);
      return [...prev, id];
    });
  };

  const moveChapter = (fromId, toId) => {
    setChapters((prev) => {
      const list = [...prev];
      const fromIdx = list.findIndex((c) => c.id === fromId);
      const toIdx = list.findIndex((c) => c.id === toId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const [item] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, item);
      return list;
    });
  };

  const applyBulkReplace = () => {
    if (!findText) return;
    let affected = 0;
    setChapters((prev) => prev.map((c) => {
      if (checkedIds.includes(c.id) && c.transText && c.transText.includes(findText)) {
        affected += 1;
        return { ...c, transText: c.transText.split(findText).join(replaceText) };
      }
      return c;
    }));
    setReplaceMsg(affected > 0 ? `Đã thay thế trong ${affected} chương đã chọn.` : "Không tìm thấy chuỗi này trong các chương đã tick.");
  };

  let displayChapters = statusFilter === "all" ? chapters : chapters.filter((c) => c.status === statusFilter);
  if (sortByStatus) {
    displayChapters = [...displayChapters].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  }

  return (
    <div style={themeStyle} className="vn-shell w-full min-h-screen text-[#E8ECF1] flex relative">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap');
        .font-display { font-family: 'Sora', sans-serif; }
        .font-mono { font-family: 'JetBrains Mono', monospace; }
        @keyframes pulse-dot { 0%, 100% { box-shadow: 0 0 0 0 rgba(53,208,186,0.5); } 50% { box-shadow: 0 0 0 5px rgba(53,208,186,0); } }
        .pulse-ready { animation: pulse-dot 2s infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .spin-slow { animation: spin 1.6s linear infinite; }
        .scrollbar-thin::-webkit-scrollbar { width: 6px; }
        .scrollbar-thin::-webkit-scrollbar-thumb { background: #232B3A; border-radius: 10px; }
        .vn-shell { background: #070A0F; isolation: isolate; overflow-x: hidden; }
        .vn-ambient { position: fixed; inset: 0; z-index: 0; pointer-events: none; transition: background-image .4s ease; }
        .vn-ambient::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(5,7,12,.18), rgba(5,7,12,.58) 55%, rgba(5,7,12,.88)); }
        .vn-moon { position: fixed; right: 7vw; top: 13vh; z-index: 0; width: 160px; height: 160px; border-radius: 999px; pointer-events: none; opacity: .13; background: radial-gradient(circle at 38% 35%, white 0 3%, var(--vn-accent) 27%, var(--vn-accent-2) 72%, transparent 73%); filter: blur(.2px) drop-shadow(0 0 42px var(--vn-glow)); }
        .vn-stars { position: fixed; inset: 0; z-index: 0; pointer-events: none; opacity: .48; background-image: radial-gradient(circle, rgba(255,255,255,.75) 0 1px, transparent 1.6px), radial-gradient(circle, var(--vn-accent) 0 1px, transparent 1.7px); background-size: 83px 83px, 137px 137px; background-position: 18px 9px, 61px 47px; mask-image: linear-gradient(to bottom, black, transparent 78%); }
        .vn-ribbon { position: fixed; z-index: 0; pointer-events: none; width: 44vw; height: 18vw; left: -13vw; bottom: -5vw; border: 1px solid var(--vn-line); border-radius: 50%; transform: rotate(-12deg); box-shadow: 0 0 50px var(--vn-glow), inset 0 0 45px rgba(255,255,255,.025); opacity: .5; }
        .vn-main { position: relative; z-index: 1; }
        .vn-header { background: linear-gradient(90deg, rgba(7,10,15,.90), var(--vn-panel), rgba(7,10,15,.90)); backdrop-filter: blur(18px); box-shadow: 0 10px 35px rgba(0,0,0,.16); }
        .vn-header::after { content: ""; position: absolute; left: 28px; right: 28px; bottom: -1px; height: 1px; background: linear-gradient(90deg, transparent, var(--vn-accent), var(--vn-accent-2), transparent); opacity: .45; }
        .vn-panel { background: linear-gradient(145deg, rgba(255,255,255,.018), transparent 55%), var(--vn-panel) !important; border-color: var(--vn-line) !important; box-shadow: 0 16px 38px rgba(0,0,0,.18); backdrop-filter: blur(14px); }
        .vn-chapter-card { position: relative; overflow: hidden; min-height: 168px; content-visibility: auto; contain-intrinsic-size: 190px; background: linear-gradient(145deg, rgba(255,255,255,.035), transparent 46%), var(--vn-panel-strong) !important; border: 1px solid var(--vn-line) !important; box-shadow: inset 0 1px 0 rgba(255,255,255,.035), 0 14px 34px rgba(0,0,0,.28); transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease; }
        .vn-chapter-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: linear-gradient(180deg, var(--vn-accent), var(--vn-accent-2)); opacity: .9; box-shadow: 0 0 18px var(--vn-glow); }
        .vn-chapter-card:hover { transform: translateY(-3px); border-color: var(--vn-accent) !important; box-shadow: inset 0 1px 0 rgba(255,255,255,.05), 0 18px 42px rgba(0,0,0,.34), 0 0 25px var(--vn-glow); }
        .vn-chapter-footer { background: linear-gradient(180deg, rgba(0,0,0,.04), rgba(0,0,0,.18)); }
        .vn-chapter-card[data-status="processing"] { animation: vn-processing 1.8s ease-in-out infinite; }
        .vn-chapter-card[data-status="completed"]::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(110deg, transparent 0 42%, rgba(53,208,186,.08) 50%, transparent 58%); transform: translateX(-120%); animation: vn-shine 5.5s ease-in-out infinite; }
        .vn-theme-button { border-color: var(--vn-line); background: var(--vn-panel); }
        .vn-theme-dot { background: linear-gradient(135deg, var(--vn-accent), var(--vn-accent-2)); box-shadow: 0 0 12px var(--vn-glow); }
        .vn-theme-tray { position: relative; z-index: 2; background: linear-gradient(90deg, rgba(7,10,15,.94), var(--vn-panel-strong), rgba(7,10,15,.94)); backdrop-filter: blur(18px); box-shadow: 0 16px 35px rgba(0,0,0,.18); }
        .vn-theme-option { background: rgba(255,255,255,.018); border-color: rgba(255,255,255,.065); transition: transform .16s ease, border-color .16s ease, background .16s ease; }
        .vn-theme-option:hover { transform: translateY(-1px); border-color: var(--vn-line); background: rgba(255,255,255,.035); }
        .vn-theme-option.is-active { border-color: var(--vn-accent); background: var(--vn-accent-soft); box-shadow: 0 0 20px var(--vn-glow); }
        .vn-log-row { background: rgba(255,255,255,.018); border: 1px solid rgba(255,255,255,.055); }
        .vn-bgm-range { accent-color: var(--vn-accent); }
        .vn-bgm-playing { animation: vn-bgm-pulse 1.65s ease-in-out infinite; }
        @keyframes vn-bgm-pulse { 0%,100% { opacity: .55; transform: scale(.9); } 50% { opacity: 1; transform: scale(1.12); box-shadow: 0 0 14px var(--vn-glow); } }
        @keyframes vn-processing { 0%,100% { box-shadow: 0 12px 30px rgba(0,0,0,.2), 0 0 0 rgba(0,0,0,0); } 50% { box-shadow: 0 16px 38px rgba(0,0,0,.28), 0 0 25px var(--vn-glow); } }
        @keyframes vn-shine { 0%,72% { transform: translateX(-120%); } 92%,100% { transform: translateX(120%); } }
        .vn-tab-button { transition: color .18s ease, transform .18s ease, background .18s ease; border-radius: 12px 12px 0 0; }
        .vn-tab-button:hover { transform: translateY(-1px); background: rgba(255,255,255,.018); }


      `}</style>

      <div className="vn-ambient" style={{ backgroundImage: activeTheme.background }} />
      <div className="vn-stars" />
      <div className="vn-moon" />
      <div className="vn-ribbon" />

      <audio
        ref={audioRef}
        src={bgmUrl || undefined}
        preload="metadata"
        onPlay={() => setBgmIsPlaying(true)}
        onPause={() => setBgmIsPlaying(false)}
        onEnded={() => setBgmIsPlaying(false)}
        onError={() => bgmUrl && setBgmError("Không đọc được file nhạc hiện tại.")}
      />
      <input
        ref={bgmInputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/flac,.mp3,.wav,.ogg,.m4a,.aac,.flac"
        className="hidden"
        onChange={handleBgmFile}
      />

      {/* ================= MAIN WORKSPACE ================= */}
      <main className="vn-main flex-1 flex flex-col min-w-0">

        {/* Top header */}
        <header className="vn-header relative px-7 py-4 border-b border-[#1B2230] flex items-center justify-between">
          <div>
            <h1 className="font-display text-[17px] font-bold tracking-tight">LN Translator <span className="text-[#5B6472] font-normal">· Public Edition</span></h1>
            <p className="text-[11px] text-[#5B6472] font-mono mt-0.5">© 2026 Vũ Thanh Phong</p>
          </div>
          <div className="flex items-center gap-2">
            <div>
              <button
                onClick={() => { setShowThemeMenu((value) => !value); setShowBgmPanel(false); }}
                className="vn-theme-button h-8 px-3 rounded-xl border flex items-center gap-2 text-[11.5px] text-[#C4CBD6] hover:text-white"
                title="Đổi giao diện Visual Novel"
                aria-expanded={showThemeMenu}
              >
                <span className="vn-theme-dot w-2.5 h-2.5 rounded-full" />
                <Palette size={13} /> {activeTheme.name}
                <ChevronDown size={12} className={showThemeMenu ? "rotate-180 transition-transform" : "transition-transform"} />
              </button>
            </div>

            <button
              onClick={() => { setShowBgmPanel((value) => !value); setShowThemeMenu(false); }}
              className="h-8 px-3 max-w-[210px] rounded-xl border border-[#232B3A] bg-[#0A0D12]/80 flex items-center gap-2 text-[11.5px] text-[#8592A6] hover:text-white"
              title="BGM local"
              aria-expanded={showBgmPanel}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${bgmIsPlaying ? "vn-bgm-playing" : ""}`} style={{ background: bgmUrl ? "var(--vn-accent)" : "#4F596A" }} />
              <Music2 size={13} className="shrink-0" />
              <span className="truncate">{bgmName || "BGM"}</span>
            </button>

            <button
              onClick={() => setShowTranslationLog((value) => !value)}
              className="h-8 px-3 rounded-xl border border-[#232B3A] bg-[#0A0D12]/80 flex items-center gap-2 text-[11.5px] text-[#8592A6] hover:text-white"
              title="Mở nhật ký dịch"
            >
              <ScrollText size={13} /> Nhật ký
              {translationLogs.length > 0 && <span className="font-mono text-[9px] px-1.5 py-0.5 rounded-full bg-white/[0.06]">{translationLogs.length}</span>}
            </button>

            <span className="text-[10.5px] text-[#5B6472] font-mono">
              {autosaveStatus === "saving" ? "ĐANG LƯU..." : autosaveStatus === "error" ? "LỖI AUTOSAVE" : "AUTOSAVE"}
            </span>
            <span className={`text-[11px] font-mono px-2.5 py-1 rounded-full border ${backendOnline ? "bg-[#35D0BA]/10 text-[#35D0BA] border-[#35D0BA]/20" : "bg-[#FF5C5C]/10 text-[#FF5C5C] border-[#FF5C5C]/20"}`}>
              {backendOnline ? "BACKEND ONLINE" : "BACKEND OFFLINE"}
            </span>
          </div>
        </header>

        {showThemeMenu && (
          <section className="vn-theme-tray border-b border-[#1B2230] px-7 py-3">
            <div className="max-w-5xl mx-auto">
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <div>
                  <div className="text-[10px] text-[#667287] font-mono tracking-[0.12em]">VISUAL NOVEL THEME</div>
                  <div className="text-[11px] text-[#4F596A] mt-0.5">Chỉ đổi giao diện, không dùng hay sửa ảnh bìa EPUB.</div>
                </div>
                <button
                  onClick={() => setShowThemeMenu(false)}
                  className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#667287] hover:text-white"
                  title="Đóng bảng theme"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {Object.entries(VN_THEMES).map(([id, item]) => (
                  <button
                    key={id}
                    onClick={() => { setThemeId(id); setShowThemeMenu(false); }}
                    className={`vn-theme-option rounded-2xl p-3 text-left flex items-center gap-3 border ${themeId === id ? "is-active" : ""}`}
                  >
                    <span className="w-10 h-10 rounded-xl shrink-0" style={{ background: `linear-gradient(135deg, ${item.accent}, ${item.accent2})`, boxShadow: `0 0 20px ${item.glow}` }} />
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-semibold text-white">{item.name}</span>
                      <span className="block text-[10.5px] text-[#667287] mt-0.5 truncate">{item.description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {showBgmPanel && (
          <section className="vn-theme-tray border-b border-[#1B2230] px-7 py-3">
            <div className="max-w-6xl mx-auto flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] text-[#667287] font-mono tracking-[0.12em]">LOCAL BGM PLAYER</div>
                  <div className="text-[11px] text-[#4F596A] mt-0.5">Nhạc được lưu trong trình duyệt, không đưa vào project hay EPUB.</div>
                </div>
                <button
                  onClick={() => setShowBgmPanel(false)}
                  className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#667287] hover:text-white"
                  title="Thu gọn BGM"
                >
                  <X size={13} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.018] p-3">
                <button
                  onClick={toggleBgmPlayback}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-black shrink-0"
                  style={{ background: "linear-gradient(135deg, var(--vn-accent), var(--vn-accent-2))", boxShadow: "0 0 20px var(--vn-glow)" }}
                  title={bgmIsPlaying ? "Tạm dừng" : bgmUrl ? "Phát nhạc" : "Chọn file nhạc"}
                >
                  {bgmIsPlaying ? <Pause size={16} className="fill-black" /> : <Play size={16} className="fill-black ml-0.5" />}
                </button>

                <div className="min-w-[190px] flex-1">
                  <div className="text-[12px] font-medium text-[#D7DCE5] truncate">{bgmName || "Chưa chọn file nhạc"}</div>
                  <div className="text-[10px] text-[#5B6472] mt-0.5">MP3 · WAV · OGG · M4A · AAC · FLAC</div>
                </div>

                <button
                  onClick={() => bgmInputRef.current?.click()}
                  className="h-9 px-3 rounded-xl border border-[#2A3242] text-[11px] text-[#AAB3C2] hover:text-white flex items-center gap-1.5"
                >
                  <FolderOpen size={13} /> Chọn nhạc
                </button>

                <div className="h-9 px-3 rounded-xl border border-[#232B3A] flex items-center gap-2 min-w-[190px]">
                  <button onClick={() => setBgmMuted((value) => !value)} className="text-[#8592A6] hover:text-white" title={bgmMuted ? "Bật tiếng" : "Tắt tiếng"}>
                    {bgmMuted || bgmVolume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                  <input
                    className="vn-bgm-range w-28"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={bgmVolume}
                    onChange={(event) => { setBgmVolume(Number(event.target.value)); setBgmMuted(false); }}
                    aria-label="Âm lượng BGM"
                  />
                  <span className="font-mono text-[9.5px] text-[#667287] w-8 text-right">{Math.round((bgmMuted ? 0 : bgmVolume) * 100)}%</span>
                </div>

                <button
                  onClick={() => setBgmLoop((value) => !value)}
                  className={`h-9 px-3 rounded-xl border flex items-center gap-1.5 text-[11px] ${bgmLoop ? "text-white border-[var(--vn-accent)] bg-[var(--vn-accent-soft)]" : "text-[#667287] border-[#232B3A]"}`}
                  title="Lặp lại bài hát"
                >
                  <Repeat2 size={13} /> Lặp
                </button>

                <button
                  onClick={() => setSfxEnabled((value) => !value)}
                  className={`h-9 px-3 rounded-xl border flex items-center gap-1.5 text-[11px] ${sfxEnabled ? "text-white border-[var(--vn-accent)] bg-[var(--vn-accent-soft)]" : "text-[#667287] border-[#232B3A]"}`}
                  title="Âm báo khi xong batch, hoàn tất hoặc gặp lỗi"
                >
                  <BellRing size={13} /> Âm báo
                </button>

                {bgmUrl && (
                  <button onClick={clearBgm} className="h-9 px-3 rounded-xl border border-[#3A2328] text-[11px] text-[#FF7C88] hover:bg-[#FF5C5C]/10">
                    Xóa nhạc
                  </button>
                )}
              </div>

              {bgmError && <div className="text-[10.5px] text-[#FF7C88]">{bgmError}</div>}
            </div>
          </section>
        )}

        {/* Tab nav */}
        <nav className="px-7 pt-4 flex items-center justify-center gap-1 border-b border-[#1B2230]">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => { if (!active) setActiveTab(t.id); }}
                className={`vn-tab-button relative flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium transition-colors ${
                  active ? "text-white" : "text-[#5B6472] hover:text-[#C4CBD6]"
                }`}
              >
                <Icon size={14} />
                {t.label}
                {active && (
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-gradient-to-r from-[#FF7A45] to-[#7C6CF6]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Content */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-7 py-6 pb-32">
          {/* ============ TAB: CHƯƠNG TRUYỆN ============ */}
          {activeTab === "chapters" && (
            <div className="max-w-6xl mx-auto flex flex-col gap-5">


              {chapters.length === 0 && (
                <div className="flex flex-col items-center justify-center text-center py-16 gap-5">
                  <div className="relative w-[min(760px,88vw)] min-h-[300px] rounded-[28px] overflow-hidden border border-[var(--vn-line)] shadow-[0_25px_80px_rgba(0,0,0,.48)] bg-[linear-gradient(135deg,rgba(255,255,255,.04),transparent_48%),radial-gradient(circle_at_78%_24%,var(--vn-accent-soft),transparent_34%),var(--vn-panel-strong)]">
                    <div className="absolute inset-0 opacity-40 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,.09)_0_1px,transparent_1.8px)] bg-[length:28px_28px]" />
                    <div className="relative h-full min-h-[300px] flex items-center justify-between gap-8 px-9 py-10 text-left">
                      <div className="max-w-[440px]">
                        <div className="text-[10px] font-mono tracking-[0.22em]" style={{ color: "var(--vn-accent)" }}>LIGHT NOVEL WORKSPACE</div>
                        <div className="font-display text-[27px] font-bold mt-3">Bắt đầu một dự án dịch mới</div>
                        <div className="text-[12.5px] text-white/60 mt-3 leading-relaxed">Tải EPUB hoặc TXT để tách nội dung, xây dựng Translation Bible, dịch hàng loạt và xuất bản dịch thành Word hoặc EPUB.</div>
                      </div>
                      <div className="w-28 h-28 shrink-0 rounded-[26px] border border-[var(--vn-line)] bg-white/[0.035] flex items-center justify-center shadow-[0_0_36px_var(--vn-glow)]">
                        <BookOpen size={48} style={{ color: "var(--vn-accent)" }} />
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="font-display font-semibold text-[15px] text-[#C4CBD6]">Chưa có truyện nào cả</div>
                    <div className="text-[12.5px] text-[#5B6472] mt-1">Qua tab "Thông tin truyện", kéo thả file EPUB/TXT lên để bắt đầu nhé</div>
                  </div>
                  <button
                    onClick={() => setActiveTab("info")}
                    className="text-[12.5px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7A45] to-[#F5A623] text-white font-medium"
                  >
                    Tải truyện lên ngay
                  </button>
                </div>
              )}

              {chapters.length > 0 && (
              <>
              {/* Stat strip */}
              <div className="grid grid-cols-4 gap-3">
                {[
                  { label: "Tổng số chương", value: counts.total, color: "#E8ECF1" },
                  { label: "Hoàn thành", value: counts.done, color: "#35D0BA" },
                  { label: "Đang xử lý", value: counts.processing, color: "#7C6CF6" },
                  { label: "Lỗi / Chờ", value: counts.error, color: "#FF5C5C" },
                ].map((s) => (
                  <div key={s.label} className="vn-panel rounded-xl border border-[#1B2230] bg-[#0D1119] px-4 py-3">
                    <div className="text-[10.5px] text-[#5B6472] tracking-wide mb-1">{s.label.toUpperCase()}</div>
                    <div className="font-mono text-[22px] font-semibold" style={{ color: s.color }}>{s.value}</div>
                  </div>
                ))}
              </div>

              {/* Translation stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="vn-panel rounded-xl border border-[#1B2230] bg-[#0D1119] px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#7C6CF6]/10 flex items-center justify-center shrink-0">
                    <Hash size={14} className="text-[#7C6CF6]" />
                  </div>
                  <div>
                    <div className="text-[10.5px] text-[#5B6472]">TOKEN ƯỚC TÍNH</div>
                    <div className="font-mono text-[15px] font-semibold">{totalTokens.toLocaleString()}</div>
                  </div>
                </div>
                <div className="vn-panel rounded-xl border border-[#1B2230] bg-[#0D1119] px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#FF7A45]/10 flex items-center justify-center shrink-0">
                    <Zap size={14} className="text-[#FF7A45]" />
                  </div>
                  <div>
                    <div className="text-[10.5px] text-[#5B6472]">HÀNG ĐỢI DỊCH</div>
                    <div className="font-mono text-[15px] font-semibold">{translating ? `${translationProgress.done}/${translationProgress.total}` : "Sẵn sàng"}</div>
                  </div>
                </div>
                <div className="vn-panel rounded-xl border border-[#1B2230] bg-[#0D1119] px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#35D0BA]/10 flex items-center justify-center shrink-0">
                    <Award size={14} className="text-[#35D0BA]" />
                  </div>
                  <div>
                    <div className="text-[10.5px] text-[#5B6472]">MODEL DÙNG NHIỀU NHẤT</div>
                    <div className="text-[13px] font-medium">{topModel ? `${topModel[0]} (${topModel[1]})` : "—"}</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="font-display font-semibold text-[15px] flex items-center gap-2">
                  <ListChecks size={16} className="text-[#FF7A45]" /> Danh Sách Chương
                </h2>
                <button
                  onClick={() => { setShowReplace(true); setReplaceMsg(""); }}
                  className="text-[12px] px-3 py-1.5 rounded-lg border border-[#7C6CF6]/30 text-[#7C6CF6] hover:bg-[#7C6CF6]/10 flex items-center gap-1.5"
                >
                  <ArrowRightLeft size={12} /> Tìm &amp; Thay thế hàng loạt
                </button>
              </div>

              {/* Filter + sort + range select */}
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Filter size={13} className="text-[#5B6472] mr-0.5" />
                  {FILTERS.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setStatusFilter(f.id)}
                      className={`text-[11.5px] px-2.5 py-1 rounded-full border transition-colors ${
                        statusFilter === f.id
                          ? "bg-[#FF7A45]/15 border-[#FF7A45]/40 text-[#FF7A45]"
                          : "border-[#232B3A] text-[#8592A6] hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    onClick={() => setSortByStatus((v) => !v)}
                    className={`text-[11.5px] px-2.5 py-1 rounded-full border flex items-center gap-1 ${
                      sortByStatus ? "bg-[#7C6CF6]/15 border-[#7C6CF6]/40 text-[#7C6CF6]" : "border-[#232B3A] text-[#8592A6] hover:text-white"
                    }`}
                  >
                    <ArrowUpDown size={11} /> Sắp xếp theo trạng thái
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap justify-between">
                <span className="text-[12px] text-[#5B6472]">{checkedIds.length} đã chọn · bấm vào card để chọn · kéo biểu tượng ⠿ để đổi thứ tự chương</span>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-[#0D1119] border border-[#1B2230] rounded-lg pl-2.5 pr-1 py-1">
                    <span className="text-[11px] text-[#5B6472]">Chương</span>
                    <input
                      type="number"
                      value={rangeFrom}
                      onChange={(e) => setRangeFrom(e.target.value)}
                      placeholder="2"
                      className="w-11 bg-transparent text-center text-[12px] font-mono outline-none placeholder:text-[#3A4354]"
                    />
                    <ArrowRight size={11} className="text-[#5B6472]" />
                    <input
                      type="number"
                      value={rangeTo}
                      onChange={(e) => setRangeTo(e.target.value)}
                      placeholder="10"
                      className="w-11 bg-transparent text-center text-[12px] font-mono outline-none placeholder:text-[#3A4354]"
                    />
                    <button
                      onClick={selectRange}
                      className="text-[11px] px-2 py-1 rounded-md bg-[#FF7A45]/10 text-[#FF7A45] hover:bg-[#FF7A45]/20 ml-1"
                    >
                      Chọn khoảng
                    </button>
                  </div>

                  <button
                    onClick={toggleSelectAll}
                    className="text-[12px] px-3 py-1.5 rounded-lg border border-[#232B3A] text-[#C4CBD6] hover:border-[#FF7A45]/40"
                  >
                    {chapters.length > 0 && chapters.every((c) => checkedIds.includes(c.id)) ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3">
                {displayChapters.map((c) => {
                  const meta = STATUS_META[c.status];
                  const StatusIcon = meta.icon;
                  const checked = checkedIds.includes(c.id);
                  return (
                    <div
                      key={c.id}
                      draggable
                      onClick={(event) => {
                        if (shouldIgnoreChapterCardClick(event)) return;
                        toggleCheck(c.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        if (shouldIgnoreChapterCardClick(event)) return;
                        event.preventDefault();
                        toggleCheck(c.id);
                      }}
                      onDragStart={() => setDraggedId(c.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => { moveChapter(draggedId, c.id); setDraggedId(null); }}
                      data-status={c.status}
                      role="button"
                      tabIndex={0}
                      className={`vn-chapter-card rounded-2xl border transition-colors cursor-pointer ${
                        draggedId === c.id ? "border-[#FF7A45]/50 opacity-60" : checked ? "border-[#FF7A45]/60 shadow-[0_0_0_1px_rgba(255,122,69,0.12)]" : "border-[#1B2230] hover:border-[#2A3242]"
                      } bg-[#0D1119]`}
                    >
                      <div className="p-4 flex items-start gap-3">
                        <div className="flex flex-col items-center gap-2 pt-0.5 shrink-0">
                          <GripVertical size={15} data-no-card-select className="text-[#3A4354] cursor-grab" />
                          <button
                            onClick={() => toggleCheck(c.id)}
                            title={checked ? "Bỏ chọn chương" : "Chọn chương"}
                            className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                              checked ? "bg-[#FF7A45] border-[#FF7A45]" : "border-[#3A4354] bg-black/10"
                            }`}
                          >
                            {checked && <CheckSquare size={12} className="text-black" />}
                          </button>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#4F596A] mb-1">
                                {chapterItemLabel(c)}
                              </div>
                              <div className="text-[14px] font-semibold tracking-[0.01em] leading-5">
                                {chapterHeading(c, Boolean(c.translatedTitle))}
                              </div>
                              {c.translatedTitle && normalizeHeadingKey(c.translatedTitle) !== normalizeHeadingKey(c.title) && (
                                <div className="text-[10.5px] text-[#586478] mt-1 truncate">Gốc: {cleanChapterTitle(c.title)}</div>
                              )}
                            </div>
                            <span
                              className="flex items-center gap-1.5 text-[10.5px] font-mono px-2.5 py-1 rounded-full shrink-0"
                              style={{ color: meta.color, backgroundColor: `${meta.color}1A`, border: `1px solid ${meta.color}33` }}
                            >
                              <StatusIcon size={11} className={c.status === "processing" ? "spin-slow" : ""} />
                              {meta.label}
                            </span>
                          </div>

                          {c.model && (
                            <div className="mt-2">
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border" style={{ color: "var(--vn-accent-2)", backgroundColor: "var(--vn-accent-soft)", borderColor: "var(--vn-line)" }}>
                                {c.model}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="vn-chapter-footer px-4 py-3 border-t border-white/[0.055]">
                        <div className="flex items-center gap-x-3 gap-y-1 text-[10.5px] text-[#667287] font-mono flex-wrap">
                          <span>{c.raw.toLocaleString()} ký tự gốc</span>
                          {c.trans && (
                            <span className="flex items-center gap-1 text-[#91A0B5]">
                              <ArrowRight size={10} /> {c.trans.toLocaleString()} ký tự dịch
                            </span>
                          )}
                          {c.clean !== null && <span className="text-[#35D0BA]">Sạch {c.clean}%</span>}
                          {c.updatedAt && <span>cập nhật {formatUpdatedTime(c.updatedAt)}</span>}
                          {c.status === "error" && <span className="text-[#FF5C5C] line-clamp-1">{c.error}</span>}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-3">
                          {(c.status === "completed" || c.rawText) ? (
                            <button
                              onClick={() => openEditor(c)}
                              className="text-[11.5px] font-medium hover:underline flex items-center gap-1"
                              style={{ color: "var(--vn-accent)" }}
                            >
                              So sánh &amp; Biên tập <ArrowRight size={11} />
                            </button>
                          ) : <span />}

                          <div className="flex items-center gap-1 shrink-0">
                            {(c.status === "error" || c.status === "completed") && (
                              <button
                                title={c.status === "completed" ? "Dịch lại chương này" : "Thử dịch lại"}
                                onClick={() => retryChapter(c.id)}
                                className="w-7 h-7 rounded-lg border border-[#FF5C5C]/30 bg-[#FF5C5C]/10 flex items-center justify-center text-[#FF5C5C]"
                              >
                                <RefreshCw size={12} />
                              </button>
                            )}
                            <button onClick={() => openEditor(c)} title="Mở editor" className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#8592A6] hover:text-white hover:border-[#FF7A45]/40">
                              <Search size={12} />
                            </button>
                            <button onClick={() => copyChapter(c)} title="Sao chép bản dịch hoặc raw" className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#8592A6] hover:text-white">
                              <Copy size={12} />
                            </button>
                            <button onClick={() => deleteChapter(c)} title="Xóa chương" className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#8592A6] hover:text-[#FF5C5C] hover:border-[#FF5C5C]/40">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {displayChapters.length === 0 && (
                  <div className="col-span-full text-center py-10 text-[13px] text-[#5B6472]">Không có chương nào ở trạng thái này.</div>
                )}
              </div>
              </>
              )}
            </div>
          )}

          {/* ============ TAB: CẤU HÌNH AI ============ */}
          {activeTab === "ai" && (
            <div className="max-w-3xl mx-auto">
              <div className="flex items-center justify-between mb-1.5">
                <h2 className="font-display font-semibold text-[15px] flex items-center gap-2">
                  <Settings2 size={16} className="text-[#7C6CF6]" /> Thứ Tự Ưu Tiên Model
                </h2>
                <button
                  onClick={() => setSelectedModels(["gemini-3.5-flash", "gemini-3.1-flash-lite"])}
                  className="flex items-center gap-1.5 text-[12px] text-[#8592A6] hover:text-white px-3 py-1.5 rounded-lg border border-[#232B3A]"
                >
                  <RotateCcw size={12} /> Đặt lại khuyến nghị
                </button>
              </div>
              <p className="text-[12px] text-[#5B6472] mb-4">
                Model được tick trước có ưu tiên cao hơn. Khi quota hoặc máy chủ lỗi, backend tự chuyển sang model tiếp theo. Các con số quota giả đã được bỏ vì quota thật phụ thuộc project và tier trong Google AI Studio.
              </p>

              <div className="flex flex-col gap-2.5">
                {models.map((model) => {
                  const priorityIdx = selectedModels.indexOf(model.id);
                  const selected = priorityIdx !== -1;
                  return (
                    <button
                      type="button"
                      key={model.id}
                      onClick={() => toggleModel(model.id)}
                      className={`text-left rounded-2xl border p-4 transition-all ${selected ? "bg-[#12161F] border-[#FF7A45]/40 shadow-[0_0_0_1px_rgba(255,122,69,0.15)]" : "bg-[#0D1119] border-[#1B2230] hover:border-[#2A3242]"}`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-2.5">
                          <div className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${selected ? "bg-[#FF7A45] border-[#FF7A45]" : "border-[#3A4354]"}`}>
                            {selected && <CheckSquare size={11} className="text-black" />}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              {selected && <span className="text-[10px] font-mono w-5 h-5 rounded-full bg-[#FF7A45]/15 text-[#FF7A45] flex items-center justify-center">{priorityIdx + 1}</span>}
                              <span className="font-medium text-[13.5px]">{model.name}</span>
                              <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#7C6CF6]/10 text-[#A89CFF] border border-[#7C6CF6]/20">{model.tag}</span>
                            </div>
                            <p className="text-[11.5px] text-[#5B6472] mt-1.5 leading-relaxed">{model.note}</p>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-[#5B6472] shrink-0">{model.id}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============ TAB: PROMPT & TỪ ĐIỂN ============ */}
          {activeTab === "prompt" && (
            <div className="max-w-3xl mx-auto flex flex-col gap-5">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="font-display font-semibold text-[15px] flex items-center gap-2">
                    <Wand2 size={16} className="text-[#7C6CF6]" /> Prompt Dịch
                  </h2>
                  <span className="text-[11px] text-[#5B6472]">Có thể sửa trực tiếp</span>
                </div>
                <textarea
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder='Chưa có — qua tab "Thông tin truyện", tải file lên rồi bấm "Phân Tích Ngữ Cảnh (AI)" để tạo, hoặc tự gõ prompt vào đây.'
                  className="w-full h-40 rounded-xl border border-[#1B2230] bg-[#0D1119] p-3.5 text-[12.5px] text-[#C4CBD6] leading-relaxed resize-none outline-none focus:border-[#7C6CF6]/40"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="font-display font-semibold text-[15px] flex items-center gap-2">
                    <Tag size={16} className="text-[#35D0BA]" /> Từ Điển (Glossary)
                  </h2>
                  <span className="text-[11px] text-[#5B6472]">Có thể sửa trực tiếp</span>
                </div>
                <textarea
                  value={glossaryText}
                  onChange={(e) => setGlossaryText(e.target.value)}
                  placeholder="Chưa có — sẽ tự điền sau khi phân tích ngữ cảnh, hoặc tự gõ danh sách tên riêng vào đây."
                  className="w-full h-40 rounded-xl border border-[#35D0BA]/20 bg-[#35D0BA]/[0.04] p-3.5 text-[12.5px] text-[#C4CBD6] leading-relaxed resize-none outline-none focus:border-[#35D0BA]/40"
                />
              </div>

              <div className="rounded-xl border border-[#1B2230] p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-[13px] text-[#C4CBD6]">
                  <FileArchive size={14} className="text-[#5B6472]" /> Hệ Thống · Backup
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={handleBackup}
                    className="py-2.5 rounded-xl text-[13px] font-medium bg-[#12161F] border border-[#232B3A] flex items-center justify-center gap-2 hover:border-[#35D0BA]/40"
                  >
                    <Save size={13} /> Backup
                  </button>
                  <label className="py-2.5 rounded-xl text-[13px] font-medium bg-[#12161F] border border-[#232B3A] flex items-center justify-center gap-2 hover:border-[#7C6CF6]/40 cursor-pointer">
                    <History size={13} /> Restore
                    <input type="file" accept=".json" className="hidden" onChange={handleRestore} />
                  </label>
                  <button
                    onClick={handleNewProject}
                    className="py-2.5 rounded-xl text-[13px] font-medium bg-[#12161F] border border-[#232B3A] flex items-center justify-center gap-2 hover:border-[#FF5C5C]/40 hover:text-[#FF8A8A]"
                  >
                    <FolderPlus size={13} /> Dự án mới
                  </button>
                </div>
                {restoreMsg && (
                  <div className="text-[11.5px] text-[#35D0BA] bg-[#35D0BA]/10 border border-[#35D0BA]/20 rounded-lg px-3 py-2">
                    {restoreMsg}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============ TAB: THÔNG TIN TRUYỆN ============ */}
          {activeTab === "info" && (
            <div className="max-w-3xl mx-auto flex flex-col gap-4">
              <h2 className="font-display font-semibold text-[15px] flex items-center gap-2 mb-1">
                <BookOpen size={16} className="text-[#FF7A45]" /> Thông Tin Truyện
              </h2>

              <label
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`rounded-2xl border-2 border-dashed p-6 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors ${
                  dragActive ? "border-[#FF7A45] bg-[#FF7A45]/5" : "border-[#232B3A] bg-[#0D1119] hover:border-[#3A4354]"
                }`}
              >
                <input type="file" accept=".epub,.txt" className="hidden" onChange={handleFilePick} />
                <div className="w-10 h-10 rounded-xl bg-[#12161F] border border-[#232B3A] flex items-center justify-center">
                  <UploadCloud size={18} className={dragActive ? "text-[#FF7A45]" : "text-[#5B6472]"} />
                </div>
                {uploadedFile ? (
                  <div>
                    <div className="text-[13px] font-medium text-[#E8ECF1]">{uploadedFile}</div>
                    {uploadStatus === "uploading" && (
                      <div className="text-[11.5px] text-[#7C6CF6] mt-0.5 flex items-center justify-center gap-1.5">
                        <Loader2 size={11} className="spin-slow" /> Đang tải lên &amp; tách chương...
                      </div>
                    )}
                    {uploadStatus === "done" && (
                      <div className="text-[11.5px] text-[#35D0BA] mt-0.5">
                        Đã tách được {chapters.length} chương · sẵn sàng phân tích
                      </div>
                    )}
                    {uploadStatus === "error" && (
                      <div className="text-[11.5px] text-[#FF5C5C] mt-0.5">
                        Lỗi tải lên — kiểm tra backend có đang chạy ở port 8000 không.
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="text-[13px] text-[#C4CBD6]">Kéo thả file <span className="font-medium">.EPUB</span> hoặc <span className="font-medium">.TXT</span> vào đây</div>
                    <div className="text-[11.5px] text-[#5B6472] mt-0.5">hoặc bấm để chọn file từ máy</div>
                  </div>
                )}
              </label>

              {uploadedFile && (
                <div className="rounded-xl border border-[#1B2230] bg-[#0D1119] p-4 flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-[12.5px] text-[#C4CBD6]">
                    <Wand2 size={14} className="text-[#7C6CF6]" /> Chế độ phân tích ngữ cảnh (Translation Bible)
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setAnalyzeMode("full")}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        analyzeMode === "full" ? "border-[#FF7A45]/40 bg-[#FF7A45]/[0.06]" : "border-[#232B3A]"
                      }`}
                    >
                      <div className="text-[12.5px] font-medium text-[#E8ECF1]">Toàn bộ truyện</div>
                      <div className="text-[11px] text-[#5B6472] mt-0.5">Chính xác nhất, phù hợp truyện dưới ~150 chương</div>
                    </button>
                    <button
                      onClick={() => setAnalyzeMode("sample")}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        analyzeMode === "sample" ? "border-[#FF7A45]/40 bg-[#FF7A45]/[0.06]" : "border-[#232B3A]"
                      }`}
                    >
                      <div className="text-[12.5px] font-medium text-[#E8ECF1]">Lấy mẫu đầu / giữa / cuối</div>
                      <div className="text-[11px] text-[#5B6472] mt-0.5">Rẻ &amp; nhanh hơn, hợp truyện siêu dài (500+ chương)</div>
                    </button>
                  </div>

                  <button
                    onClick={runAnalyze}
                    disabled={analyzeStatus === "analyzing"}
                    className="w-full py-2.5 rounded-xl font-medium text-[13px] text-white bg-gradient-to-r from-[#7C6CF6] to-[#FF7A45] shadow-[0_8px_20px_rgba(124,108,246,0.25)] disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {analyzeStatus === "analyzing" ? (
                      <>
                        <Loader2 size={14} className="spin-slow" />
                        {analyzeStage === "extracting"
                          ? `Đang quét... ${analyzeProgress.done}/${analyzeProgress.total || "?"} chunk`
                          : "Đang hợp nhất Translation Bible bằng model ưu tiên..."}
                      </>
                    ) : analyzeStatus === "done" ? (
                      <><CheckSquare size={14} /> Đã tạo Translation Bible — xem ở tab Prompt &amp; Từ điển</>
                    ) : analyzeStatus === "error" ? (
                      <>⚠️ Lỗi — bấm để thử lại</>
                    ) : (
                      <>🔍 Phân Tích Ngữ Cảnh (AI)</>
                    )}
                  </button>

                  {analyzeStatus === "analyzing" && (
                    <div className="flex flex-col gap-1.5">
                      <button onClick={cancelAnalyze} className="self-end text-[11px] text-[#FF5C5C] hover:underline">Hủy phân tích</button>
                      <div className="h-1.5 rounded-full bg-[#1B2230] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#7C6CF6] to-[#FF7A45] transition-all duration-500"
                          style={{
                            width: analyzeStage === "extracting"
                              ? `${analyzeProgress.total ? (analyzeProgress.done / analyzeProgress.total) * 70 : 5}%`
                              : "85%",
                          }}
                        />
                      </div>
                      <div className="text-[11px] text-[#5B6472] text-center">
                        {analyzeStage === "extracting"
                          ? "Bước 1/2 · Trích xuất tên riêng, xưng hô và hệ thống thuật ngữ"
                          : "Bước 2/2 · Hợp nhất bằng structured JSON; nếu model đầu hết quota sẽ tự fallback"}
                      </div>
                    </div>
                  )}

                  {analyzeStatus === "error" && (
                    <div className="text-[11.5px] text-[#FF5C5C] bg-[#FF5C5C]/10 border border-[#FF5C5C]/20 rounded-lg px-3 py-2">
                      {analyzeError}
                    </div>
                  )}

                  {analyzeStatus === "done" && analyzeModelInfo && (
                    <div className="text-[11.5px] text-[#35D0BA] bg-[#35D0BA]/10 border border-[#35D0BA]/20 rounded-lg px-3 py-2">
                      {analyzeModelInfo}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-4">
                {coverImage ? (
                  <img src={coverImage} alt="Cover" className="w-24 h-32 rounded-xl object-cover shrink-0 border border-[#232B3A]" />
                ) : (
                  <div className="w-24 h-32 rounded-xl border border-dashed border-[#2A3242] bg-[#0D1119] flex flex-col items-center justify-center gap-1.5 shrink-0">
                    <ImageIcon size={18} className="text-[#5B6472]" />
                    <span className="text-[10.5px] text-[#5B6472]">Không có bìa</span>
                  </div>
                )}
                <div className="flex-1 flex flex-col gap-2.5">
                  <input
                    value={storyMeta.title}
                    onChange={(e) => setStoryMeta((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Tự nhập tên truyện"
                    className="w-full bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#FF7A45]/40"
                  />
                  <input
                    value={storyMeta.author}
                    onChange={(e) => setStoryMeta((p) => ({ ...p, author: e.target.value }))}
                    placeholder="Tự nhập tác giả"
                    className="w-full bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#FF7A45]/40"
                  />
                  {metadataStatus === "loading" && (
                    <div className="text-[11px] text-[#7C6CF6] flex items-center gap-1.5">
                      <Loader2 size={11} className="spin-slow" /> Đang tự động điền ngôn ngữ, thể loại và thông tin tham khảo...
                    </div>
                  )}
                  {metadataStatus === "error" && (
                    <div className="text-[11px] text-[#FF5C5C]">Không tự điền được — bạn nhập tay bên dưới nhé.</div>
                  )}
                </div>
              </div>

              {[
                { key: "language", label: "Ngôn Ngữ", icon: Globe, placeholder: "VD: Tiếng Anh, Tiếng Hàn..." },
                { key: "genre", label: "Thể Loại", icon: Tag, placeholder: "VD: Fantasy, Action, Isekai" },
                { key: "personality", label: "Tính Cách Main", icon: Users, placeholder: "VD: Lạnh lùng, mưu trí" },
                { key: "setting", label: "Bối Cảnh", icon: MapPin, placeholder: "VD: Học viện phép thuật" },
                { key: "powerSystem", label: "Hệ Thống Sức Mạnh", icon: Zap, placeholder: "VD: Level/Rank/Class, để trống nếu không có" },
              ].map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.key}>
                    <div className="flex items-center gap-1.5 text-[11.5px] text-[#8592A6] mb-1.5 font-medium">
                      <Icon size={12} /> {f.label.toUpperCase()}
                    </div>
                    <input
                      value={storyMeta[f.key]}
                      onChange={(e) => setStoryMeta((p) => ({ ...p, [f.key]: e.target.value }))}
                      placeholder={f.placeholder}
                      className="w-full bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#FF7A45]/40"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* ================= TRANSLATION LOG ================= */}
      {showTranslationLog && (
        <aside className="fixed right-6 top-24 bottom-24 z-40 w-[380px] rounded-2xl border border-[#2A3242] bg-[#080C13]/95 backdrop-blur-xl shadow-[0_28px_70px_rgba(0,0,0,.58)] overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-[#1B2230] flex items-center justify-between">
            <div>
              <div className="font-display text-[13px] font-semibold flex items-center gap-2"><ScrollText size={14} style={{ color: "var(--vn-accent)" }} /> Nhật Ký Dịch</div>
              <div className="text-[10px] text-[#5B6472] mt-0.5">Theo dõi batch, model, thời gian và lỗi quota</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => setTranslationLogs([])} className="text-[10.5px] px-2 py-1 rounded-lg border border-[#232B3A] text-[#667287] hover:text-white">Xóa log</button>
              <button onClick={() => setShowTranslationLog(false)} className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#667287] hover:text-white"><X size={12} /></button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-2">
            {translationLogs.length === 0 && (
              <div className="py-12 text-center text-[12px] text-[#5B6472]">Nhật ký đang trống.</div>
            )}
            {translationLogs.map((entry) => {
              const logMeta = LOG_META[entry.type] || LOG_META.info;
              return (
                <div key={entry.id} className="vn-log-row rounded-xl p-3">
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="text-[9px] font-mono font-semibold" style={{ color: logMeta.color }}>{logMeta.label}</span>
                    <span className="text-[9px] font-mono text-[#4F596A]">{entry.time}</span>
                  </div>
                  <div className="text-[11.5px] leading-relaxed text-[#AAB3C2]">{entry.message}</div>
                </div>
              );
            })}
          </div>

        </aside>
      )}

      {/* ================= FLOATING PROGRESS BAR ================= */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40">
        <div className="flex items-center gap-1 bg-[#0A0D12]/95 backdrop-blur-xl border border-[#232B3A] rounded-full pl-5 pr-2 py-2 shadow-[0_15px_35px_rgba(0,0,0,0.5)]">
          <div className="flex flex-col pr-4 border-r border-[#232B3A] mr-1">
            <span className="text-[9.5px] text-[#5B6472] tracking-wider">TIẾN ĐỘ</span>
            <span className="font-mono text-[13px] font-semibold text-[#35D0BA]">{translating ? `${translationProgress.done} / ${translationProgress.total}` : `${counts.done} / ${counts.total}`}</span>
            <span className="text-[8.5px] text-[#5B6472] mt-0.5">{translating ? "ĐANG DỊCH" : activeTheme.name}</span>
          </div>

          {[
            { icon: Plus, label: "Thêm", title: "Thêm chương thủ công (paste text)", onClick: () => setShowAddChapter(true) },
            { icon: FileDown, label: "Raw", title: "Tải bản gốc (raw) của các chương đã tick", onClick: handleDownloadRaw },
            { icon: Combine, label: "Gộp", title: "Tải các chương đã tick, gộp thành 1 file .txt", onClick: handleDownloadMerged },
            { icon: FileText, label: "Word", title: "Xuất các chương đã tick thành file Word .docx (định dạng giống file Word mẫu: Times New Roman 14, tiêu đề căn giữa, mỗi chương sang trang mới, số trang góc dưới phải)", onClick: handleDownloadWord },
            { icon: BookOpen, label: "Epub", title: "Xuất các chương đã tick thành 1 file .epub", onClick: handleDownloadEpub },
          ].map((b) => {
            const Icon = b.icon;
            return (
              <button
                key={b.label}
                title={b.title}
                onClick={b.onClick}
                className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-full hover:bg-[#12161F] transition-colors"
              >
                <Icon size={15} className="text-[#C4CBD6]" />
                <span className="text-[9px] text-[#5B6472]">{b.label}</span>
              </button>
            );
          })}

          <button
            onClick={() => setCheckedIds([])}
            disabled={checkedIds.length === 0}
            title={`Bỏ chọn toàn bộ ${checkedIds.length} chương đang tick`}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-full hover:bg-[#12161F] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <X size={15} className="text-[#C4CBD6]" />
            <span className="text-[9px] text-[#5B6472]">Bỏ chọn</span>
          </button>

          <button
            onClick={handleTranslateSelected}
            disabled={translating || checkedIds.length === 0}
            title="Dịch đúng các chương đang tick, kể cả chương đã dịch"
            className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-full hover:bg-[#12161F] transition-colors disabled:opacity-40"
          >
            <RefreshCw size={15} className="text-[#C4CBD6]" />
            <span className="text-[9px] text-[#5B6472]">Dịch chọn</span>
          </button>

          <button
            onClick={translating ? stopTranslation : handleStartTranslate}
            title={translating
              ? "Dừng dịch ngay. Chương đang gọi sẽ không ghi đè bản cũ."
              : "Tự động dịch toàn bộ chương Chờ dịch/Lỗi, mỗi lượt tối đa 3 chương; tự dừng khi quota/model lỗi"}
            className={`w-10 h-10 rounded-full bg-gradient-to-br flex items-center justify-center ml-1 transition-all ${
              translating
                ? "from-[#FF5C5C] to-[#D83A52] shadow-[0_6px_16px_rgba(255,92,92,0.38)]"
                : "from-[#FF7A45] to-[#F5A623] shadow-[0_6px_16px_rgba(255,122,69,0.4)]"
            }`}
          >
            {translating
              ? <Square size={15} className="text-white fill-white" />
              : <Play size={16} className="text-black fill-black ml-0.5" />}
          </button>
        </div>
      </div>

      {/* ================= MODAL THÊM CHƯƠNG THỦ CÔNG ================= */}
      {showAddChapter && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-[#0A0D12] border border-[#232B3A] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1B2230]">
              <span className="font-display font-semibold text-[14px] flex items-center gap-2">
                <Plus size={15} className="text-[#FF7A45]" /> Thêm Chương Thủ Công
              </span>
              <button onClick={() => setShowAddChapter(false)} className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#8592A6] hover:text-white">
                <X size={13} />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3">
              <input
                value={newChapterTitle}
                onChange={(e) => setNewChapterTitle(e.target.value)}
                placeholder="Tên chương (VD: Possessed the Weakest)"
                className="w-full bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#FF7A45]/40"
              />
              <textarea
                value={newChapterText}
                onChange={(e) => setNewChapterText(e.target.value)}
                placeholder="Dán nội dung gốc của chương vào đây..."
                className="w-full h-48 bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none resize-none"
              />
              <div className="text-[11px] text-[#5B6472]">
                App sẽ tự bỏ tiêu đề bị lặp ở đầu và chuẩn hóa các dòng trống thừa.
              </div>
              <button
                onClick={handleAddChapter}
                className="w-full py-2.5 rounded-xl font-medium text-[13px] text-white bg-gradient-to-r from-[#FF7A45] to-[#F5A623]"
              >
                Thêm vào danh sách chương
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ================= SPLIT-VIEW EDITOR MODAL ================= */}
      {editorChapter && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-full max-w-5xl max-h-[85vh] bg-[#0A0D12] border border-[#232B3A] rounded-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1B2230]">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#12161F] border border-[#232B3A] flex items-center justify-center">
                  <ListChecks size={14} className="text-[#FF7A45]" />
                </div>
                <div>
                  <div className="font-display font-semibold text-[14px]">So Sánh &amp; Biên Tập</div>
                  <div className="text-[11px] text-[#5B6472] font-mono">
                    {chapterItemLabel(editorChapter)} · {editorChapter.translatedTitle || editorChapter.title}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => navigator.clipboard.writeText(editorText)} className="text-[12px] px-3 py-1.5 rounded-lg border border-[#232B3A] text-[#C4CBD6] flex items-center gap-1.5">
                  <Copy size={12} /> Sao chép
                </button>
                <button
                  onClick={() => {
                    if (!editorChapter) return;
                    const translatedTitle = extractTranslatedTitleFromEditor(editorText, editorChapter);
                    const chapterWithTitle = { ...editorChapter, translatedTitle };
                    const body = stripLeadingChapterHeadings(editorText, chapterWithTitle);
                    setEditorText(withSingleChapterHeading(cleanOnlyExtraBlankLines(body), chapterWithTitle, true));
                  }}
                  title="Chỉ dọn dòng trắng bị dư; giữ ngắt cảnh bình thường"
                  className="text-[12px] px-3 py-1.5 rounded-lg border border-[#232B3A] text-[#C4CBD6] flex items-center gap-1.5 hover:border-[#7C6CF6]/50 hover:text-white"
                >
                  <Combine size={12} /> Dọn dòng dư
                </button>
                <button onClick={saveEditor} className="text-[12px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#FF7A45] to-[#F5A623] text-white flex items-center gap-1.5 font-medium">
                  <Save size={12} /> Lưu Lại
                </button>
                <button onClick={() => setEditorChapter(null)} className="w-8 h-8 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#8592A6] hover:text-white">
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="flex-1 grid grid-cols-2 min-h-0">
              <div className="border-r border-[#1B2230] flex flex-col min-h-0">
                <div className="px-4 py-2.5 border-b border-[#1B2230] flex items-center justify-between">
                  <span className="text-[11.5px] text-[#8592A6] font-medium">BẢN GỐC (RAW)</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#1B2230] text-[#5B6472]">READ-ONLY</span>
                </div>
                <div className="flex-1 overflow-y-auto scrollbar-thin p-4 text-[13px] leading-relaxed text-[#8592A6] whitespace-pre-wrap">
                  {editorChapter.rawText
                    ? withSingleChapterHeading(editorChapter.rawText, editorChapter)
                    : "Nội dung gốc của chương sẽ hiển thị ở đây."}
                </div>
              </div>
              <div className="flex flex-col min-h-0">
                <div className="px-4 py-2.5 border-b border-[#1B2230] flex items-center justify-between">
                  <span className="text-[11.5px] text-[#C4CBD6] font-medium">BẢN DỊCH (EDITOR)</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#35D0BA]/10 text-[#35D0BA] border border-[#35D0BA]/20">EDITABLE</span>
                </div>
                <textarea
                  value={editorText}
                  onChange={(event) => setEditorText(event.target.value)}
                  className="flex-1 bg-transparent outline-none p-4 text-[13px] leading-relaxed text-[#E8ECF1] resize-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= BULK FIND & REPLACE MODAL ================= */}
      {showReplace && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-[#0A0D12] border border-[#232B3A] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1B2230]">
              <div className="flex items-center gap-2.5">
                <ArrowRightLeft size={15} className="text-[#7C6CF6]" />
                <span className="font-display font-semibold text-[14px]">Tìm &amp; Thay Thế Hàng Loạt</span>
              </div>
              <button onClick={() => setShowReplace(false)} className="w-7 h-7 rounded-lg border border-[#232B3A] flex items-center justify-center text-[#8592A6] hover:text-white">
                <X size={13} />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3">
              <p className="text-[12px] text-[#5B6472]">Áp dụng trên {checkedIds.length} chương đang được tick trong danh sách.</p>

              <div>
                <label className="text-[11.5px] text-[#8592A6] mb-1 block">Tìm</label>
                <input
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  placeholder="VD: Ren"
                  className="w-full bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#7C6CF6]/40"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-[#8592A6] mb-1 block">Thay bằng</label>
                <input
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="VD: Renji"
                  className="w-full bg-[#0D1119] border border-[#1B2230] rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#7C6CF6]/40"
                />
              </div>

              {replaceMsg && (
                <div className="text-[12px] text-[#35D0BA] bg-[#35D0BA]/10 border border-[#35D0BA]/20 rounded-lg px-3 py-2">
                  {replaceMsg}
                </div>
              )}

              <button
                onClick={applyBulkReplace}
                className="w-full mt-1 py-2.5 rounded-xl font-medium text-[13px] text-white bg-gradient-to-r from-[#7C6CF6] to-[#FF7A45] shadow-[0_8px_20px_rgba(124,108,246,0.25)]"
              >
                Áp dụng cho {checkedIds.length} chương đã chọn
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
