import { memo } from 'react';
import { TOOLS } from '../data';
import type { ToolId } from '../types';

interface ToolRailProps {
  activeTool: ToolId;
  onSelect: (tool: ToolId) => void;
}

export const ToolRail = memo(function ToolRail({ activeTool, onSelect }: ToolRailProps) {
  return (
    <nav className="rail" aria-label="Editing tools">
      {TOOLS.map((tool) => {
        const Icon = tool.icon;
        const active = tool.id === activeTool;
        return (
          <button
            key={tool.id}
            type="button"
            className={`rail-item ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelect(tool.id)}
            title={tool.label}
          >
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            <span className="rail-label">{tool.label}</span>
          </button>
        );
      })}
      <div className="rail-spacer" />
      <span className="rail-version">v2.2</span>
    </nav>
  );
});
