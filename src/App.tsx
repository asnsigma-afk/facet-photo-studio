import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu } from 'lucide-react';
import { Inspector } from './components/Inspector';
import { ExportModal, PhoneImportModal, SettingsModal } from './components/Modals';
import { Stage } from './components/Stage';
import { ToastStack } from './components/ui';
import { ToolRail } from './components/ToolRail';
import { TopBar } from './components/TopBar';
import {
  BACKGROUND_PRESETS,
  DEFAULT_TOOL_SETTINGS,
  ENHANCE_PRESET,
  FACE_SOURCES,
  SAMPLE_PHOTOS,
  SKY_PRESETS,
  STYLE_PRESETS,
  neutralEdits,
  type ColorizeSettings,
  type ExpandSettings,
  type RetouchSettings,
  type SkySettings,
  type StyleSettings,
  type ToolSettings,
} from './data';
import {
  AI_CHECKING,
  fetchAiStatus,
  generateAiEdit,
  generateAiImage,
  generateAiPlan,
  type AiEditResult,
  type AiPlanPayload,
  type AiPlanResult,
  type AiStatus,
} from './lib/ai';
import { buildCssFilter, computeHistogram, loadImage, resultSource } from './lib/image';
import type { PhonePhoto } from './lib/phone';
import {
  applyLocalBackground,
  applyLocalColorize,
  applyLocalExpand,
  applyLocalRestore,
  applyLocalRetouch,
  applyLocalSky,
  applyLocalStyle,
  applyLocalUpscale,
  dataUrlToBlobUrl,
  downscaleForAi,
  expandDimensions,
  imageSrcForAi,
  toneOf,
  type BackgroundPlan,
  type RestorePlan,
  type UpscalePlan,
} from './lib/tools';
import type {
  Edits,
  FaceSource,
  HistogramData,
  JobState,
  ModalId,
  Photo,
  ToastMessage,
  ToneSettings,
  ToolId,
} from './types';

const MAX_HISTORY = 24;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const TOOL_JOB_TITLES: Record<ToolId, string> = {
  edit: 'Editing photo',
  enhance: 'Enhancing photo',
  retouch: 'Retouching portrait',
  canvas: 'Editing with AI prompt',
  style: 'Styling photo',
  sky: 'Replacing sky',
  colorize: 'Colorizing photo',
  expand: 'Expanding frame',
  face: 'Face swap',
  restore: 'Restoring photo',
  upscale: 'Upscaling photo',
  background: 'Replacing background',
};

function settingsForTool(settings: ToolSettings, tool: ToolId): Record<string, unknown> {
  if (tool === 'enhance') return { ...settings.enhance };
  if (tool === 'face') return { ...settings.face };
  if (tool === 'restore') return { ...settings.restore };
  if (tool === 'upscale') return { ...settings.upscale };
  if (tool === 'background') return { ...settings.background };
  if (tool === 'retouch') return { ...settings.retouch };
  if (tool === 'colorize') return { ...settings.colorize };
  if (tool === 'sky') return { ...settings.sky };
  if (tool === 'style') return { ...settings.style };
  if (tool === 'expand') return { ...settings.expand };
  if (tool === 'canvas') return { ...settings.canvas };
  return {};
}

// Some drag sources (for example file managers on Windows) send an empty MIME
// type. Fall back to the file extension so those photos still import.
const looksLikeImage = (file: File) =>
  file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);

function cloneSamples(): Photo[] {
  return SAMPLE_PHOTOS.map((photo) => ({ ...photo, edits: { ...photo.edits } }));
}

function cloneSettings(): ToolSettings {
  return {
    enhance: { ...DEFAULT_TOOL_SETTINGS.enhance },
    face: { ...DEFAULT_TOOL_SETTINGS.face },
    restore: { ...DEFAULT_TOOL_SETTINGS.restore },
    upscale: { ...DEFAULT_TOOL_SETTINGS.upscale },
    background: { ...DEFAULT_TOOL_SETTINGS.background },
    retouch: { ...DEFAULT_TOOL_SETTINGS.retouch },
    colorize: { ...DEFAULT_TOOL_SETTINGS.colorize },
    sky: { ...DEFAULT_TOOL_SETTINGS.sky },
    style: { ...DEFAULT_TOOL_SETTINGS.style },
    expand: { ...DEFAULT_TOOL_SETTINGS.expand },
    canvas: { ...DEFAULT_TOOL_SETTINGS.canvas },
  };
}

function noteFor(tool: ToolId, photo: Photo): string | null {
  if (photo.edits.effect) {
    return `${photo.edits.effect} applied · drag Compare to inspect`;
  }
  if (tool === 'face') {
    return photo.edits.faceSwapPreview ? 'AI face swap applied · drag Compare to inspect' : null;
  }
  if (tool === 'background') {
    return photo.edits.bgPreset !== 'original'
      ? 'Background replaced · drag Compare to inspect'
      : null;
  }
  if (tool === 'upscale') {
    return photo.edits.upscaled ? 'Upscaled result ready · export to save it' : null;
  }
  if (tool === 'restore') {
    return photo.edits.restored ? 'Restored result live · drag Compare to inspect' : null;
  }
  return null;
}

export default function App() {
  const [photos, setPhotos] = useState<Photo[]>(cloneSamples);
  const photosRef = useRef(photos);
  const [activeId, setActiveId] = useState('anya');
  const [activeTool, setActiveTool] = useState<ToolId>('edit');
  const [past, setPast] = useState<Photo[][]>([]);
  const [future, setFuture] = useState<Photo[][]>([]);
  const dragSnapshotRef = useRef<Photo[] | null>(null);
  const dragDirtyRef = useRef(false);

  const [faceSource, setFaceSource] = useState<FaceSource>({ ...FACE_SOURCES[0] });
  const [settings, setSettings] = useState<ToolSettings>(cloneSettings);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [job, setJob] = useState<JobState | null>(null);
  const jobTokenRef = useRef(0);
  const [modal, setModal] = useState<ModalId>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);
  const [aiStatus, setAiStatus] = useState<AiStatus>(AI_CHECKING);
  const aiRefreshSeqRef = useRef(0);
  const [copiedTone, setCopiedTone] = useState<ToneSettings | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importCounterRef = useRef(0);
  const importedUrlsRef = useRef<string[]>([]);
  const histPhotoRef = useRef<string | null>(null);

  const activePhoto = useMemo(
    () => photos.find((photo) => photo.id === activeId) ?? photos[0],
    [photos, activeId],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'ok') => {
    const id = ++toastIdRef.current;
    setToasts((current) => [...current.slice(-2), { id, tone, text }]);
    window.setTimeout(
      () => setToasts((current) => current.filter((toast) => toast.id !== id)),
      tone === 'warn' ? 6800 : 5400,
    );
  }, []);

  useEffect(() => {
    document.title = `Facet — ${activePhoto.name}`;
  }, [activePhoto.name]);

  // Live histogram: follows the active frame, the demo restore, and all tone edits.
  // The old chart stays visible while the new one is computed, so the panel does
  // not flash empty during slider drags.
  useEffect(() => {
    let cancelled = false;
    if (histPhotoRef.current !== activePhoto.id) {
      histPhotoRef.current = activePhoto.id;
      setHistogram(null);
    }
    const timer = window.setTimeout(() => {
      const src = resultSource(activePhoto, true);
      const filter = buildCssFilter(activePhoto.edits);
      computeHistogram(src, filter).then((data) => {
        if (!cancelled && data) setHistogram(data);
      });
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activePhoto.src,
    activePhoto.aiSrc,
    activePhoto.edits.restored,
    activePhoto.edits.upscaled,
    activePhoto.edits.faceSwapPreview,
    activePhoto.edits.bgPreset,
    activePhoto.edits.effect,
    activePhoto.edits.exposure,
    activePhoto.edits.contrast,
    activePhoto.edits.highlights,
    activePhoto.edits.shadows,
    activePhoto.edits.warmth,
    activePhoto.edits.tint,
    activePhoto.edits.vibrance,
    activePhoto.edits.fade,
    activePhoto.edits.vignette,
    activePhoto.edits.sharpen,
  ]);

  // Stop background jobs and release imported object URLs when the app closes.
  useEffect(() => {
    return () => {
      jobTokenRef.current += 1;
      importedUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      importedUrlsRef.current = [];
    };
  }, []);

  const applyPhotos = useCallback((next: Photo[]) => {
    photosRef.current = next;
    setPhotos(next);
    // Undoing a removed import must never leave the selection on a missing frame.
    setActiveId((current) => (next.some((photo) => photo.id === current) ? current : next[0].id));
  }, []);

  const commitPhotos = useCallback(
    (next: Photo[]) => {
      const previous = photosRef.current;
      setPast((history) => [...history.slice(-(MAX_HISTORY - 1)), previous]);
      setFuture([]);
      applyPhotos(next);
    },
    [applyPhotos],
  );

  const commitEdits = useCallback(
    (photoId: string, patch: Partial<Edits>) => {
      const next = photosRef.current.map((photo) =>
        photo.id === photoId ? { ...photo, edits: { ...photo.edits, ...patch } } : photo,
      );
      commitPhotos(next);
    },
    [commitPhotos],
  );

  const commitPhotoPatch = useCallback(
    (photoId: string, patch: Partial<Photo>) => {
      const next = photosRef.current.map((photo) =>
        photo.id === photoId ? { ...photo, ...patch } : photo,
      );
      commitPhotos(next);
    },
    [commitPhotos],
  );

  const trackUrl = useCallback((url: string) => {
    importedUrlsRef.current.push(url);
    return url;
  }, []);

  const undo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture([photosRef.current, ...future].slice(0, MAX_HISTORY));
    applyPhotos(previous);
  }, [past, future, applyPhotos]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture(future.slice(1));
    setPast([...past.slice(-(MAX_HISTORY - 1)), photosRef.current]);
    applyPhotos(next);
  }, [past, future, applyPhotos]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (modal || job) return;
      const meta = event.ctrlKey || event.metaKey;
      if (!meta) return;
      // Let text fields keep their own undo. Sliders still use photo undo.
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        target?.isContentEditable ||
        tag === 'TEXTAREA' ||
        (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range')
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, modal, job]);

  /* ---------- Live slider edits ---------- */

  const handleEditBegin = () => {
    if (!dragSnapshotRef.current) {
      dragSnapshotRef.current = photosRef.current;
      dragDirtyRef.current = false;
    }
  };

  const handleEdit = (patch: Partial<Edits>) => {
    const next = photosRef.current.map((photo) =>
      photo.id === activePhoto.id ? { ...photo, edits: { ...photo.edits, ...patch } } : photo,
    );
    if (dragSnapshotRef.current) dragDirtyRef.current = true;
    applyPhotos(next);
  };

  const handleEditEnd = () => {
    const snapshot = dragSnapshotRef.current;
    if (snapshot && dragDirtyRef.current) {
      const before = snapshot.find((photo) => photo.id === activePhoto.id)?.edits;
      const now = photosRef.current.find((photo) => photo.id === activePhoto.id)?.edits;
      // Skip a history entry when the drag ended on the same values.
      if (JSON.stringify(before) !== JSON.stringify(now)) {
        setPast((history) => [...history.slice(-(MAX_HISTORY - 1)), snapshot]);
        setFuture([]);
      }
    }
    dragSnapshotRef.current = null;
    dragDirtyRef.current = false;
  };

  const handleReset = () => {
    commitEdits(activePhoto.id, { ...neutralEdits() });
    pushToast('Adjustments reset to the original frame.', 'info');
  };

  const handleHideRestore = () => {
    commitEdits(activePhoto.id, { restored: false });
    pushToast('Restored frame hidden. The damaged print is back.', 'info');
  };

  const handleCommitEdit = (patch: Partial<Edits>) => {
    commitEdits(activePhoto.id, patch);
  };

  /* ---------- AI edit assistant ---------- */

  const refreshAi = useCallback(async () => {
    const seq = ++aiRefreshSeqRef.current;
    setAiStatus((current) => ({
      ...current,
      state: 'checking',
      detail: 'Checking the AI service.',
    }));
    const status = await fetchAiStatus();
    // Ignore an older reply that lands after a newer refresh or a settings change.
    if (aiRefreshSeqRef.current === seq) setAiStatus(status);
  }, []);

  useEffect(() => {
    void refreshAi();
  }, [refreshAi]);

  const handleCopyEdits = () => {
    setCopiedTone(toneOf(activePhoto.edits));
    pushToast('Tone settings copied. Paste them onto any photo.', 'info');
  };

  const handlePasteEdits = () => {
    if (!copiedTone) return;
    commitEdits(activePhoto.id, { ...copiedTone, enhanced: false });
    pushToast('Tone settings pasted onto this photo.', 'ok');
  };

  const handleAiSettingsChanged = useCallback(
    (message: string) => {
      pushToast(message, 'ok');
      void refreshAi();
    },
    [pushToast, refreshAi],
  );

  const handleAiEdit = async (prompt: string): Promise<AiEditResult> => {
    const targetId = activePhoto.id;
    const current: ToneSettings = toneOf(activePhoto.edits);

    let image: string | undefined;
    try {
      image = await downscaleForAi(activePhoto, 768);
    } catch {
      image = undefined;
    }

    let result: AiEditResult;
    try {
      result = await generateAiEdit({ prompt, current, image });
    } catch {
      result = {
        ok: false,
        code: 'unreachable',
        error: 'The AI service could not be reached. Local editing still works.',
      };
    }

    if (result.ok && result.adjustments) {
      const latest = photosRef.current.find((photo) => photo.id === targetId);
      if (latest) {
        const suggestions = result.adjustments;
        const changed = (
          [
            'exposure',
            'contrast',
            'highlights',
            'shadows',
            'warmth',
            'tint',
            'vibrance',
            'fade',
            'vignette',
            'sharpen',
          ] as const
        ).some((key) => suggestions[key] !== latest.edits[key]);
        if (changed) {
          commitEdits(targetId, { ...suggestions, enhanced: true });
          pushToast(`AI edit applied${result.title ? `: ${result.title}` : ''}.`, 'ok');
        } else {
          pushToast('AI replied with no change to the current edit.', 'info');
        }
        return { ...result, applied: changed };
      }
    }

    if (
      result.code === 'unreachable' ||
      result.code === 'not_configured' ||
      result.code === 'provider_error'
    ) {
      void refreshAi();
    }
    return result;
  };

  /* ---------- Imports ---------- */

  const handleFiles = useCallback(
    async (files: File[]) => {
      const candidates = files.filter(looksLikeImage);
      if (candidates.length === 0) {
        pushToast('Choose an image file: JPG, PNG, or WebP.', 'warn');
        return;
      }

      // Decode in parallel so a batch of photos opens in one wait.
      const opened = await Promise.all(
        candidates.slice(0, 16).map(async (file): Promise<Photo | null> => {
          const src = URL.createObjectURL(file);
          try {
            const image = await loadImage(src);
            importedUrlsRef.current.push(src);
            const id = `local-${Date.now()}-${++importCounterRef.current}`;
            return {
              id,
              name: file.name.replace(/\.[^.]+$/, '') || 'Imported photo',
              subtitle: 'Imported from this PC',
              src,
              width: image.naturalWidth || 1,
              height: image.naturalHeight || 1,
              kind: 'import',
              edits: neutralEdits(),
            };
          } catch {
            URL.revokeObjectURL(src);
            pushToast(`Could not open ${file.name}. Use a JPG, PNG, or WebP file.`, 'warn');
            return null;
          }
        }),
      );
      const added = opened.filter((item): item is Photo => item !== null);

      if (added.length > 0) {
        commitPhotos([...photosRef.current, ...added]);
        setActiveId(added[0].id);
        pushToast(
          `${added.length} ${added.length === 1 ? 'photo' : 'photos'} added from this PC.`,
          'ok',
        );
      }
    },
    [commitPhotos, pushToast],
  );

  const handlePhonePhotos = useCallback(
    async (incoming: PhonePhoto[]) => {
      if (incoming.length === 0) return;
      const added: Photo[] = [];
      for (const item of incoming.slice(0, 16)) {
        try {
          const src = await dataUrlToBlobUrl(item.data);
          const image = await loadImage(src);
          trackUrl(src);
          added.push({
            id: `phone-${Date.now()}-${++importCounterRef.current}`,
            name: item.name.replace(/\.[^.]+$/, '') || 'Phone photo',
            subtitle: 'Sent from phone',
            src,
            width: image.naturalWidth || 1,
            height: image.naturalHeight || 1,
            kind: 'import',
            edits: neutralEdits(),
          });
        } catch {
          pushToast('A phone photo could not be opened. Use a JPG, PNG, or WebP photo.', 'warn');
        }
      }
      if (added.length === 0) return;
      commitPhotos([...photosRef.current, ...added]);
      setActiveId(added[0].id);
      pushToast(
        `${added.length} ${added.length === 1 ? 'photo' : 'photos'} added from phone.`,
        'ok',
      );
    },
    [commitPhotos, pushToast, trackUrl],
  );

  const handleFaceSourceUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      pushToast('Choose a face photo: JPG, PNG, or WebP.', 'warn');
      return;
    }
    const src = URL.createObjectURL(file);
    try {
      await loadImage(src);
      importedUrlsRef.current.push(src);
      setFaceSource({
        id: `face-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, '') || 'Custom face',
        subtitle: 'Custom identity',
        src,
      });
      pushToast('Source identity updated. Run face swap to use it.', 'info');
    } catch {
      URL.revokeObjectURL(src);
      pushToast('That face photo could not be opened. Use a JPG, PNG, or WebP file.', 'warn');
    }
  };

  /* ---------- AI tool jobs (AI plan + image model + local fallback) ---------- */

  const runJob = async (tool: ToolId) => {
    if (job) return;
    const photo = photosRef.current.find((item) => item.id === activePhoto.id) ?? photosRef.current[0];
    if (!photo) return;
    if (tool === 'canvas' && settings.canvas.prompt.trim().length < 2) {
      pushToast('Describe the change you want, then run again.', 'warn');
      return;
    }
    const token = ++jobTokenRef.current;
    const alive = () => token === jobTokenRef.current;
    const setStep = (title: string, step: string, progress: number, kicker: string, hint: string) => {
      if (!alive()) return;
      setJob({ title, step, progress, kicker, hint });
    };

    setStep(
      TOOL_JOB_TITLES[tool],
      'Reading the photo',
      8,
      aiStatus.state === 'connected' ? 'AI + on-device' : 'On-device',
      aiStatus.state === 'connected' ? aiStatus.model || 'AI connected' : 'Local fallback',
    );

    try {
      // Ask the one configured AI API for a plan when it is connected.
      // Local tools still run when AI is offline or the provider fails.
      let plan: AiPlanResult | null = null;
      if (aiStatus.state === 'connected') {
        setStep(TOOL_JOB_TITLES[tool], 'AI is looking at the photo', 16, 'AI plan', aiStatus.model || '');
        try {
          const payload: AiPlanPayload = {
            tool,
            current: toneOf(photo.edits),
            settings: settingsForTool(settings, tool),
          };
          if (tool === 'canvas') payload.prompt = settings.canvas.prompt.trim();
          if (tool === 'face') {
            const [target, source] = await Promise.all([
              downscaleForAi(photo, 768),
              imageSrcForAi(faceSource.src, 768),
            ]);
            payload.images = [target, source];
          } else {
            payload.image = await downscaleForAi(photo, 768);
          }
          plan = await generateAiPlan(payload);
        } catch {
          plan = null;
        }
        if (!alive()) return;
        if (!plan || !plan.ok) plan = null;
      }

      const makeAiImage = async (
        prompt: string,
        options: { maxEdge?: number; width?: number; height?: number } = {},
      ): Promise<{ url: string; error: string }> => {
        if (aiStatus.state !== 'connected') {
          return { url: '', error: 'AI is not connected.' };
        }
        try {
          const source = await downscaleForAi(photo, options.maxEdge ?? 1200);
          const result = await generateAiImage({
            prompt,
            images: [source],
            width: options.width ?? photo.width,
            height: options.height ?? photo.height,
          });
          if (!result.ok || !result.image) {
            return {
              url: '',
              error: result.error || 'The provider image model could not finish this edit.',
            };
          }
          return { url: await dataUrlToBlobUrl(result.image), error: '' };
        } catch {
          return { url: '', error: 'The AI image request failed. Local processing still works.' };
        }
      };

      if (tool === 'enhance') {
        setStep(
          'Enhancing photo',
          'Balancing light, color, and detail',
          60,
          plan ? 'AI plan' : 'On-device',
          'Tone edits',
        );
        const adjustments: ToneSettings = plan?.adjustments ?? ENHANCE_PRESET;
        commitEdits(photo.id, { ...adjustments, enhanced: true });
        await wait(180);
        if (!alive()) return;
        setJob(null);
        pushToast(
          plan
            ? `AI enhance applied${plan.title ? `: ${plan.title}` : ''}.`
            : 'Auto enhance applied on this PC.',
          'ok',
        );
        return;
      }

      if (
        tool === 'retouch' ||
        tool === 'colorize' ||
        tool === 'sky' ||
        tool === 'style' ||
        tool === 'expand'
      ) {
        let nextSettings: Record<string, unknown> = {};
        let effectLabel = '';
        let prompt = '';
        if (tool === 'retouch') {
          const planned = (plan?.settings ?? {}) as Partial<RetouchSettings>;
          const next = { ...DEFAULT_TOOL_SETTINGS.retouch, ...planned };
          nextSettings = next;
          setSettings((current) => ({ ...current, retouch: { ...next } }));
          effectLabel = 'Retouch';
          prompt =
            plan?.imagePrompt ||
            `Natural portrait retouch. Skin smoothing ${next.skin}%, blemish cleanup ${next.blemish}%, eye clarity ${next.eyes}%, tone evening ${next.tone}%. Keep pores, face shape, and identity the same.`;
        } else if (tool === 'colorize') {
          const planned = (plan?.settings ?? {}) as Partial<ColorizeSettings>;
          const next = { ...DEFAULT_TOOL_SETTINGS.colorize, ...planned };
          nextSettings = next;
          setSettings((current) => ({ ...current, colorize: { ...next } }));
          effectLabel = 'Colorize';
          prompt =
            plan?.imagePrompt ||
            `Colorize this photo with natural, restrained ${next.mood} color at ${next.strength}% strength. Keep all original detail, grain, faces, and composition.`;
        } else if (tool === 'sky') {
          const planned = (plan?.settings ?? {}) as Partial<SkySettings>;
          const next = { ...DEFAULT_TOOL_SETTINGS.sky, ...planned };
          nextSettings = next;
          setSettings((current) => ({ ...current, sky: { ...next } }));
          const preset = SKY_PRESETS.find((item) => item.id === next.preset) ?? SKY_PRESETS[0];
          effectLabel = `Sky: ${preset.label}`;
          prompt =
            plan?.imagePrompt ||
            `Replace only the sky with a ${preset.label.toLowerCase()} sky (${preset.note}), opacity ${next.opacity}%. Keep the subject, foreground, buildings, horizon, and light direction natural with clean edges.`;
        } else if (tool === 'style') {
          const planned = (plan?.settings ?? {}) as Partial<StyleSettings>;
          const next = { ...DEFAULT_TOOL_SETTINGS.style, ...planned };
          nextSettings = next;
          setSettings((current) => ({ ...current, style: { ...next } }));
          const preset = STYLE_PRESETS.find((item) => item.id === next.preset) ?? STYLE_PRESETS[0];
          effectLabel = `Style: ${preset.label}`;
          prompt =
            plan?.imagePrompt ||
            `Restyle this photo as ${preset.label.toLowerCase()} (${preset.note}) at ${next.strength}% strength. Keep the main subject, pose, and composition clear.`;
        } else {
          const planned = (plan?.settings ?? {}) as Partial<ExpandSettings>;
          const next = { ...DEFAULT_TOOL_SETTINGS.expand, ...planned };
          nextSettings = next;
          setSettings((current) => ({ ...current, expand: { ...next } }));
          effectLabel = `Expanded ${next.ratio}`;
          prompt =
            plan?.imagePrompt ||
            `Extend the scene outward to a ${next.ratio} aspect ratio. Continue the background and lighting naturally beyond the original frame. Keep the original subject unchanged in the center.`;
        }

        setStep(
          TOOL_JOB_TITLES[tool],
          plan ? 'AI is building the edit' : 'On-device render',
          45,
          plan ? 'AI + image model' : 'On-device',
          effectLabel,
        );
        let nextUrl = '';
        let aiUsed = false;
        let targetW = photo.width;
        let targetH = photo.height;
        if (tool === 'expand') {
          const dims = expandDimensions(
            photo.width,
            photo.height,
            (nextSettings as unknown as ExpandSettings).ratio,
          );
          targetW = dims.width;
          targetH = dims.height;
        }
        if (plan) {
          const result = await makeAiImage(prompt, {
            maxEdge: 1400,
            width: targetW,
            height: targetH,
          });
          if (result.url) {
            nextUrl = result.url;
            aiUsed = true;
          }
        }
        if (!alive()) {
          if (nextUrl) URL.revokeObjectURL(nextUrl);
          return;
        }
        if (!nextUrl) {
          setStep(TOOL_JOB_TITLES[tool], 'Finishing the frame on this PC', 72, 'On-device', effectLabel);
          if (tool === 'retouch') {
            const local = await applyLocalRetouch(photo, nextSettings as unknown as RetouchSettings);
            nextUrl = local.url;
          } else if (tool === 'colorize') {
            const local = await applyLocalColorize(photo, nextSettings as unknown as ColorizeSettings);
            nextUrl = local.url;
          } else if (tool === 'sky') {
            const local = await applyLocalSky(photo, nextSettings as unknown as SkySettings);
            nextUrl = local.url;
          } else if (tool === 'style') {
            const local = await applyLocalStyle(photo, nextSettings as unknown as StyleSettings);
            nextUrl = local.url;
          } else {
            const local = await applyLocalExpand(photo, nextSettings as unknown as ExpandSettings);
            nextUrl = local.url;
            targetW = local.width;
            targetH = local.height;
          }
        } else if (tool === 'expand') {
          try {
            const rendered = await loadImage(nextUrl);
            targetW = rendered.naturalWidth || targetW;
            targetH = rendered.naturalHeight || targetH;
          } catch {
            // Keep the planned target size.
          }
        }
        if (!alive()) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        trackUrl(nextUrl);
        const latest = photosRef.current.find((item) => item.id === photo.id);
        if (!latest) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        commitPhotoPatch(photo.id, {
          aiSrc: nextUrl,
          ...(tool === 'expand' ? { width: targetW, height: targetH } : {}),
          edits: {
            ...latest.edits,
            ...(tool === 'expand' ? { cropX: 0, cropY: 0, cropW: 1, cropH: 1 } : {}),
            effect: aiUsed ? effectLabel : `${effectLabel} (local)`,
          },
        });
        setJob(null);
        pushToast(
          aiUsed
            ? `${effectLabel} applied with AI. Drag Compare to inspect it.`
            : `${effectLabel} applied on this PC. Drag Compare to inspect it.`,
          'ok',
        );
        return;
      }

      if (tool === 'canvas') {
        if (aiStatus.state !== 'connected') {
          setJob(null);
          pushToast('The Prompt tool needs AI. Add your provider in AI settings, then run again.', 'warn');
          return;
        }
        const userPrompt = settings.canvas.prompt.trim();
        const prompt = plan?.imagePrompt || userPrompt;
        setStep(
          TOOL_JOB_TITLES.canvas,
          'Sending your prompt to the image model',
          48,
          'AI image model',
          plan?.title || 'Prompt',
        );
        const result = await makeAiImage(prompt, { maxEdge: 1400 });
        if (!alive()) {
          if (result.url) URL.revokeObjectURL(result.url);
          return;
        }
        if (!result.url) {
          setJob(null);
          pushToast(result.error || 'The provider image model could not finish this edit.', 'warn');
          return;
        }
        trackUrl(result.url);
        const latest = photosRef.current.find((item) => item.id === photo.id);
        if (!latest) {
          URL.revokeObjectURL(result.url);
          return;
        }
        commitPhotoPatch(photo.id, {
          aiSrc: result.url,
          edits: { ...latest.edits, effect: plan?.title || 'AI prompt' },
        });
        setJob(null);
        pushToast(
          `AI edit applied${plan?.title ? `: ${plan.title}` : ''}. Drag Compare to inspect it.`,
          'ok',
        );
        return;
      }

      if (tool === 'restore') {
        const planned = (plan?.settings ?? {}) as unknown as Partial<RestorePlan>;
        const nextSettings: RestorePlan = { ...DEFAULT_TOOL_SETTINGS.restore, ...planned };
        setSettings((current) => ({ ...current, restore: { ...nextSettings } }));

        setStep(
          'Restoring photo',
          'Repairing fade, dust, and detail',
          45,
          plan ? 'AI + on-device' : 'On-device',
          'Restore',
        );
        let nextUrl = '';
        let aiImageUsed = false;
        if (plan) {
          try {
            const sourceData = await imageSrcForAi(resultSource(photo, true), 1400);
            const result = await generateAiImage({
              prompt: `Restore this old damaged photo. ${
                plan.imagePrompt ||
                'Repair scratches, creases, dust, and fading. Recover natural facial detail and color while keeping the same person, composition, and framing.'
              }`,
              images: [sourceData],
              width: photo.width,
              height: photo.height,
            });
            if (result.ok && result.image) {
              nextUrl = await dataUrlToBlobUrl(result.image);
              aiImageUsed = true;
            }
          } catch {
            nextUrl = '';
          }
        }
        if (!alive()) {
          if (nextUrl) URL.revokeObjectURL(nextUrl);
          return;
        }
        if (!nextUrl) {
          setStep(
            'Restoring photo',
            'Finishing the restored frame',
            75,
            'On-device',
            'Restore',
          );
          const local = await applyLocalRestore(
            photo,
            nextSettings,
            plan?.adjustments ?? null,
          );
          nextUrl = local.url;
        }
        if (!alive()) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        trackUrl(nextUrl);
        const latest = photosRef.current.find((item) => item.id === photo.id);
        if (!latest) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        commitPhotoPatch(photo.id, {
          aiSrc: nextUrl,
          edits: { ...latest.edits, restored: true },
        });
        setJob(null);
        pushToast(
          aiImageUsed
            ? 'AI restore applied. Drag Compare to inspect it.'
            : 'Restored on this PC. Drag Compare to inspect it.',
          'ok',
        );
        return;
      }

      if (tool === 'upscale') {
        const planned = (plan?.settings ?? {}) as unknown as Partial<UpscalePlan>;
        const nextSettings: UpscalePlan = { ...DEFAULT_TOOL_SETTINGS.upscale, ...planned };
        setSettings((current) => ({ ...current, upscale: { ...nextSettings } }));
        setStep(
          'Upscaling to 4K',
          'Estimating detail and smoothing noise',
          55,
          plan ? 'AI + on-device' : 'On-device',
          'Up to 4K',
        );
        const local = await applyLocalUpscale(photo, nextSettings);
        if (!alive()) {
          URL.revokeObjectURL(local.url);
          return;
        }
        trackUrl(local.url);
        const latest = photosRef.current.find((item) => item.id === photo.id);
        if (!latest) {
          URL.revokeObjectURL(local.url);
          return;
        }
        commitPhotoPatch(photo.id, {
          aiSrc: local.url,
          width: local.width,
          height: local.height,
          edits: { ...latest.edits, upscaled: true },
        });
        setJob(null);
        pushToast(
          `Upscaled to ${local.width} × ${local.height} px${plan ? ' with AI settings' : ''}.`,
          'ok',
        );
        return;
      }

      if (tool === 'background') {
        const planned = (plan?.settings ?? {}) as unknown as Partial<BackgroundPlan>;
        const nextSettings: BackgroundPlan = {
          ...DEFAULT_TOOL_SETTINGS.background,
          ...planned,
        };
        if (!planned.preset) nextSettings.preset = settings.background.preset;
        if (nextSettings.preset === 'original') nextSettings.preset = 'clay';
        setSettings((current) => ({ ...current, background: { ...nextSettings } }));
        const preset =
          BACKGROUND_PRESETS.find((item) => item.id === nextSettings.preset) ??
          BACKGROUND_PRESETS[1];
        setStep(
          'Replacing background',
          'Separating the subject and building the scene',
          45,
          plan ? 'AI plan' : 'On-device',
          preset.label,
        );
        let nextUrl = '';
        let aiImageUsed = false;
        if (plan) {
          try {
            const sourceData = await downscaleForAi(photo, 1200);
            const result = await generateAiImage({
              prompt:
                plan.imagePrompt ||
                `Replace the background of this photo with a ${preset.label} studio backdrop (${preset.note}). Keep the subject exactly the same: same face, hair, clothing, pose, and lighting. Use clean natural edges and a soft contact shadow.`,
              images: [sourceData],
              width: photo.width,
              height: photo.height,
            });
            if (result.ok && result.image) {
              nextUrl = await dataUrlToBlobUrl(result.image);
              aiImageUsed = true;
            }
          } catch {
            nextUrl = '';
          }
        }
        if (!alive()) {
          if (nextUrl) URL.revokeObjectURL(nextUrl);
          return;
        }
        if (!nextUrl) {
          setStep(
            'Replacing background',
            'Blending subject and backdrop',
            70,
            'On-device',
            preset.label,
          );
          const local = await applyLocalBackground(photo, nextSettings, {
            label: preset.label,
            image: preset.image,
            stops: preset.stops,
          });
          nextUrl = local.url;
        }
        if (!alive()) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        trackUrl(nextUrl);
        const latest = photosRef.current.find((item) => item.id === photo.id);
        if (!latest) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        commitPhotoPatch(photo.id, {
          aiSrc: nextUrl,
          edits: { ...latest.edits, bgPreset: nextSettings.preset },
        });
        setJob(null);
        pushToast(
          aiImageUsed
            ? 'AI background applied. Drag Compare to inspect it.'
            : `Background replaced on this PC (${preset.label}). Drag Compare to inspect it.`,
          'ok',
        );
        return;
      }

      if (tool === 'face') {
        const planned = (plan?.settings ?? {}) as unknown as Partial<ToolSettings['face']>;
        const nextSettings = { ...DEFAULT_TOOL_SETTINGS.face, ...planned };
        setSettings((current) => ({ ...current, face: { ...nextSettings } }));
        if (aiStatus.state !== 'connected') {
          setJob(null);
          pushToast('Face swap needs AI. Add your provider in AI settings, then run again.', 'warn');
          return;
        }
        setStep(
          'Face swap',
          'Embedding both faces and matching light',
          45,
          'AI + image model',
          `${nextSettings.identity}% identity`,
        );
        let nextUrl = '';
        try {
          const [targetData, sourceData] = await Promise.all([
            downscaleForAi(photo, 1200),
            imageSrcForAi(faceSource.src, 1200),
          ]);
          const result = await generateAiImage({
            prompt:
              plan?.imagePrompt ||
              'Swap the face of the person in the first image with the face of the person in the second image. Keep the pose, expression, hair, clothing, lighting, and background of the first image. Match skin tone and blend naturally.',
            images: [targetData, sourceData],
            width: photo.width,
            height: photo.height,
          });
          if (!result.ok || !result.image) {
            setJob(null);
            pushToast(result.error || 'The AI provider could not run the face swap.', 'warn');
            return;
          }
          nextUrl = await dataUrlToBlobUrl(result.image);
        } catch {
          setJob(null);
          pushToast('The AI provider could not run the face swap.', 'warn');
          return;
        }
        if (!alive()) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        trackUrl(nextUrl);
        const latest = photosRef.current.find((item) => item.id === photo.id);
        if (!latest) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        commitPhotoPatch(photo.id, {
          aiSrc: nextUrl,
          edits: { ...latest.edits, faceSwapPreview: true },
        });
        setJob(null);
        pushToast(
          `Face swap applied${plan?.title ? `: ${plan.title}` : ''}. Drag Compare to inspect it.`,
          'ok',
        );
        return;
      }
    } catch (error) {
      if (!alive()) return;
      setJob(null);
      pushToast(
        error instanceof Error ? error.message : 'The tool could not finish this photo.',
        'warn',
      );
    }
  };

  /* ---------- Wiring ---------- */

  const closeModal = useCallback(() => setModal(null), []);

  const handleExported = useCallback(
    (message: string, tone: ToastMessage['tone'] = 'ok') => pushToast(message, tone),
    [pushToast],
  );

  // Stable callbacks so the top bar and tool rail can skip re-renders.
  const openImport = useCallback(() => fileInputRef.current?.click(), []);
  const openPhone = useCallback(() => setModal('phone'), []);
  const openExport = useCallback(() => setModal('export'), []);
  const openSettings = useCallback(() => setModal('settings'), []);
  const refreshAiClick = useCallback(() => void refreshAi(), [refreshAi]);

  function updateSettings<K extends keyof ToolSettings>(key: K, value: ToolSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  const aiNote = noteFor(activeTool, activePhoto);
  const aiConnected = aiStatus.state === 'connected';
  const aiFooterText = aiConnected
    ? `AI connected${aiStatus.model ? ` · ${aiStatus.model}` : ''}`
    : aiStatus.state === 'checking'
      ? 'Checking AI service'
      : aiStatus.state === 'not-configured'
        ? 'AI not configured'
        : aiStatus.state === 'unreachable'
          ? 'AI gateway offline'
          : 'AI needs attention';
  const aiFooterClass = aiConnected ? 'ok' : aiStatus.state === 'checking' ? '' : 'warn';

  return (
    <div className="app">
      <TopBar
        projectName={activePhoto.name}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={undo}
        onRedo={redo}
        onImport={openImport}
        onOpenPhone={openPhone}
        onOpenExport={openExport}
        onOpenSettings={openSettings}
      />

      <div className="workspace">
        <ToolRail activeTool={activeTool} onSelect={setActiveTool} />
        <Stage
          photo={activePhoto}
          photos={photos}
          aiNote={aiNote}
          job={job}
          onSelectPhoto={setActiveId}
          onImportClick={openImport}
          onDropFiles={handleFiles}
        />
        <Inspector
          photo={activePhoto}
          tool={activeTool}
          photos={photos}
          faceSource={faceSource}
          onFaceSourceChange={setFaceSource}
          onFaceSourceUpload={handleFaceSourceUpload}
          settings={settings}
          onSettingsChange={updateSettings}
          histogram={histogram}
          onEdit={handleEdit}
          onEditBegin={handleEditBegin}
          onEditEnd={handleEditEnd}
          onReset={handleReset}
          onHideRestore={handleHideRestore}
          onRun={runJob}
          aiStatus={aiStatus}
          onAiEdit={handleAiEdit}
          onRefreshAi={refreshAiClick}
          onCommitEdit={handleCommitEdit}
          onCopyEdits={handleCopyEdits}
          onPasteEdits={handlePasteEdits}
          canPaste={copiedTone !== null}
          onOpenSettings={openSettings}
        />
      </div>

      <footer className="statusbar">
        <div className="status-left">
          <span className="status-item ok">
            <span className="status-dot" aria-hidden="true" />
            On-device editor
          </span>
          <span className="status-sep" aria-hidden="true" />
          <span className={`status-item ${aiFooterClass}`} title={aiStatus.detail}>
            <span className="status-dot" aria-hidden="true" />
            <span className="status-ai-text">{aiFooterText}</span>
          </span>
        </div>
        <div className="status-right">
          <span className="status-item">
            <Cpu size={12} aria-hidden="true" /> Hybrid workspace
          </span>
          <span className="status-sep" aria-hidden="true" />
          <span className="status-item">MIT licensed · v2.2</span>
        </div>
      </footer>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length > 0) void handleFiles(files);
        }}
      />

      {modal === 'phone' ? (
        <PhoneImportModal
          onClose={closeModal}
          onPickLocal={openImport}
          onPhotos={handlePhonePhotos}
        />
      ) : null}

      {modal === 'export' ? (
        <ExportModal photo={activePhoto} onClose={closeModal} onExported={handleExported} />
      ) : null}

      {modal === 'settings' ? (
        <SettingsModal onClose={closeModal} onChanged={handleAiSettingsChanged} />
      ) : null}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
