import {
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Columns2,
  ImagePlus,
  Info,
  Maximize,
  Minus,
  Plus,
  Upload,
} from 'lucide-react';
import type { JobState, Photo } from '../types';
import { buildCssFilter, getCrop, overlaySettings, photoDimensions, resultSource } from '../lib/image';

const ZOOM_STEPS = [0.75, 0.85, 1, 1.15, 1.3, 1.5];
const MIN_SPLIT = 3;
const MAX_SPLIT = 97;

interface StageProps {
  photo: Photo;
  photos: Photo[];
  aiNote: string | null;
  job: JobState | null;
  onSelectPhoto: (id: string) => void;
  onImportClick: () => void;
  onDropFiles: (files: File[]) => void;
}

interface FilmItemProps {
  item: Photo;
  active: boolean;
  index: number;
  onSelect: (id: string) => void;
}

/** Only the filmstrip item whose photo changed re-renders during slider drags. */
const FilmItem = memo(function FilmItem({ item, active, index, onSelect }: FilmItemProps) {
  const thumb = resultSource(item, true);
  return (
    <button
      type="button"
      className={`film-item ${active ? 'active' : ''}`}
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(item.id)}
      title={`${item.name} — ${item.subtitle}`}
    >
      <span className="film-thumb-wrap">
        <img className="film-thumb" src={thumb} alt="" draggable={false} decoding="async" />
        <span className="film-index">{String(index + 1).padStart(2, '0')}</span>
      </span>
      <span className="film-name">{item.name}</span>
    </button>
  );
});

export function Stage({
  photo,
  photos,
  aiNote,
  job,
  onSelectPhoto,
  onImportClick,
  onDropFiles,
}: StageProps) {
  const [zoom, setZoom] = useState(1);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  const [handleDragging, setHandleDragging] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const draggingRef = useRef(false);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setZoom(1);
  }, [photo.id]);

  const zoomIndex = ZOOM_STEPS.reduce(
    (best, value, index) => (Math.abs(value - zoom) < Math.abs(ZOOM_STEPS[best] - zoom) ? index : best),
    0,
  );

  const after = resultSource(photo, true);
  const colorFilter = buildCssFilter(photo.edits);
  const overlay = overlaySettings(photo.edits);
  const sharpenWeight = (photo.edits.sharpen / 100) * 0.55;
  const sharpenUrl = sharpenWeight > 0.001 ? ' url(#facet-sharpen)' : '';
  const afterFilter = colorFilter === 'none' && !sharpenUrl ? 'none' : `${colorFilter}${sharpenUrl}`;
  const kernelCenter = 1 + 4 * sharpenWeight;
  const kernel = `0 ${(-sharpenWeight).toFixed(4)} 0 ${(-sharpenWeight).toFixed(4)} ${kernelCenter.toFixed(4)} ${(-sharpenWeight).toFixed(4)} 0 ${(-sharpenWeight).toFixed(4)} 0`;

  const crop = getCrop(photo.edits);
  const frameAspect = (photo.width * crop.w) / Math.max(1, photo.height * crop.h);
  const cropDims = photoDimensions(photo, 'original');
  const meta = photo.edits.upscaled
    ? `${cropDims.width} × ${cropDims.height} px · 4K ready`
    : `${cropDims.width} × ${cropDims.height} px · sRGB`;

  const clampSplit = (value: number) => Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, value));

  const updateSplit = (clientX: number) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    setSplit(clampSplit(((clientX - rect.left) / rect.width) * 100));
  };

  const onHandleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    setHandleDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSplit(event.clientX);
  };

  const onHandleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateSplit(event.clientX);
  };

  const onHandleUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    setHandleDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onHandleKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSplit((value) => clampSplit(value - 2));
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSplit((value) => clampSplit(value + 2));
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setSplit(MIN_SPLIT);
    }
    if (event.key === 'End') {
      event.preventDefault();
      setSplit(MAX_SPLIT);
    }
  };

  const hasFiles = (event: DragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer.types ?? []).includes('Files');

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDropActive(true);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDropActive(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    const files = Array.from(event.dataTransfer.files ?? []);
    if (!hasFiles(event) && files.length === 0) return;
    event.preventDefault();
    setDropActive(false);
    if (files.length > 0) onDropFiles(files);
  };

  const shellStyle = {
    '--ratio': (photo.width / photo.height).toFixed(4),
    transform: `scale(${zoom})`,
  } as CSSProperties;

  return (
    <main
      className="stage"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <svg className="svg-filters" aria-hidden="true" focusable="false">
        <defs>
          <filter id="facet-sharpen" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feConvolveMatrix order="3" kernelMatrix={kernel} preserveAlpha="true" edgeMode="duplicate" />
          </filter>
        </defs>
      </svg>

      <div className="stage-canvas">
        <div className="canvas-toolbar">
          <div className="tool-cluster" role="group" aria-label="Zoom">
            <button
              type="button"
              className="tool-btn"
              onClick={() => setZoom(ZOOM_STEPS[Math.max(0, zoomIndex - 1)])}
              disabled={zoomIndex === 0}
              aria-label="Zoom out"
            >
              <Minus size={15} />
            </button>
            <span className="zoom-readout" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="tool-btn"
              onClick={() => setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, zoomIndex + 1)])}
              disabled={zoomIndex === ZOOM_STEPS.length - 1}
              aria-label="Zoom in"
            >
              <Plus size={15} />
            </button>
            <span className="tool-divider" aria-hidden="true" />
            <button
              type="button"
              className="tool-btn"
              onClick={() => setZoom(1)}
              disabled={zoom === 1}
              aria-label="Fit to screen"
              title="Fit to screen"
            >
              <Maximize size={14} />
            </button>
          </div>

          <button
            type="button"
            className={`compare-toggle ${compare ? 'is-on' : ''}`}
            aria-pressed={compare}
            onClick={() => setCompare((value) => !value)}
            title="Show original and edited side by side"
          >
            <Columns2 size={15} aria-hidden="true" />
            Compare
          </button>
        </div>

        <div
          className={`photo-shell ${handleDragging ? 'is-dragging' : ''}`}
          style={shellStyle}
        >
          <div className="photo-frame" ref={frameRef} style={{ aspectRatio: `${frameAspect}` }}>
            <div className="photo-crop-window">
              <div
                className="photo-crop-transform"
                style={{
                  width: `${100 / crop.w}%`,
                  height: `${100 / crop.h}%`,
                  left: `${(-crop.x / crop.w) * 100}%`,
                  top: `${(-crop.y / crop.h) * 100}%`,
                }}
              >
                <img
                  key={`after-${photo.id}-${after}`}
                  className="photo-layer photo-after"
                  src={after}
                  alt={`${photo.name}, edited view`}
                  style={{
                    filter: afterFilter,
                    transform: photo.edits.flipH ? 'scaleX(-1)' : undefined,
                  }}
                  draggable={false}
                />
              </div>
            </div>

            {overlay.fadeAlpha > 0.001 ? (
              <div
                className="photo-overlay fade"
                aria-hidden="true"
                style={{ background: `rgba(255, 246, 232, ${overlay.fadeAlpha.toFixed(4)})` }}
              />
            ) : null}
            {overlay.tintAlpha > 0.001 ? (
              <div
                className="photo-overlay tint"
                aria-hidden="true"
                style={{
                  background: overlay.tintColor.replace('rgb', 'rgba').replace(
                    ')',
                    `, ${overlay.tintAlpha.toFixed(4)})`,
                  ),
                }}
              />
            ) : null}
            {overlay.vignetteAlpha > 0.001 ? (
              <div
                className="photo-overlay vignette"
                aria-hidden="true"
                style={{
                  background: `radial-gradient(circle at center, rgba(0,0,0,0) 38%, rgba(0,0,0,${(
                    overlay.vignetteAlpha * 0.35
                  ).toFixed(4)}) 68%, rgba(0,0,0,${overlay.vignetteAlpha.toFixed(4)}) 100%)`,
                }}
              />
            ) : null}

            {compare ? (
              <>
                <div
                  className="photo-before-wrap"
                  style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                  aria-hidden="true"
                >
                  <img
                    key={`before-${photo.id}`}
                    className="photo-layer photo-before"
                    src={photo.src}
                    alt=""
                    draggable={false}
                  />
                </div>
                <span className="compare-label before">Before</span>
                <span className="compare-label after">After</span>
                <div
                  className={`compare-handle ${handleDragging ? 'is-dragging' : ''}`}
                  style={{ left: `${split}%` }}
                  role="slider"
                  tabIndex={0}
                  aria-label="Before and after divider"
                  aria-valuemin={MIN_SPLIT}
                  aria-valuemax={MAX_SPLIT}
                  aria-valuenow={Math.round(split)}
                  onPointerDown={onHandleDown}
                  onPointerMove={onHandleMove}
                  onPointerUp={onHandleUp}
                  onPointerCancel={onHandleUp}
                  onKeyDown={onHandleKey}
                >
                  <span className="compare-line" aria-hidden="true" />
                  <span className="compare-knob" aria-hidden="true">
                    <span>‹</span>
                    <span>›</span>
                  </span>
                </div>
              </>
            ) : null}

            {aiNote ? (
              <div className="photo-note" role="note">
                <Info size={12} aria-hidden="true" />
                <span>{aiNote}</span>
              </div>
            ) : null}

            {job ? (
              <div className="job-overlay" role="status" aria-live="polite">
                <div className="job-card">
                  <div className="job-spinner" aria-hidden="true" />
                  <div className="job-kicker">{job.kicker}</div>
                  <div className="job-title">{job.title}</div>
                  <div className="job-step">{job.step}</div>
                  <div className="job-bar">
                    <span style={{ width: `${job.progress}%` }} />
                  </div>
                  <div className="job-progress-row">
                    <span>{Math.round(job.progress)}%</span>
                    <span>{job.hint}</span>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="photo-caption">
            <span className="caption-title">{photo.name}</span>
            <span className="caption-meta">{meta}</span>
          </div>
        </div>

        {dropActive ? (
          <div className="drop-overlay" aria-hidden="true">
            <Upload size={28} />
            <strong>Drop photos to add them to this shoot</strong>
            <span>JPG, PNG, or WebP. Files stay on this device.</span>
          </div>
        ) : null}
      </div>

      <div className="filmstrip" aria-label="Photos in this session">
        {photos.map((item, index) => (
          <FilmItem
            key={item.id}
            item={item}
            active={item.id === photo.id}
            index={index}
            onSelect={onSelectPhoto}
          />
        ))}

        <button type="button" className="film-item film-add" onClick={onImportClick} title="Import photos">
          <span className="film-thumb-wrap film-add-box">
            <ImagePlus size={18} aria-hidden="true" />
            <Plus size={11} className="film-add-plus" aria-hidden="true" />
          </span>
          <span className="film-name">Add photo</span>
        </button>

        <span className="film-count">
          {photos.length} {photos.length === 1 ? 'frame' : 'frames'}
        </span>
      </div>
    </main>
  );
}
