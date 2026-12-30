import { useRef, type CSSProperties } from 'react';
import {
  ArrowLeft,
  Check,
  History,
  Image as ImageIcon,
  Maximize2,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  FACE_SOURCES,
  TOOLS,
  type BackgroundPreset,
  type ToolSettings,
} from '../data';
import type { Edits, FaceSource, HistogramData, Photo, ToolId } from '../types';
import { resultSource, targetDimensions } from '../lib/image';
import {
  Callout,
  Histogram,
  RangeControl,
  Section,
  StatusPill,
  Toggle,
} from './ui';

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
  statusTone: 'local' | 'placeholder';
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
}: InspectorProps) {
  const definition = TOOLS.find((item) => item.id === tool) ?? TOOLS[0];
  const faceInputRef = useRef<HTMLInputElement>(null);
  const edits = photo.edits;
  const changed = Boolean(
    edits.exposure ||
      edits.contrast ||
      edits.warmth ||
      edits.vibrance ||
      edits.sharpen ||
      edits.restored ||
      edits.enhanced ||
      edits.upscaled,
  );
  const fourK = targetDimensions(photo.width, photo.height, '4k');
  const isArchiveDemo = Boolean(photo.restoredSrc);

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
            <InspectorHead tool="enhance" statusTone="local" statusLabel="Local preview" />
            <Callout tone="info">
              Light and color run on this PC. Cloud polish and the texture guard are placeholders.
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
              {slider('Color', edits.vibrance, (value) => onEdit({ vibrance: value }), {
                min: 0,
                max: 100,
              })}
            </Section>

            <Section title="Detail" aside="On-device">
              {slider('Crispness', edits.sharpen, (value) => onEdit({ sharpen: value }), {
                min: 0,
                max: 100,
              })}
              <Toggle
                label="Texture guard"
                description="Keeps pores and fine lines. Model parameter placeholder."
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
              Auto enhance balances brightness, depth, warmth, color, and crispness in one pass.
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

        {tool === 'face' ? (
          <>
            <InspectorHead tool="face" statusTone="placeholder" statusLabel="Model placeholder" />
            <Callout tone="warn">Model placeholder. No face pixels change yet.</Callout>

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
              The empty model slot expects identity embedding, tone matching, and texture-aware
              blending. It should keep pose, expression, hairline, and skin grain.
            </p>
          </>
        ) : null}

        {tool === 'restore' ? (
          <>
            <InspectorHead tool="restore" statusTone="local" statusLabel="Demo restore ready" />
            {isArchiveDemo ? (
              <Callout tone={edits.restored ? 'ok' : 'info'}>
                {edits.restored
                  ? 'The demo restored frame is live. Imported photos still need the restore model.'
                  : 'This archive sample has a bundled demo result. Run restore, then drag the Compare handle to inspect it.'}
              </Callout>
            ) : (
              <Callout tone="warn">
                Model placeholder. This photo has no restore result yet. Only the bundled archive
                sample has a demo frame.
              </Callout>
            )}

            <Section title="Repair" aside="Placeholder parameters">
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
                description="Add natural color to black-and-white prints. Not connected yet."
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
                Scratch repair, face recovery, deblur, and colorize are placeholder controls.
              </p>
            )}
          </>
        ) : null}

        {tool === 'upscale' ? (
          <>
            <InspectorHead tool="upscale" statusTone="placeholder" statusLabel="Preview resize" />
            <Callout tone="info">
              The 4K export resize is real and runs on this PC. AI detail reconstruction is a
              placeholder.
            </Callout>

            <div className="resolution-card">
              <div>
                <div className="res-label">Output size</div>
                <div className="res-value">
                  {fourK.width} × {fourK.height}
                </div>
                <div className="res-sub">
                  px · up from {photo.width} × {photo.height}
                </div>
              </div>
              <span className="res-badge">{edits.upscaled ? 'Ready' : '4K'}</span>
            </div>

            <Section title="Detail model" aside="Placeholder parameters">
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
                description="Add definition to eyes, hair, and skin. Model placeholder."
                checked={settings.upscale.faceEnhance}
                onChange={(checked) =>
                  onSettingsChange('upscale', { ...settings.upscale, faceEnhance: checked })
                }
              />
            </Section>

            <button type="button" className="btn btn-primary btn-wide" onClick={() => onRun('upscale')}>
              <Maximize2 size={16} aria-hidden="true" />
              {edits.upscaled ? 'Refresh 4K preview' : 'Upscale to 4K'}
            </button>
            {edits.upscaled ? (
              <Callout tone="ok">
                4K preview is ready. Export at 4K to save {fourK.width} × {fourK.height} px.
              </Callout>
            ) : (
              <p className="action-hint">
                Export uses high-quality interpolation now. The detail model slot stays empty until
                you connect one.
              </p>
            )}
          </>
        ) : null}

        {tool === 'background' ? (
          <>
            <InspectorHead tool="background" statusTone="placeholder" statusLabel="Model placeholder" />
            <Callout tone="warn">
              Background removal and edge refinement do not run yet. The scene stays unchanged
              until a model is connected.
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

            <Section title="Composite" aside="Placeholder parameters">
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
          </>
        ) : null}

        {tool === 'adjust' ? (
          <>
            <InspectorHead tool="adjust" statusTone="local" statusLabel="Works offline" />
            <Histogram data={histogram} />

            <Section title="Light" aside="Live preview">
              {slider('Exposure', edits.exposure, (value) => onEdit({ exposure: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Contrast', edits.contrast, (value) => onEdit({ contrast: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
            </Section>

            <Section title="Color" aside="Live preview">
              {slider('Warmth', edits.warmth, (value) => onEdit({ warmth: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
              {slider('Vibrance', edits.vibrance, (value) => onEdit({ vibrance: value }), {
                min: -100,
                max: 100,
                signed: true,
              })}
            </Section>

            <Section title="Detail" aside="Live preview">
              {slider('Sharpness', edits.sharpen, (value) => onEdit({ sharpen: value }), {
                min: 0,
                max: 100,
              })}
            </Section>

            <div className="action-row">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onReset}
                disabled={!changed}
              >
                <RotateCcw size={14} aria-hidden="true" /> Reset
              </button>
              <button type="button" className="btn btn-primary" onClick={() => onRun('enhance')}>
                <Sparkles size={14} aria-hidden="true" /> Auto enhance
              </button>
            </div>
            <p className="action-hint">
              <ShieldCheck size={12} aria-hidden="true" /> Your photo stays on this PC. Nothing is
              uploaded.
            </p>
          </>
        ) : null}
      </div>
    </aside>
  );
}
