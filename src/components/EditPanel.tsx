import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  FlipHorizontal2,
  Info,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { CROP_PRESETS, LOOK_PRESETS } from '../data';
import { getCrop, hasCrop } from '../lib/image';
import type { AiEditResult, AiStatus } from '../lib/ai';
import type { Edits, HistogramData, Photo } from '../types';
import { Histogram, RangeControl, Section } from './ui';

interface EditPanelProps {
  photo: Photo;
  histogram: HistogramData | null;
  aiStatus: AiStatus;
  onAiEdit: (prompt: string) => Promise<AiEditResult>;
  onRefreshAi: () => void;
  onEdit: (patch: Partial<Edits>) => void;
  onEditBegin: () => void;
  onEditEnd: () => void;
  onCommitEdit: (patch: Partial<Edits>) => void;
  onReset: () => void;
  onAutoEnhance: () => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  canPaste: boolean;
  onOpenSettings: () => void;
}

const TONE_LIGHT = [
  { key: 'exposure', label: 'Exposure', min: -100, max: 100, signed: true },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100, signed: true },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100, signed: true },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100, signed: true },
  { key: 'warmth', label: 'Warmth', min: -100, max: 100, signed: true },
  { key: 'tint', label: 'Tint', min: -100, max: 100, signed: true },
] as const;

const TONE_COLOR = [
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100, signed: true },
  { key: 'fade', label: 'Fade', min: 0, max: 100, signed: false },
  { key: 'vignette', label: 'Vignette', min: 0, max: 100, signed: false },
  { key: 'sharpen', label: 'Sharpness', min: 0, max: 100, signed: false },
] as const;

const TONE_CONTROLS = [...TONE_LIGHT, ...TONE_COLOR];

const AI_SUGGESTIONS = [
  'Warm golden hour light',
  'Soften contrast for a portrait',
  'Moody, cool film look',
  'Clean black and white',
  'Crisp studio detail',
  'Lift the shadows and tone down highlights',
  'Add a soft faded film finish',
  'Cool the light and add a soft vignette',
];

function signedValue(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

export function EditPanel({
  photo,
  histogram,
  aiStatus,
  onAiEdit,
  onRefreshAi,
  onEdit,
  onEditBegin,
  onEditEnd,
  onCommitEdit,
  onReset,
  onAutoEnhance,
  onCopyEdits,
  onPasteEdits,
  canPaste,
  onOpenSettings,
}: EditPanelProps) {
  const [tab, setTab] = useState<'manual' | 'ai'>('manual');
  const [prompt, setPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AiEditResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const photoIdRef = useRef(photo.id);
  const mountedRef = useRef(true);

  useEffect(() => {
    photoIdRef.current = photo.id;
    setAiResult(null);
    setAiError(null);
  }, [photo.id]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Keep a fresh AI reply or error in view inside the scrolling inspector.
  useEffect(() => {
    if (tab === 'ai' && (aiResult || aiError)) {
      resultRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [aiResult, aiError, tab]);

  const edits = photo.edits;
  const activeTones = TONE_CONTROLS.filter((control) => edits[control.key] !== 0);
  const crop = getCrop(edits);
  const cropMax = Math.max(crop.w, crop.h);
  const cropZoom = Math.min(300, Math.max(100, Math.round(100 / cropMax)));
  const cropXValue = crop.w >= 0.999 ? 50 : Math.round((crop.x / (1 - crop.w)) * 100);
  const cropYValue = crop.h >= 0.999 ? 50 : Math.round((crop.y / (1 - crop.h)) * 100);
  const imageAspect = photo.width / Math.max(1, photo.height);
  const currentAspect = (photo.width * crop.w) / Math.max(1, photo.height * crop.h);
  const activeAspect = CROP_PRESETS.find((preset) => {
    const ratio = preset.ratio ?? imageAspect;
    return Math.abs(currentAspect - ratio) < 0.015;
  });
  const frameChanged = hasCrop(edits) || edits.flipH;
  const extraActive =
    (edits.restored ? 1 : 0) +
    (edits.upscaled ? 1 : 0) +
    (edits.faceSwapPreview ? 1 : 0) +
    (edits.bgPreset !== 'original' ? 1 : 0) +
    (edits.effect ? 1 : 0) +
    (frameChanged ? 1 : 0);
  const activeCount = activeTones.length + extraActive;
  const hasEdits = Boolean(
    TONE_CONTROLS.some((control) => edits[control.key] !== 0) ||
      edits.restored ||
      edits.enhanced ||
      edits.upscaled ||
      edits.faceSwapPreview ||
      edits.bgPreset !== 'original' ||
      edits.effect ||
      frameChanged,
  );
  const selectedLook = LOOK_PRESETS.find((look) =>
    TONE_CONTROLS.every((control) => look.edits[control.key] === edits[control.key]),
  );

  const aiState = aiStatus.state;
  const aiConnected = aiState === 'connected';
  const aiTitle =
    aiState === 'connected'
      ? 'AI assistant online'
      : aiState === 'checking'
        ? 'Checking AI service'
        : aiState === 'not-configured'
          ? 'AI is not set up'
          : aiState === 'unreachable'
            ? 'AI gateway offline'
            : 'AI needs attention';
  const applyDisabled = aiBusy || !aiConnected || prompt.trim().length < 2;

  function applyAspect(ratio: number | null) {
    const target = ratio ?? imageAspect;
    let w = 1;
    let h = 1;
    if (target > imageAspect) h = Math.max(0.05, imageAspect / target);
    else w = Math.max(0.05, target / imageAspect);
    onCommitEdit({ cropX: (1 - w) / 2, cropY: (1 - h) / 2, cropW: w, cropH: h });
  }

  function changeZoom(zoom: number) {
    const clamped = Math.max(100, Math.min(300, zoom));
    const targetMax = 100 / clamped;
    const scale = targetMax / cropMax;
    const w = Math.min(1, Math.max(0.05, crop.w * scale));
    const h = Math.min(1, Math.max(0.05, crop.h * scale));
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + crop.h / 2;
    onEdit({
      cropX: Math.min(1 - w, Math.max(0, cx - w / 2)),
      cropY: Math.min(1 - h, Math.max(0, cy - h / 2)),
      cropW: w,
      cropH: h,
    });
  }

  async function runAi() {
    const text = prompt.trim();
    if (!text || aiBusy || !aiConnected) return;
    const targetId = photo.id;
    setAiBusy(true);
    setAiError(null);
    setAiResult(null);
    const result = await onAiEdit(text);
    if (!mountedRef.current) return;
    setAiBusy(false);
    if (photoIdRef.current !== targetId) return;
    if (result.ok) {
      setAiResult(result);
      setPrompt('');
    } else {
      setAiError(result.error || 'The AI service could not apply that edit.');
    }
  }

  function useSuggestion(text: string) {
    setPrompt(text);
    setAiError(null);
    setTab('ai');
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  return (
    <div className="edit-panel">
      <div className="edit-tabs" role="tablist" aria-label="Edit modes">
        <button
          type="button"
          role="tab"
          id="edit-tab-manual"
          aria-selected={tab === 'manual'}
          aria-controls="edit-panel-manual"
          className={`edit-tab ${tab === 'manual' ? 'active' : ''}`}
          onClick={() => setTab('manual')}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          Manual
        </button>
        <button
          type="button"
          role="tab"
          id="edit-tab-ai"
          aria-selected={tab === 'ai'}
          aria-controls="edit-panel-ai"
          className={`edit-tab ${tab === 'ai' ? 'active' : ''}`}
          onClick={() => setTab('ai')}
        >
          <Sparkles size={13} aria-hidden="true" />
          AI assist
          <span className={`ai-tab-dot ${aiState}`} aria-hidden="true" />
        </button>
      </div>

      {tab === 'manual' ? (
        <div
          className="edit-manual"
          role="tabpanel"
          id="edit-panel-manual"
          aria-labelledby="edit-tab-manual"
        >
          <Histogram data={histogram} />

          <Section title="Looks" aside={selectedLook ? selectedLook.name : 'Custom'}>
            <div className="looks-grid" role="group" aria-label="Look presets">
              {LOOK_PRESETS.map((look) => {
                const selected = selectedLook?.id === look.id;
                return (
                  <button
                    key={look.id}
                    type="button"
                    className={`look-tile ${selected ? 'active' : ''}`}
                    aria-pressed={selected}
                    title={`${look.name} — ${look.note}`}
                    onClick={() =>
                      onCommitEdit({
                        ...look.edits,
                        enhanced: false,
                      })
                    }
                  >
                    <span
                      className="look-swatch"
                      style={{ background: look.swatch } as CSSProperties}
                      aria-hidden="true"
                    >
                      {selected ? (
                        <span className="look-check">
                          <Check size={11} strokeWidth={2.7} />
                        </span>
                      ) : null}
                    </span>
                    <span className="look-name">{look.name}</span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="Frame" aside={activeAspect ? activeAspect.label : 'Custom'}>
            <div className="crop-presets" role="group" aria-label="Crop aspect ratio">
              {CROP_PRESETS.map((preset) => {
                const active = activeAspect?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`crop-preset ${active ? 'active' : ''}`}
                    aria-pressed={active}
                    title={
                      preset.ratio === null
                        ? 'Original photo aspect ratio'
                        : `Crop to ${preset.label}`
                    }
                    onClick={() => applyAspect(preset.ratio)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="crop-actions">
              <button
                type="button"
                className={`btn btn-ghost btn-small ${edits.flipH ? 'is-active' : ''}`}
                aria-pressed={edits.flipH}
                title="Flip the frame left to right"
                onClick={() => onCommitEdit({ flipH: !edits.flipH })}
              >
                <FlipHorizontal2 size={12} aria-hidden="true" />
                Flip
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() =>
                  onCommitEdit({ cropX: 0, cropY: 0, cropW: 1, cropH: 1, flipH: false })
                }
                disabled={!frameChanged}
                title="Clear crop and flip"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Reset frame
              </button>
            </div>
            <RangeControl
              label="Crop zoom"
              value={cropZoom}
              min={100}
              max={300}
              unit="%"
              resetValue={100}
              onChange={changeZoom}
              onBegin={onEditBegin}
              onEnd={onEditEnd}
            />
            <RangeControl
              label="Crop horizontal"
              value={cropXValue}
              min={0}
              max={100}
              unit="%"
              disabled={crop.w >= 0.999}
              resetValue={50}
              onChange={(value) => onEdit({ cropX: (value / 100) * (1 - crop.w) })}
              onBegin={onEditBegin}
              onEnd={onEditEnd}
            />
            <RangeControl
              label="Crop vertical"
              value={cropYValue}
              min={0}
              max={100}
              unit="%"
              disabled={crop.h >= 0.999}
              resetValue={50}
              onChange={(value) => onEdit({ cropY: (value / 100) * (1 - crop.h) })}
              onBegin={onEditBegin}
              onEnd={onEditEnd}
            />
          </Section>

          <Section title="Light" aside="Live preview">
            {TONE_LIGHT.map((control) => (
              <RangeControl
                key={control.key}
                label={control.label}
                value={edits[control.key]}
                min={control.min}
                max={control.max}
                signed={control.signed}
                resetValue={0}
                onChange={(value) => onEdit({ [control.key]: value })}
                onBegin={onEditBegin}
                onEnd={onEditEnd}
              />
            ))}
          </Section>

          <Section title="Color and finish" aside="Live preview">
            {TONE_COLOR.map((control) => (
              <RangeControl
                key={control.key}
                label={control.label}
                value={edits[control.key]}
                min={control.min}
                max={control.max}
                signed={control.signed}
                resetValue={0}
                onChange={(value) => onEdit({ [control.key]: value })}
                onBegin={onEditBegin}
                onEnd={onEditEnd}
              />
            ))}
          </Section>

          <Section title="Edit stack" aside={activeCount === 0 ? 'Empty' : `${activeCount} active`}>
            {activeCount === 0 ? (
              <p className="edit-empty">
                No adjustments yet. Choose a look or move a slider to start shaping this frame.
              </p>
            ) : (
              <div className="edit-stack" aria-label="Active adjustments">
                {activeTones.map((control) => (
                  <button
                    key={control.key}
                    type="button"
                    className="edit-chip"
                    title={`Remove the ${control.label.toLowerCase()} adjustment`}
                    aria-label={`Remove ${control.label} adjustment`}
                    onClick={() => onCommitEdit({ [control.key]: 0 })}
                  >
                    <span>
                      {control.label} {signedValue(edits[control.key])}
                    </span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ))}
                {edits.restored ? (
                  <button
                    type="button"
                    className="edit-chip"
                    title="Hide the restored frame"
                    aria-label="Remove restore result"
                    onClick={() => onCommitEdit({ restored: false })}
                  >
                    <span>Restored</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : null}
                {edits.upscaled ? (
                  <button
                    type="button"
                    className="edit-chip"
                    title="Hide the upscaled result"
                    aria-label="Remove upscale result"
                    onClick={() => onCommitEdit({ upscaled: false })}
                  >
                    <span>Upscaled</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : null}
                {edits.faceSwapPreview ? (
                  <button
                    type="button"
                    className="edit-chip"
                    title="Hide the AI face swap result"
                    aria-label="Remove face swap result"
                    onClick={() => onCommitEdit({ faceSwapPreview: false })}
                  >
                    <span>Face result</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : null}
                {edits.bgPreset !== 'original' ? (
                  <button
                    type="button"
                    className="edit-chip"
                    title="Hide the new background"
                    aria-label="Remove background result"
                    onClick={() => onCommitEdit({ bgPreset: 'original' })}
                  >
                    <span>New background</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : null}
                {edits.effect ? (
                  <button
                    type="button"
                    className="edit-chip"
                    title={`Hide the ${edits.effect} result`}
                    aria-label={`Remove ${edits.effect} result`}
                    onClick={() => onCommitEdit({ effect: null })}
                  >
                    <span>{edits.effect}</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : null}
                {frameChanged ? (
                  <button
                    type="button"
                    className="edit-chip"
                    title="Clear crop and flip"
                    aria-label="Remove crop and flip"
                    onClick={() =>
                      onCommitEdit({ cropX: 0, cropY: 0, cropW: 1, cropH: 1, flipH: false })
                    }
                  >
                    <span>Frame</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            )}
            <div className="manage-row">
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={onCopyEdits}
                title="Copy the tone values from this photo"
              >
                <Copy size={12} aria-hidden="true" />
                Copy settings
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={onPasteEdits}
                disabled={!canPaste}
                title={
                  canPaste
                    ? 'Paste the copied tone values onto this photo'
                    : 'Copy settings from a photo first'
                }
              >
                <ClipboardPaste size={12} aria-hidden="true" />
                Paste settings
              </button>
            </div>
          </Section>

          <div className="action-row edit-actions">
            <button type="button" className="btn btn-ghost" onClick={onReset} disabled={!hasEdits}>
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
            <button type="button" className="btn btn-primary" onClick={onAutoEnhance}>
              <Sparkles size={14} aria-hidden="true" /> Auto enhance
            </button>
          </div>
          <p className="action-hint">
            <ShieldCheck size={12} aria-hidden="true" /> Manual edits run on this PC. Double-click a
            slider to reset it. AI requests send a resized JPEG preview and your settings to your
            provider only when AI is on.
          </p>
        </div>
      ) : (
        <div
          className="edit-ai"
          role="tabpanel"
          id="edit-panel-ai"
          aria-labelledby="edit-tab-ai"
        >
          <div className="ai-head">
            <span className="ai-icon" aria-hidden="true">
              <Sparkles size={17} />
            </span>
            <span className="ai-head-copy">
              <strong>Edit with words</strong>
              <span>
                Describe the mood or light. AI sees the photo and turns your words into tone settings
                you can refine.
              </span>
            </span>
          </div>

          <div
            className={`ai-status-card ${
              aiState === 'connected' ? 'connected' : aiState === 'checking' ? '' : 'offline'
            }`}
          >
            <div className="ai-status-copy">
              <span className="ai-status-row">
                <span className="ai-status-dot" aria-hidden="true" />
                {aiTitle}
              </span>
              <span className="ai-status-detail">{aiStatus.detail}</span>
              {aiConnected && aiStatus.model ? (
                <span className="ai-status-model">{aiStatus.model}</span>
              ) : null}
            </div>
            <div className="ai-status-actions">
              <button
                type="button"
                className="ai-refresh"
                onClick={onOpenSettings}
                aria-label="Open AI settings"
                title="AI settings"
              >
                <Settings size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ai-refresh"
                onClick={onRefreshAi}
                disabled={aiState === 'checking'}
                aria-label="Refresh AI status"
                title="Refresh AI status"
              >
                <RefreshCw
                  size={13}
                  className={aiState === 'checking' ? 'spinning' : ''}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <label className="ai-prompt-label" htmlFor="ai-edit-prompt">
            What should change?
            <span>{prompt.length}/500</span>
          </label>
          <textarea
            id="ai-edit-prompt"
            ref={textareaRef}
            className="ai-textarea"
            value={prompt}
            maxLength={500}
            rows={3}
            placeholder="Warm the light a little and soften the contrast, like late afternoon…"
            aria-describedby="ai-edit-hint"
            onChange={(event) => {
              setPrompt(event.target.value);
              setAiError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void runAi();
              }
            }}
          />

          <div className="ai-chips" role="group" aria-label="Example requests">
            {AI_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="ai-chip"
                onClick={() => useSuggestion(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-primary btn-wide ai-apply"
            onClick={() => void runAi()}
            disabled={applyDisabled}
            aria-busy={aiBusy}
            title={
              !aiConnected && !aiBusy
                ? 'AI is not available. Check the status above and refresh.'
                : 'Apply this request with AI (Ctrl+Enter)'
            }
          >
            {aiBusy ? (
              <>
                <span className="btn-spinner" aria-hidden="true" />
                Applying edit…
              </>
            ) : (
              <>
                <Sparkles size={15} aria-hidden="true" />
                Apply with AI
              </>
            )}
          </button>

          <p className="ai-disclaimer" id="ai-edit-hint">
            AI looks at a resized JPEG copy of the photo (768 px long edge for plans; up to 1400
            px for Restore and 1200 px for Background or Face swap image edits) and sets the
            controls in Manual. Your prompt and current settings are sent too. The original
            file, file name, and API key are not sent to the provider. AI runs only when a tool
            you start is connected. Other tools are in the left rail.
          </p>

          <div className="ai-results" ref={resultRef}>
            {aiError ? (
              <div className="ai-result error" role="alert">
                <div className="ai-result-head">
                  <Info size={14} aria-hidden="true" />
                  <span>Could not apply that edit</span>
                </div>
                <p>{aiError}</p>
              </div>
            ) : null}

            {aiResult && aiResult.ok ? (
              <div className="ai-result" role="status">
                <div className="ai-result-head">
                  <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                  <span>
                    {aiResult.applied === false ? 'No change needed' : aiResult.title || 'AI edit'}
                  </span>
                  {aiResult.model ? <span className="ai-result-meta">{aiResult.model}</span> : null}
                </div>
                <p>{aiResult.reply}</p>
                <button type="button" className="text-action" onClick={() => setTab('manual')}>
                  Fine-tune in Manual <ArrowRight size={12} aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
