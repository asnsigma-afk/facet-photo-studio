import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Download, FolderOpen, X } from 'lucide-react';
import type { ExportFormat, ExportResolution, Photo } from '../types';
import {
  AI_SETTINGS_EMPTY,
  clearAiSettings,
  fetchAiSettings,
  saveAiSettings,
  type AiSettings,
} from '../lib/ai';
import {
  pollPhoneSession,
  startPhoneSession,
  stopPhoneSession,
  type PhonePhoto,
  type PhoneSession,
} from '../lib/phone';
import { formatBytes, photoDimensions, renderExport, resultSource } from '../lib/image';
import { RangeControl, Section, Toggle } from './ui';

/* ---------- Shared modal shell ---------- */

interface ModalProps {
  label: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

function Modal({ label, className = '', onClose, children }: ModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={label}>
        <button
          ref={closeRef}
          type="button"
          className="btn btn-icon modal-close"
          onClick={onClose}
          aria-label="Close dialog"
          title="Close (Esc)"
        >
          <X size={18} />
        </button>
        {children}
      </div>
    </div>
  );
}

/* ---------- AI settings modal ---------- */

interface SettingsModalProps {
  onClose: () => void;
  onChanged: (message: string) => void;
}

export function SettingsModal({ onClose, onChanged }: SettingsModalProps) {
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState<AiSettings>(AI_SETTINGS_EMPTY);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [imageModel, setImageModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    void (async () => {
      const settings = await fetchAiSettings();
      if (!mountedRef.current) return;
      setCurrent(settings);
      setBaseUrl(settings.baseUrl);
      setModel(settings.model);
      setImageModel(settings.imageModel || '');
      setLoading(false);
    })();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading) return;
    const url = baseUrl.trim();
    if (!/^https?:\/\/[^\s]+$/i.test(url)) {
      setError('Enter a valid http:// or https:// base URL, such as http://127.0.0.1:31415/v1.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await saveAiSettings({
      baseUrl: url,
      apiKey: apiKey.trim() || undefined,
      model: model.trim(),
      imageModel: imageModel.trim(),
    });
    if (!mountedRef.current) return;
    setBusy(false);
    if (!result.ok || !result.settings) {
      setError(result.error || 'AI settings could not be saved.');
      return;
    }
    onChanged('AI settings saved. Testing the connection.');
    onClose();
  }

  async function handleClear() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await clearAiSettings();
    if (!mountedRef.current) return;
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'Saved AI settings could not be cleared.');
      return;
    }
    onChanged('Saved AI settings cleared.');
    onClose();
  }

  return (
    <Modal label="AI settings" className="settings-modal" onClose={onClose}>
      <div className="modal-head">
        <span className="modal-kicker">Settings</span>
        <h2 className="modal-title">Connect AI.</h2>
        <p className="modal-blurb">
          Set the provider once. Every AI tool in Facet uses this connection: Edit AI, Enhance,
          Restore, Upscale, Background, and Face swap. Use any OpenAI-compatible API.
        </p>
      </div>

      <form className="settings-form" onSubmit={(event) => void handleSave(event)} noValidate>
        <label className="field">
          <span className="field-label">API base URL</span>
          <input
            className="field-input"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="http://127.0.0.1:31415/v1"
            value={baseUrl}
            disabled={loading || busy}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              setError(null);
            }}
          />
          <span className="field-hint">
            Full OpenAI-compatible address, including <code>/v1</code>. Chat, vision, and image
            models are found on this one API.
          </span>
        </label>

        <label className="field">
          <span className="field-label">API key</span>
          <input
            className="field-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={
              current.hasKey
                ? current.keySource === 'saved'
                  ? `Saved key ${current.keyHint ?? ''} — leave empty to keep`
                  : 'Using key from environment — enter a new key to override'
                : 'Paste your API key'
            }
            value={apiKey}
            disabled={loading || busy}
            onChange={(event) => {
              setApiKey(event.target.value);
              setError(null);
            }}
          />
          <span className="field-hint">
            Leave empty to keep the current key. The key is never shown again after saving.
          </span>
        </label>

        <label className="field">
          <span className="field-label">
            Chat model <span className="field-optional">optional</span>
          </span>
          <input
            className="field-input"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="Auto — first model the provider lists (use a vision model for best results)"
            value={model}
            disabled={loading || busy}
            onChange={(event) => {
              setModel(event.target.value);
              setError(null);
            }}
          />
          <span className="field-hint">
            Plans edits and tool settings from your photo and prompt.
          </span>
        </label>

        <label className="field">
          <span className="field-label">
            Image model <span className="field-optional">optional</span>
          </span>
          <input
            className="field-input"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="Auto — first image model the provider lists"
            value={imageModel}
            disabled={loading || busy}
            onChange={(event) => {
              setImageModel(event.target.value);
              setError(null);
            }}
          />
          <span className="field-hint">
            Used by Face swap, Background, and AI Restore when the provider has an image model.
          </span>
        </label>

        <div className="settings-source">
          {loading
            ? 'Reading the current settings…'
            : current.saved
              ? 'Status: saved values on this PC are in use.'
              : current.configured
                ? 'Status: using values from project secrets or facet.env.'
                : 'Status: no AI connection is set up yet.'}
        </div>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="settings-actions">
          {current.saved ? (
            <button
              type="button"
              className="btn btn-ghost settings-clear"
              onClick={() => void handleClear()}
              disabled={busy}
            >
              Clear saved
            </button>
          ) : null}
          <div className="settings-action-group">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || busy}
            >
              {busy ? <span className="btn-spinner" aria-hidden="true" /> : null}
              {busy ? 'Saving…' : 'Save and test'}
            </button>
          </div>
        </div>
      </form>

      <div className="settings-note">
        <p>
          Saved only on this PC: <code>%APPDATA%\Facet\facet-ai.json</code> in the desktop app,
          or <code>.facet-ai.json</code> on the local dev server. The key stays on the server
          side and is never sent to the renderer, exported, or committed. Environment values are
          the fallback when nothing is saved.
        </p>
        <p>
          What AI receives: only when a connected tool runs, Facet sends your prompt, current
          settings, and a resized JPEG preview copy to the provider you set above. Plans use a
          768 px long-edge preview. AI image edits use up to 1400 px for Prompt, Restore, and
          the Retouch, Style, Sky, Colorize, and Expand tools, up to 1200 px for Background, and
          two previews up to 1200 px each for Face swap. The original file, file name, and API
          key are not sent to the provider. Your provider's privacy policy applies to what it
          receives. With AI off, all edits and local tool fallbacks run on this PC.
        </p>
      </div>
    </Modal>
  );
}

/* ---------- Phone import modal ---------- */

interface PhoneModalProps {
  onClose: () => void;
  onPickLocal: () => void;
  onPhotos: (photos: PhonePhoto[]) => void | Promise<void>;
}

export function PhoneImportModal({ onClose, onPickLocal, onPhotos }: PhoneModalProps) {
  const [session, setSession] = useState<PhoneSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [received, setReceived] = useState(0);
  const onPhotosRef = useRef(onPhotos);
  onPhotosRef.current = onPhotos;

  useEffect(() => {
    let active = true;
    let code = '';
    let timer = 0;
    setSession(null);
    setError(null);
    setReceived(0);

    void (async () => {
      const started = await startPhoneSession();
      if (!active) {
        if (started.ok && started.code) void stopPhoneSession(started.code);
        return;
      }
      if (!started.ok || !started.code || !started.url) {
        setError(started.error || 'The phone link could not start.');
        return;
      }
      code = started.code;
      setSession(started);

      const tick = async () => {
        if (!active) return;
        const result = await pollPhoneSession(code);
        if (!active) return;
        if (result.ok && result.photos && result.photos.length > 0) {
          setReceived((count) => count + (result.photos?.length ?? 0));
          await onPhotosRef.current(result.photos);
        }
        if (active) timer = window.setTimeout(() => void tick(), 1500);
      };
      timer = window.setTimeout(() => void tick(), 1200);
    })();

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (code) void stopPhoneSession(code);
    };
  }, []);

  async function copyUrl() {
    if (!session?.url) return;
    try {
      await navigator.clipboard.writeText(session.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Select the link and copy it by hand.');
    }
  }

  return (
    <Modal label="Import from phone" className="phone-modal" onClose={onClose}>
      <div className="modal-head">
        <span className="modal-kicker">Phone import</span>
        <h2 className="modal-title">Bring in a phone photo.</h2>
        <p className="modal-blurb">
          Open the local address below on your phone, pick photos, and send them straight to this
          workspace. No cloud account and no upload to the internet.
        </p>
      </div>

      <div className="phone-live">
        {!session && !error ? (
          <p className="phone-wait">Starting the local phone link…</p>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {session ? (
          <>
            <label className="field-label" htmlFor="phone-url">
              Open this address on your phone
            </label>
            <div className="phone-url-row">
              <input
                id="phone-url"
                className="field-input phone-url-input"
                readOnly
                value={session.url || ''}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button type="button" className="btn btn-ghost" onClick={() => void copyUrl()}>
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <div className="phone-live-row">
              <div className="pair-info">
                <span className="pair-label">Link code</span>
                <span className="pair-code">{session.code}</span>
              </div>
              <span className="pair-status live">
                <span className="dot" aria-hidden="true" />
                Waiting for your phone{received > 0 ? ` · ${received} received` : ''}
              </span>
            </div>
            <ol className="phone-steps">
              <li>Connect your phone to the same Wi-Fi network as this computer.</li>
              <li>Open the link above in your phone browser.</li>
              <li>Pick photos on the phone page and tap Send to Facet.</li>
            </ol>
            <p className="pair-note">
              Keep this window open while you send. Photos arrive in the filmstrip automatically.
              If the link does not open, allow Facet through your firewall or use the file picker
              below.
            </p>
          </>
        ) : null}
      </div>

      <div className="or-line" aria-hidden="true">
        <span>or</span>
      </div>

      <button
        type="button"
        className="btn btn-primary btn-wide"
        onClick={() => {
          onPickLocal();
          onClose();
        }}
      >
        <FolderOpen size={16} aria-hidden="true" />
        Choose files from this PC
      </button>
      <p className="fineprint">
        JPG, PNG, or WebP. Local files stay on this device. Phone photos travel only over your
        local network.
      </p>
    </Modal>
  );
}

/* ---------- Export modal ---------- */

const FORMAT_OPTIONS: Array<{ id: ExportFormat; label: string; hint: string }> = [
  { id: 'jpeg', label: 'JPEG', hint: 'Small files, easy to share' },
  { id: 'png', label: 'PNG', hint: 'Lossless, largest files' },
  { id: 'webp', label: 'WebP', hint: 'Small files, high quality' },
];

const RESOLUTION_OPTIONS: Array<{ id: ExportResolution; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: '4k', label: '4K' },
  { id: '2x', label: '2×' },
];

interface ExportModalProps {
  photo: Photo;
  onClose: () => void;
  onExported: (message: string, tone?: 'ok' | 'info' | 'warn') => void;
}

export function ExportModal({ photo, onClose, onExported }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('jpeg');
  const [resolution, setResolution] = useState<ExportResolution>(
    photo.edits.upscaled ? '4k' : 'original',
  );
  const [quality, setQuality] = useState(92);
  const [includeEdits, setIncludeEdits] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dims = photoDimensions(photo, resolution);
  const formatMeta = FORMAT_OPTIONS.find((item) => item.id === format) ?? FORMAT_OPTIONS[0];
  const previewSrc = resultSource(photo, includeEdits);
  const saveVerb = window.facet ? 'Save' : 'Export';

  const handleExport = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Let the busy state paint before heavy sharpening work starts.
      await new Promise((resolve) => window.setTimeout(resolve, 40));
      const result = await renderExport(photo, {
        format,
        quality: quality / 100,
        resolution,
        includeEdits,
      });

      if (window.facet) {
        const buffer = await result.blob.arrayBuffer();
        const saved = await window.facet.saveImage(buffer, result.filename);
        if (saved.canceled) {
          setBusy(false);
          return;
        }
        onExported(
          `Saved ${result.width} × ${result.height} px as ${saved.filePath ?? result.filename}.`,
          'ok',
        );
        onClose();
        return;
      }

      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      onExported(
        `Exported ${result.filename} · ${formatBytes(result.blob.size)}.`,
        'ok',
      );
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The export could not be finished.');
      setBusy(false);
    }
  };

  return (
    <Modal label="Export photo" className="export-modal" onClose={onClose}>
      <div className="modal-head">
        <span className="modal-kicker">Export</span>
        <h2 className="modal-title">Save this frame.</h2>
        <p className="modal-blurb">
          Pick a format and size. Adjustments are baked into the exported file, and the original
          stays untouched.
        </p>
      </div>

      <div className="export-photo-row">
        <span className="export-thumb" style={{ backgroundImage: `url("${previewSrc}")` }} />
        <span className="export-photo-copy">
          <strong>{photo.name}</strong>
          <span>
            {includeEdits ? 'Edited frame' : 'Original frame'} · {photo.width} × {photo.height} px
            current
          </span>
        </span>
        <span className="export-ready">
          {dims.width} × {dims.height} px
        </span>
      </div>

      <Section title="Format">
        <div className="choice-grid" role="group" aria-label="Export format">
          {FORMAT_OPTIONS.map((option) => {
            const selected = format === option.id;
            return (
              <button
                key={option.id}
                type="button"
                className={`choice-card ${selected ? 'selected' : ''}`}
                aria-pressed={selected}
                onClick={() => setFormat(option.id)}
              >
                <span className="choice-label">{option.label}</span>
                <span className="choice-hint">{option.hint}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Resolution">
        <div className="choice-grid" role="group" aria-label="Export resolution">
          {RESOLUTION_OPTIONS.map((option) => {
            const selected = resolution === option.id;
            const optionDims = photoDimensions(photo, option.id);
            return (
              <button
                key={option.id}
                type="button"
                className={`choice-card ${selected ? 'selected' : ''}`}
                aria-pressed={selected}
                onClick={() => setResolution(option.id)}
              >
                <span className="choice-label">{option.label}</span>
                <span className="choice-dims">
                  {optionDims.width} × {optionDims.height}
                </span>
              </button>
            );
          })}
        </div>
        {resolution !== 'original' ? (
          <p className="choice-note">
            {resolution === '4k'
              ? 'Fits the long edge to 3840 px. The extra pixels use high-quality interpolation.'
              : 'Doubles both sides, up to a 6144 px long edge. The extra pixels use high-quality interpolation.'}
          </p>
        ) : null}
      </Section>

      {format !== 'png' ? (
        <Section title="Quality" aside={format === 'jpeg' ? 'JPEG · 50–100' : 'WebP · 50–100'}>
          <RangeControl
            label="Compression quality"
            value={quality}
            min={50}
            max={100}
            unit="%"
            onChange={setQuality}
          />
        </Section>
      ) : null}

      <div className="export-include">
        <Toggle
          label="Include my adjustments"
          description="Bake in tone edits, AI results, and tool renders."
          checked={includeEdits}
          onChange={setIncludeEdits}
        />
      </div>

      <div className="export-summary">
        <span>
          {formatMeta.label} · {dims.width} × {dims.height} px
        </span>
        <span>On-device render</span>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="export-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleExport} disabled={busy}>
          {busy ? (
            <span className="btn-spinner" aria-hidden="true" />
          ) : (
            <Download size={15} aria-hidden="true" />
          )}
          {busy ? `Rendering ${dims.width} × ${dims.height} px…` : `${saveVerb} ${formatMeta.label}`}
        </button>
      </div>
      <p className="fineprint export-fineprint">
        Rendering happens on this PC. Nothing is uploaded.
      </p>
    </Modal>
  );
}
