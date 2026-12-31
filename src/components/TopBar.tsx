import { memo } from 'react';
import { Download, FolderOpen, Redo2, Settings, Smartphone, Undo2 } from 'lucide-react';
import { BrandMark } from './ui';

interface TopBarProps {
  projectName: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onImport: () => void;
  onOpenPhone: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
}

export const TopBar = memo(function TopBar({
  projectName,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onImport,
  onOpenPhone,
  onOpenExport,
  onOpenSettings,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand" aria-label="Facet Photo Studio">
        <BrandMark size={32} />
        <span className="brand-name">
          Facet<span>.</span>
        </span>
      </div>

      <div className="project-meta">
        <span className="project-name">{projectName}</span>
        <span className="project-sub">v2.2 workspace · on-device edits + full AI toolkit</span>
      </div>

      <div className="topbar-spacer" />

      <div className="history-group" role="group" aria-label="History">
        <button
          type="button"
          className="btn btn-icon"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 size={17} />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
        >
          <Redo2 size={17} />
        </button>
      </div>

      <div className="top-actions">
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onOpenSettings}
          aria-label="AI settings"
          title="AI settings"
        >
          <Settings size={16} />
        </button>
        <button type="button" className="btn btn-ghost import-btn" onClick={onImport}>
          <FolderOpen size={15} aria-hidden="true" />
          <span>Import</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onOpenPhone}
          aria-label="Import from phone"
          title="Import from phone"
        >
          <Smartphone size={16} />
        </button>
        <button type="button" className="btn btn-primary" onClick={onOpenExport}>
          <Download size={15} aria-hidden="true" />
          Export
        </button>
      </div>
    </header>
  );
});
