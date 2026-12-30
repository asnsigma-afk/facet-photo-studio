import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu } from 'lucide-react';
import { Inspector } from './components/Inspector';
import { ExportModal, PhoneImportModal, SettingsModal } from './components/Modals';
import { Stage } from './components/Stage';
import { ToastStack } from './components/ui';
import { ToolRail } from './components/ToolRail';
import { TopBar } from './components/TopBar';
import {
  DEFAULT_TOOL_SETTINGS,
  ENHANCE_PRESET,
  FACE_SOURCES,
  SAMPLE_PHOTOS,
  neutralEdits,
  type ToolSettings,
} from './data';
import {
  AI_CHECKING,
  fetchAiStatus,
  generateAiEdit,
  type AiEditResult,
  type AiStatus,
} from './lib/ai';
import { buildCssFilter, computeHistogram, loadImage, resultSource } from './lib/image';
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

type JobKind =
  | 'enhance'
  | 'face-placeholder'
  | 'restore-demo'
  | 'restore-placeholder'
  | 'upscale'
  | 'background-placeholder';

interface JobPlan {
  kind: JobKind;
  title: string;
  steps: string[];
  kicker: string;
  hint: string;
}

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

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
  };
}

function noteFor(tool: ToolId, photo: Photo): string | null {
  if (tool === 'face') return 'Face swap is a placeholder · no face is changed';
  if (tool === 'background') return 'Background removal is a placeholder · scene unchanged';
  if (tool === 'upscale') {
    return photo.edits.upscaled
      ? '4K export preview ready · AI detail model is a placeholder'
      : 'AI detail model is a placeholder · 4K resize works now';
  }
  if (tool === 'restore') {
    if (!photo.restoredSrc) return 'Restore model is a placeholder for this photo';
    if (photo.edits.restored) return 'Demo restored frame · model slot for imported photos';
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
    activePhoto.restoredSrc,
    activePhoto.edits.restored,
    activePhoto.edits.exposure,
    activePhoto.edits.contrast,
    activePhoto.edits.warmth,
    activePhoto.edits.vibrance,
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
    const current = activePhoto.edits;
    setCopiedTone({
      exposure: current.exposure,
      contrast: current.contrast,
      warmth: current.warmth,
      vibrance: current.vibrance,
      sharpen: current.sharpen,
    });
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
    const current: ToneSettings = {
      exposure: activePhoto.edits.exposure,
      contrast: activePhoto.edits.contrast,
      warmth: activePhoto.edits.warmth,
      vibrance: activePhoto.edits.vibrance,
      sharpen: activePhoto.edits.sharpen,
    };

    let result: AiEditResult;
    try {
      result = await generateAiEdit({ prompt, current });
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
          ['exposure', 'contrast', 'warmth', 'vibrance', 'sharpen'] as const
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
      pushToast('Source identity updated. The swap model is still a placeholder.', 'info');
    } catch {
      URL.revokeObjectURL(src);
      pushToast('That face photo could not be opened. Use a JPG, PNG, or WebP file.', 'warn');
    }
  };

  /* ---------- AI placeholder jobs and local preview jobs ---------- */

  const finishJob = (kind: JobKind, photoId: string) => {
    if (kind === 'enhance') {
      commitEdits(photoId, { ...ENHANCE_PRESET, enhanced: true });
      pushToast('Auto enhance applied on this PC.', 'ok');
      return;
    }
    if (kind === 'upscale') {
      commitEdits(photoId, { upscaled: true });
      pushToast(
        '4K preview ready. Export at 4K to resize this frame. AI detail reconstruction is a placeholder.',
        'ok',
      );
      return;
    }
    if (kind === 'restore-demo') {
      commitEdits(photoId, { restored: true });
      pushToast(
        'Demo restore applied. Drag the Compare handle to inspect it. Imported photos need the model.',
        'ok',
      );
      return;
    }
    if (kind === 'face-placeholder') {
      pushToast('Face swap is a placeholder. No face pixels were changed.', 'warn');
      return;
    }
    if (kind === 'background-placeholder') {
      pushToast('Background replacement is a placeholder. The scene is unchanged.', 'warn');
      return;
    }
    pushToast(
      'Restore is a placeholder for this photo. Only the bundled archive sample has a demo result.',
      'warn',
    );
  };

  const buildPlan = (tool: ToolId, photo: Photo): JobPlan => {
    if (tool === 'enhance') {
      return {
        kind: 'enhance',
        title: 'Enhancing photo',
        steps: ['Reading light and color', 'Protecting natural skin texture', 'Balancing tone and detail'],
        kicker: 'On-device preview',
        hint: 'Local processing',
      };
    }
    if (tool === 'face') {
      return {
        kind: 'face-placeholder',
        title: 'Face swap preview',
        steps: [
          'Detecting the target face',
          'Embedding the source identity',
          'Matching skin tone and light',
          'Blending texture',
        ],
        kicker: 'Placeholder run',
        hint: 'Model not connected',
      };
    }
    if (tool === 'restore') {
      if (photo.restoredSrc) {
        return {
          kind: 'restore-demo',
          title: 'Restoring archive print',
          steps: [
            'Mapping creases, dust, and scratches',
            'Rebuilding the print surface',
            'Recovering facial detail',
            'Balancing faded tones',
          ],
          kicker: 'Demo run',
          hint: 'Bundled result frame',
        };
      }
      return {
        kind: 'restore-placeholder',
        title: 'Restoring photo',
        steps: [
          'Scanning for damage',
          'Checking the restore model slot',
          'Preparing the result',
        ],
        kicker: 'Placeholder run',
        hint: 'Model not connected',
      };
    }
    if (tool === 'upscale') {
      return {
        kind: 'upscale',
        title: 'Preparing 4K preview',
        steps: ['Analyzing edges and texture', 'Estimating detail at 4K', 'Finishing the preview'],
        kicker: 'On-device preview',
        hint: 'Resize now · AI detail slot empty',
      };
    }
    return {
      kind: 'background-placeholder',
      title: 'Replacing background',
      steps: [
        'Separating subject from the scene',
        'Refining hair and edge detail',
        'Matching light and shadow',
      ],
      kicker: 'Placeholder run',
      hint: 'Model not connected',
    };
  };

  const runJob = async (tool: ToolId) => {
    if (job) return;
    const photo = photosRef.current.find((item) => item.id === activePhoto.id) ?? photosRef.current[0];
    const plan = buildPlan(tool, photo);
    const token = ++jobTokenRef.current;
    const total = plan.steps.length;

    setJob({
      title: plan.title,
      step: plan.steps[0],
      progress: 8,
      kicker: plan.kicker,
      hint: plan.hint,
    });

    for (let index = 0; index < total; index += 1) {
      setJob((current) =>
        current
          ? {
              ...current,
              step: plan.steps[index],
              progress: Math.round(8 + (index / total) * 84),
            }
          : current,
      );
      await wait(index === 0 ? 380 : 560);
      if (token !== jobTokenRef.current) return;
    }

    setJob((current) => (current ? { ...current, progress: 100, step: 'Finishing up' } : current));
    await wait(300);
    if (token !== jobTokenRef.current) return;
    setJob(null);
    finishJob(plan.kind, photo.id);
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
          <span className="status-item">MIT licensed · v2.1</span>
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
          photo={activePhoto}
          onClose={closeModal}
          onPickLocal={openImport}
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
