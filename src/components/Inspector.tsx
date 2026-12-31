import { useRef, type CSSProperties } from 'react';
import {
  ArrowLeft,
  Brush,
  Check,
  CloudSun,
  Expand,
  History,
  Image as ImageIcon,
  Maximize2,
  MessageSquareText,
  Palette,
  RotateCcw,
  ScanFace,
  Sparkles,
  Upload,
  WandSparkles,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  EXPAND_RATIOS,
  FACE_SOURCES,
  SKY_PRESETS,
  STYLE_PRESETS,
  TOOLS,
  type BackgroundPreset,
  type ToolSettings,
} from '../data';
import type { AiEditResult, AiStatus } from '../lib/ai';
import type { Edits, FaceSource, HistogramData, Photo, ToolId } from '../types';
import { hasCrop, photoDimensions, resultSource } from '../lib/image';
import { expandDimensions, toneOf } from '../lib/tools';
import { EditPanel } from './EditPanel';
import { Callout, RangeControl, Section, StatusPill, Toggle } from './ui';

interface InspectorProps {
  photo: Photo;
  tool: ToolId;
  photos: Photo[];
  faceSource: FaceSource;
  onFaceSourceChange: (source: FaceSource) => void;
  onFaceSourceUpload: (file: File) => void;
  settings: ToolSettings;
  onSettingsChange: <K extends keyof ToolSettings>(key: K, value: ToolSettings[K]) => void;
  histogram: HistogramData | null;
  onEdit: (patch: Partial<Edits>) => void;
  onEditBegin: () => void;
  onEditEnd: () => void;
  onReset: () => void;
  onHideRestore: () => void;
  onRun: (tool: ToolId) => void;
  aiStatus: AiStatus;
  onAiEdit: (prompt: string) => Promise<AiEditResult>;
  onRefreshAi: () => void;
  onCommitEdit: (patch: Partial<Edits>) => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  canPaste: boolean;
  onOpenSettings: () => void;
}

function firstName(name: string): string {
  return name.split(/[ ,]/)[0] || name;
}

function InspectorHead({
  tool,
  statusTone,
  statusLabel,
}: {
  tool: ToolId;
  statusTone: 'local' | 'ai' | 'hybrid';
  statusLabel: string;
}) {
  const index = TOOLS.findIndex((item) => item.id === tool);
  const definition = TOOLS[index];
  return (
    <>
      <div className="inspector-meta">
        <span className="tool-count">
          Tool {String(index + 1).padStart(2, '0')} / {String(TOOLS.length).padStart(2, '0')}
        </span>
        <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
      </div>
      <h2>{definition.title}</h2>
      <p className="inspector-blurb">{definition.blurb}</p>
    </>
  );
}

function bgTileStyle(preset: BackgroundPreset, photo: Photo): CSSProperties {
  if (preset.id === 'original') {
    return { backgroundImage: `url("${resultSource(photo, true)}")` };
  }
  if (preset.image) return { backgroundImage: `url("${preset.image}")` };
  return { background: preset.color };
}

export function Inspector({
  photo,
  tool,
  photos,
  faceSource,
  onFaceSourceChange,
  onFaceSourceUpload,
  settings,
  onSettingsChange,
  histogram,
  onEdit,
  onEditBegin,
  onEditEnd,
  onReset,
  onHideRestore,
  onRun,
  aiStatus,
  onAiEdit,
  onRefreshAi,
  onCommitEdit,
  onCopyEdits,
  onPasteEdits,
  canPaste,
  onOpenSettings,
}: InspectorProps) {
  const definition = TOOLS.find((item) => item.id === tool) ?? TOOLS[0];
  const editAiTone: 'local' | 'ai' | 'hybrid' =
    aiStatus.state === 'connected' ? 'ai' : 'local';
  const editAiLabel =
    aiStatus.state === 'connected'
      ? 'AI connected'
      : aiStatus.state === 'checking'
        ? 'Local + AI'
        : aiStatus.state === 'not-configured'
          ? 'Local only'
          : aiStatus.state === 'error'
            ? 'AI needs attention'
            : 'AI offline';
  const faceInputRef = useRef<HTMLInputElement>(null);
  const edits = photo.edits;
  const tones = toneOf(edits);
  const changed = Boolean(
    Object.values(tones).some((value) => value !== 0) ||
      edits.restored ||
      edits.enhanced ||
      edits.upscaled ||
      edits.faceSwapPreview ||
      edits.bgPreset !== 'original' ||
      edits.effect ||
      edits.flipH ||
      hasCrop(edits),
  );
  const aiConnected = aiStatus.state === 'connected';
  const aiChecking = aiStatus.state === 'checking';
  void aiChecking;
  const toolTone: 'local' | 'ai' | 'hybrid' = aiConnected ? 'ai' : 'local';
  const fourK = photoDimensions(photo, '4k');
  const baseDims = photoDimensions(photo, 'original');
  const canvasPrompt = settings.canvas.prompt;

  const sourceOptions = [
    ...FACE_SOURCES,
    ...photos
      .filter((item) => item.id !== photo.id)
      .map((item) => ({
        id: item.id,
        name: firstName(item.name),
        subtitle: item.subtitle,
        src: item.src,
      })),
  ].filter((option, index, list) => list.findIndex((entry) => entry.src === option.src) === index);

  const allSourceOptions = sourceOptions.some((option) => option.src === faceSource.src)
    ? sourceOptions
    : [faceSource, ...sourceOptions];

  const slider = (
    label: string,
    value: number,
    onChange: (value: number) => void,
    options: { min?: number; max?: number; signed?: boolean; unit?: string } = {},
  ) => (
    <RangeControl
      label={label}
      value={value}
      onChange={onChange}
      onBegin={onEditBegin}
      onEnd={onEditEnd}
      {...options}
    />
  );

  return (
    <aside className="inspector" aria-label={`${definition.label} controls`}>
      <div className="inspector-inner" key={tool}>
        {tool === 'enhance' ? (
          <>
            <InspectorHead tool="enhance" statusTone={aiConnected ? 'ai' : 'local'} statusLabel={aiConnected ? 'AI enhance' : 'Local preview'} />
            <Callout tone="info">
              {aiConnected
                ? 'AI looks at the photo and sets all ten tone controls. Tone edits run on this PC.'
                : 'Light and color run on this PC. Connect AI in settings for a photo-aware enhance.'}
            </Callout>

            <Section title="Finish" aside="Live preview">
              {slider('Brightness', edits.exposure, (value) => onEdit({ exposure: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Depth', edits.contrast, (value) => onEdit({ contrast: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Warmth', edits.warmth, (value) => onEdit({ warmth: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Highlights', edits.highlights, (value) => onEdit({ highlights: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Shadows', edits.shadows, (value) => onEdit({ shadows: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Color', edits.vibrance, (value) => onEdit({ vibrance: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
            </Section>

            <Section title="Detail" aside="On-device">
              {slider('Crispness', edits.sharpen, (value) => onEdit({ sharpen: value }), {
                min: 0,
                max: 100,
              })}
              <Toggle
                label="Texture guard"
                description="Keeps pores and fine lines. AI uses it as a guide."
                checked={settings.enhance.protectSkin}
                onChange={(checked) =>
                  onSettingsChange('enhance', { ...settings.enhance, protectSkin: checked })
                }
              />
            </Section>

            <button type="button" className="btn btn-primary btn-wide" onClick={() => onRun('enhance')}>
              <Sparkles size={16} aria-hidden="true" />
              {edits.enhanced ? 'Reapply auto enhance' : 'Enhance photo'}
            </button>
            <p className="action-hint">
              Auto enhance balances light, color, fade, vignette, and crispness in one pass
              {aiConnected ? ' with AI looking at the photo.' : ' on this PC.'}
            </p>
            {changed ? (
              <div className="action-foot">
                <button type="button" className="text-action" onClick={onReset}>
                  <RotateCcw size={12} aria-hidden="true" /> Reset adjustments
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {tool === 'retouch' ? (
          <>
            <InspectorHead
              tool="retouch"
              statusTone={toolTone}
              statusLabel={aiConnected ? 'AI retouch' : 'Local retouch'}
            />
            <Callout tone="info">
              {aiConnected
                ? 'AI plans a natural retouch. With an image model it retouches the pixels; without one a soft local retouch runs on this PC.'
                : 'AI is offline, so a gentle local retouch runs on this PC. Skin texture stays visible.'}
            </Callout>
            <Section title="Portrait" aside={aiConnected ? 'AI guided' : 'On-device'}>
              {slider('Skin smoothing', settings.retouch.skin, (value) =>
                onSettingsChange('retouch', { ...settings.retouch, skin: value }), { unit: '%' })}
              {slider('Blemish cleanup', settings.retouch.blemish, (value) =>
                onSettingsChange('retouch', { ...settings.retouch, blemish: value }), { unit: '%' })}
              {slider('Eye clarity', settings.retouch.eyes, (value) =>
                onSettingsChange('retouch', { ...settings.retouch, eyes: value }), { unit: '%' })}
              {slider('Tone evening', settings.retouch.tone, (value) =>
                onSettingsChange('retouch', { ...settings.retouch, tone: value }), { unit: '%' })}
            </Section>
            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('retouch')}
            >
              <WandSparkles size={16} aria-hidden="true" />
              {edits.effect?.startsWith('Retouch') ? 'Retouch again' : 'Retouch portrait'}
            </button>
            <p className="action-hint">
              Softens skin and temporary blemishes while keeping pores, face shape, and identity.
            </p>
          </>
        ) : null}

        {tool === 'canvas' ? (
          <>
            <InspectorHead
              tool="canvas"
              statusTone={aiConnected ? 'ai' : 'local'}
              statusLabel={aiConnected ? 'AI image model' : 'Needs AI provider'}
            />
            <Callout tone={aiConnected ? 'info' : 'warn'}>
              {aiConnected
                ? 'Describe any change in plain words. AI plans the edit and your provider image model changes the pixels.'
                : 'Connect your AI provider in settings to use the Prompt tool. It needs an image model on the same API.'}
            </Callout>
            <label className="ai-prompt-label" htmlFor="canvas-prompt">
              What should change?
              <span>{canvasPrompt.length}/500</span>
            </label>
            <textarea
              id="canvas-prompt"
              className="ai-textarea"
              rows={4}
              maxLength={500}
              value={canvasPrompt}
              placeholder="Remove the lamp on the left and add warm sunset light from the window…"
              onChange={(event) =>
                onSettingsChange('canvas', { ...settings.canvas, prompt: event.target.value })
              }
            />
            <div className="ai-chips" role="group" aria-label="Example prompts">
              {[
                'Remove the object in the background',
                'Make it look like a rainy night',
                'Add warm light from the window',
                'Change the jacket to red',
              ].map((example) => (
                <button
                  key={example}
                  type="button"
                  className="ai-chip"
                  onClick={() => onSettingsChange('canvas', { prompt: example })}
                >
                  {example}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('canvas')}
              disabled={!aiConnected || canvasPrompt.trim().length < 2}
            >
              <MessageSquareText size={16} aria-hidden="true" />
              Run AI prompt
            </button>
            <p className="action-hint">
              The image model receives a resized copy of the photo and your prompt. The original
              file and API key stay local.
            </p>
          </>
        ) : null}

        {tool === 'style' ? (
          <>
            <InspectorHead
              tool="style"
              statusTone={toolTone}
              statusLabel={aiConnected ? 'AI + local style' : 'Local style'}
            />
            <Callout tone="info">
              {aiConnected
                ? 'AI plans the style and your image model restyles the pixels. Without an image model a local style render runs on this PC.'
                : 'AI is offline, so a local style render runs on this PC.'}
            </Callout>
            <Section title="Style" aside={STYLE_PRESETS.find((item) => item.id === settings.style.preset)?.label ?? 'Custom'}>
              <div className="preset-grid" role="group" aria-label="Art styles">
                {STYLE_PRESETS.map((preset) => {
                  const selected = settings.style.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`preset-tile ${selected ? 'active' : ''}`}
                      aria-pressed={selected}
                      title={`${preset.label} — ${preset.note}`}
                      onClick={() =>
                        onSettingsChange('style', { ...settings.style, preset: preset.id })
                      }
                    >
                      <span className="preset-name">{preset.label}</span>
                      <span className="preset-note">{preset.note}</span>
                    </button>
                  );
                })}
              </div>
            </Section>
            <Section title="Intensity" aside="On-device">
              {slider('Style strength', settings.style.strength, (value) =>
                onSettingsChange('style', { ...settings.style, strength: value }), { unit: '%' })}
            </Section>
            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('style')}
            >
              <Brush size={16} aria-hidden="true" />
              {edits.effect?.startsWith('Style') ? 'Apply style again' : 'Apply art style'}
            </button>
            <p className="action-hint">
              Restyles the whole frame. The result becomes the working image and is undoable.
            </p>
          </>
        ) : null}

        {tool === 'sky' ? (
          <>
            <InspectorHead
              tool="sky"
              statusTone={toolTone}
              statusLabel={aiConnected ? 'AI + local sky' : 'Local sky'}
            />
            <Callout tone="info">
              {aiConnected
                ? 'AI picks the sky and your image model blends it with the horizon. Without an image model a local sky blend runs on this PC.'
                : 'AI is offline, so a local sky blend runs on this PC.'}
            </Callout>
            <Section title="Sky" aside={SKY_PRESETS.find((item) => item.id === settings.sky.preset)?.label ?? 'Custom'}>
              <div className="preset-grid two" role="group" aria-label="Sky presets">
                {SKY_PRESETS.map((preset) => {
                  const selected = settings.sky.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`preset-tile sky ${selected ? 'active' : ''}`}
                      aria-pressed={selected}
                      title={`${preset.label} — ${preset.note}`}
                      onClick={() => onSettingsChange('sky', { ...settings.sky, preset: preset.id })}
                    >
                      <span
                        className="preset-swatch"
                        style={{
                          background: `linear-gradient(180deg, ${preset.stops[0]}, ${preset.stops[1]} 58%, ${preset.stops[2]})`,
                        }}
                        aria-hidden="true"
                      />
                      <span className="preset-name">{preset.label}</span>
                      <span className="preset-note">{preset.note}</span>
                    </button>
                  );
                })}
              </div>
            </Section>
            <Section title="Blend" aside="On-device">
              {slider('Sky opacity', settings.sky.opacity, (value) =>
                onSettingsChange('sky', { ...settings.sky, opacity: value }), { unit: '%' })}
            </Section>
            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('sky')}
            >
              <CloudSun size={16} aria-hidden="true" />
              {edits.effect?.startsWith('Sky') ? 'Replace sky again' : 'Replace sky'}
            </button>
            <p className="action-hint">
              Replaces only the sky. The subject, horizon, and foreground stay in place.
            </p>
          </>
        ) : null}

        {tool === 'colorize' ? (
          <>
            <InspectorHead
              tool="colorize"
              statusTone={toolTone}
              statusLabel={aiConnected ? 'AI + local colorize' : 'Local colorize'}
            />
            <Callout tone="info">
              {aiConnected
                ? 'AI plans natural color. Your image model colorizes the pixels; without one a local tone colorize runs on this PC.'
                : 'AI is offline, so a local colorize runs on this PC with the settings below.'}
            </Callout>
            <Section title="Mood" aside={settings.colorize.mood}>
              <div className="crop-presets" role="group" aria-label="Color mood">
                {(['natural', 'warm', 'cool'] as const).map((mood) => {
                  const selected = settings.colorize.mood === mood;
                  return (
                    <button
                      key={mood}
                      type="button"
                      className={`crop-preset ${selected ? 'active' : ''}`}
                      aria-pressed={selected}
                      onClick={() =>
                        onSettingsChange('colorize', { ...settings.colorize, mood })
                      }
                    >
                      {mood === 'natural' ? 'Natural' : mood === 'warm' ? 'Warm' : 'Cool'}
                    </button>
                  );
                })}
              </div>
            </Section>
            <Section title="Color" aside="On-device">
              {slider('Color strength', settings.colorize.strength, (value) =>
                onSettingsChange('colorize', { ...settings.colorize, strength: value }), { unit: '%' })}
              {slider('Warmth', settings.colorize.warmth, (value) =>
                onSettingsChange('colorize', { ...settings.colorize, warmth: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
            </Section>
            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('colorize')}
            >
              <Palette size={16} aria-hidden="true" />
              {edits.effect?.startsWith('Colorize') ? 'Colorize again' : 'Colorize photo'}
            </button>
            <p className="action-hint">
              Best for black-and-white and faded prints. Faces, detail, and grain stay intact.
            </p>
          </>
        ) : null}

        {tool === 'expand' ? (
          <>
            <InspectorHead
              tool="expand"
              statusTone={toolTone}
              statusLabel={aiConnected ? 'AI + local expand' : 'Local expand'}
            />
            <Callout tone="info">
              {aiConnected
                ? 'AI plans the outpainting and your image model extends the scene. Without an image model a local blurred-edge extend runs on this PC.'
                : 'AI is offline, so a local blurred-edge extend runs on this PC.'}
            </Callout>
            <Section title="Output" aside="New frame">
              <div className="crop-presets" role="group" aria-label="Expanded aspect ratio">
                {EXPAND_RATIOS.map((ratio) => {
                  const selected = settings.expand.ratio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      className={`crop-preset ${selected ? 'active' : ''}`}
                      aria-pressed={selected}
                      onClick={() => onSettingsChange('expand', { ...settings.expand, ratio })}
                    >
                      {ratio}
                    </button>
                  );
                })}
              </div>
              <div className="resolution-card">
                <div>
                  <div className="res-label">Expanded size</div>
                  <div className="res-value">
                    {expandDimensions(photo.width, photo.height, settings.expand.ratio).width} ×{' '}
                    {expandDimensions(photo.width, photo.height, settings.expand.ratio).height}
                  </div>
                  <div className="res-sub">
                    px · from {photo.width} × {photo.height}
                  </div>
                </div>
                <span className="res-badge">{settings.expand.ratio}</span>
              </div>
            </Section>
            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('expand')}
            >
              <Expand size={16} aria-hidden="true" />
              {edits.effect?.startsWith('Expanded') ? 'Expand again' : 'Expand frame'}
            </button>
            <p className="action-hint">
              Adds new pixels outside the original frame. The full original photo stays centered.
            </p>
          </>
        ) : null}

        {tool === 'face' ? (
          <>
            <InspectorHead tool="face" statusTone={toolTone} statusLabel={aiConnected ? 'AI face swap' : 'Needs AI provider'} />
            <Callout tone={aiConnected ? 'info' : 'warn'}>
              {aiConnected
                ? 'AI plans the blend and sends both photos to your provider image model for the swap.'
                : 'Connect your AI provider in settings to run face swap. It needs an image model on the same API.'}
            </Callout>

            <div className="pair-grid">
              <div className="face-card">
                <div className="face-portrait">
                  <img src={photo.src} alt={`Target photo: ${photo.name}`} draggable={false} />
                  <span className="face-box" aria-hidden="true" />
                  <span className="face-overlay-label">
                    <span className="face-card-kicker">Target</span>
                    <span className="face-card-name">{firstName(photo.name)}</span>
                  </span>
                </div>
              </div>

              <div className="pair-link" aria-hidden="true">
                <ArrowLeft size={16} />
              </div>

              <div className="face-card source">
                <div className="face-portrait">
                  <img src={faceSource.src} alt={`Source identity: ${faceSource.name}`} draggable={false} />
                  <span className="face-overlay-label">
                    <span className="face-card-kicker">Identity</span>
                    <span className="face-card-name">{faceSource.name}</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="source-row">
              <span className="source-row-label">Use face from</span>
              {allSourceOptions.map((option) => {
                const selected = option.src === faceSource.src;
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`source-option ${selected ? 'selected' : ''}`}
                    onClick={() => onFaceSourceChange(option)}
                    aria-label={`Use ${option.name} as source identity`}
                    aria-pressed={selected}
                    title={`${option.name} — ${option.subtitle}`}
                  >
                    <img src={option.src} alt="" draggable={false} />
                  </button>
                );
              })}
              <button
                type="button"
                className="source-upload"
                onClick={() => faceInputRef.current?.click()}
              >
                <Upload size={12} aria-hidden="true" /> Upload
              </button>
              <input
                ref={faceInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onFaceSourceUpload(file);
                  event.target.value = '';
                }}
              />
            </div>

            <Section title="Blend control" aside="Model parameters">
              <RangeControl
                label="Identity strength"
                value={settings.face.identity}
                min={40}
                max={100}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('face', { ...settings.face, identity: value })
                }
              />
              <RangeControl
                label="Face blend"
                value={settings.face.blend}
                unit="%"
                onChange={(value) => onSettingsChange('face', { ...settings.face, blend: value })}
              />
              <RangeControl
                label="Skin-tone match"
                value={settings.face.skinTone}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('face', { ...settings.face, skinTone: value })
                }
              />
              <RangeControl
                label="Texture keep"
                value={settings.face.texture}
                min={30}
                max={100}
                unit="%"
                onChange={(value) => onSettingsChange('face', { ...settings.face, texture: value })}
              />
              <Toggle
                label="Match light to target"
                description="Relight the source face to fit the scene."
                checked={settings.face.matchLight}
                onChange={(checked) =>
                  onSettingsChange('face', { ...settings.face, matchLight: checked })
                }
              />
            </Section>

            <button type="button" className="btn btn-primary btn-wide" onClick={() => onRun('face')}>
              <ScanFace size={16} aria-hidden="true" />
              Run face swap
            </button>
            <p className="action-hint">
              The swap keeps pose, expression, hairline, hair, clothing, and background. Blending
              settings guide the AI plan.
            </p>
          </>
        ) : null}

        {tool === 'restore' ? (
          <>
            <InspectorHead tool="restore" statusTone={toolTone} statusLabel={aiConnected ? 'AI + local restore' : 'Local restore'} />
            <Callout tone="info">
              {aiConnected
                ? 'AI plans the repair from your photo. If your provider has an image model, AI restores it; otherwise the same settings run on this PC.'
                : 'AI is offline, so restore runs on this PC with the settings below: levels, dust cleanup, denoise, and sharpening.'}
            </Callout>

            <Section title="Repair" aside={aiConnected ? 'AI guided' : 'On-device'}>
              <RangeControl
                label="Scratch and crease repair"
                value={settings.restore.scratches}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('restore', { ...settings.restore, scratches: value })
                }
              />
              <RangeControl
                label="Face recovery"
                value={settings.restore.faceRecovery}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('restore', { ...settings.restore, faceRecovery: value })
                }
              />
              <RangeControl
                label="Deblur and sharpen"
                value={settings.restore.sharpening}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('restore', { ...settings.restore, sharpening: value })
                }
              />
              <RangeControl
                label="Fade correction"
                value={settings.restore.fade}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('restore', { ...settings.restore, fade: value })
                }
              />
            </Section>

            <Section title="Texture" aside="Model parameters">
              <RangeControl
                label="Skin and fabric grain"
                value={settings.restore.texture}
                min={30}
                max={100}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('restore', { ...settings.restore, texture: value })
                }
              />
              <Toggle
                label="Colorize"
                description="Warm faded black-and-white prints toward natural tones."
                checked={settings.restore.colorize}
                onChange={(checked) =>
                  onSettingsChange('restore', { ...settings.restore, colorize: checked })
                }
              />
            </Section>

            <button type="button" className="btn btn-primary btn-wide" onClick={() => onRun('restore')}>
              <History size={16} aria-hidden="true" />
              {edits.restored ? 'Run restore again' : 'Restore photo'}
            </button>
            {edits.restored ? (
              <div className="action-foot">
                <button type="button" className="text-action" onClick={onHideRestore}>
                  <RotateCcw size={12} aria-hidden="true" /> Show damaged print again
                </button>
              </div>
            ) : (
              <p className="action-hint">
                Scratch cleanup, fade correction, denoise, face recovery, deblur, and colorize all
                change the result. Use Compare to inspect before and after.
              </p>
            )}
          </>
        ) : null}

        {tool === 'upscale' ? (
          <>
            <InspectorHead tool="upscale" statusTone={aiConnected ? 'ai' : 'local'} statusLabel={aiConnected ? 'AI guided upscale' : 'Local upscale'} />
            <Callout tone="info">
              {aiConnected
                ? 'AI picks detail and noise settings from your photo. The 4K render runs on this PC.'
                : 'AI is offline, so upscale runs on this PC with the settings below.'}
            </Callout>

            <div className="resolution-card">
              <div>
                <div className="res-label">Output size</div>
                <div className="res-value">
                  {fourK.width} × {fourK.height}
                </div>
                <div className="res-sub">
                  px · up from {baseDims.width} × {baseDims.height}
                </div>
              </div>
              <span className="res-badge">{edits.upscaled ? 'Ready' : '4K'}</span>
            </div>

            <Section title="Detail settings" aside={aiConnected ? 'AI guided' : 'On-device'}>
              <RangeControl
                label="Detail recovery"
                value={settings.upscale.detail}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('upscale', { ...settings.upscale, detail: value })
                }
              />
              <RangeControl
                label="Noise reduction"
                value={settings.upscale.denoise}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('upscale', { ...settings.upscale, denoise: value })
                }
              />
              <Toggle
                label="Recover faces"
                description="Add definition to eyes, hair, and skin."
                checked={settings.upscale.faceEnhance}
                onChange={(checked) =>
                  onSettingsChange('upscale', { ...settings.upscale, faceEnhance: checked })
                }
              />
            </Section>

            <button type="button" className="btn btn-primary btn-wide" onClick={() => onRun('upscale')}>
              <Maximize2 size={16} aria-hidden="true" />
              {edits.upscaled ? 'Upscale again' : 'Upscale to 4K'}
            </button>
            {edits.upscaled ? (
              <Callout tone="ok">
                Upscaled result is ready at {photo.width} × {photo.height} px. Export to save it.
              </Callout>
            ) : (
              <p className="action-hint">
                The 4K render uses high-quality interpolation, noise control, and detail sharpening.
                The result becomes the new working frame.
              </p>
            )}
          </>
        ) : null}

        {tool === 'background' ? (
          <>
            <InspectorHead tool="background" statusTone={aiConnected ? 'ai' : 'local'} statusLabel={aiConnected ? 'AI background' : 'Local background'} />
            <Callout tone="info">
              {aiConnected
                ? 'AI picks the backdrop and prompts your provider image model. Without an image model, the same backdrop runs on this PC.'
                : 'AI is offline, so the subject cutout and backdrop composite run on this PC.'}
            </Callout>

            <Section title="Scene" aside={`${BACKGROUND_PRESETS.length} presets`}>
              <div className="bg-grid" role="group" aria-label="Background presets">
                {BACKGROUND_PRESETS.map((preset) => {
                  const selected = settings.background.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`bg-tile ${selected ? 'selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() =>
                        onSettingsChange('background', { ...settings.background, preset: preset.id })
                      }
                      title={preset.note}
                    >
                      <span className="bg-swatch" style={bgTileStyle(preset, photo)}>
                        {selected ? (
                          <span className="bg-check" aria-hidden="true">
                            <Check size={12} strokeWidth={2.6} />
                          </span>
                        ) : null}
                      </span>
                      <span className="bg-tile-copy">
                        <span className="bg-tile-label">{preset.label}</span>
                        <span className="bg-tile-note">{preset.note}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </Section>

            <Section title="Composite" aside={aiConnected ? 'AI guided' : 'On-device'}>
              <RangeControl
                label="Edge feather"
                value={settings.background.feather}
                unit="%"
                onChange={(value) =>
                  onSettingsChange('background', { ...settings.background, feather: value })
                }
              />
              <Toggle
                label="Contact shadow"
                description="Ground the subject in the new scene."
                checked={settings.background.shadow}
                onChange={(checked) =>
                  onSettingsChange('background', { ...settings.background, shadow: checked })
                }
              />
            </Section>

            <button
              type="button"
              className="btn btn-primary btn-wide"
              onClick={() => onRun('background')}
            >
              <ImageIcon size={16} aria-hidden="true" />
              Replace background
            </button>
            <p className="action-hint">
              Pick a scene above, then run. Use Compare to inspect the subject and edges.
            </p>
          </>
        ) : null}

        {tool === 'edit' ? (
          <>
            <InspectorHead tool="edit" statusTone={editAiTone} statusLabel={editAiLabel} />
            <EditPanel
              photo={photo}
              histogram={histogram}
              aiStatus={aiStatus}
              onAiEdit={onAiEdit}
              onRefreshAi={onRefreshAi}
              onEdit={onEdit}
              onEditBegin={onEditBegin}
              onEditEnd={onEditEnd}
              onCommitEdit={onCommitEdit}
              onReset={onReset}
              onAutoEnhance={() => onRun('enhance')}
              onCopyEdits={onCopyEdits}
              onPasteEdits={onPasteEdits}
              canPaste={canPaste}
              onOpenSettings={onOpenSettings}
            />
          </>
        ) : null}
      </div>
    </aside>
  );
}
