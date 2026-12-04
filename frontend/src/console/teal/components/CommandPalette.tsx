import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Command,
  LayoutDashboard,
  FolderGit2,
  GitFork,
  TerminalSquare,
  FileDiff,
  Bug,
  Code2,
  FlaskConical,
  Shield,
  BarChart3,
  Settings,
  Play,
  Plus,
  ArrowRight
} from 'lucide-react';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onTriggerScan?: () => void;
  onAddRepo?: () => void;
}

interface CommandAction {
  id: string;
  category: 'Navigation' | 'Actions';
  label: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  handler: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onTriggerScan,
  onAddRepo,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const actions: CommandAction[] = [
    {
      id: 'scan-repo',
      category: 'Actions',
      label: 'Scan Active Repository in Sandbox',
      shortcut: 'S',
      icon: Play,
      handler: () => {
        if (onTriggerScan) onTriggerScan();
        onClose();
      },
    },
    {
      id: 'add-repo',
      category: 'Actions',
      label: 'Add & Register New Repository',
      shortcut: 'A',
      icon: Plus,
      handler: () => {
        if (onAddRepo) onAddRepo();
        onClose();
      },
    },
    {
      id: 'nav-overview',
      category: 'Navigation',
      label: 'Go to Overview Dashboard',
      icon: LayoutDashboard,
      handler: () => {
        navigate('/');
        onClose();
      },
    },
    {
      id: 'nav-repos',
      category: 'Navigation',
      label: 'Explore Quarantined Repositories',
      icon: FolderGit2,
      handler: () => {
        navigate('/repositories');
        onClose();
      },
    },
    {
      id: 'nav-arch',
      category: 'Navigation',
      label: 'Open Architecture & Subsystem Explorer',
      icon: GitFork,
      handler: () => {
        navigate('/architecture');
        onClose();
      },
    },
    {
      id: 'nav-workspace',
      category: 'Navigation',
      label: 'Launch Workspace Studio (Multi-Agent)',
      icon: TerminalSquare,
      handler: () => {
        navigate('/workspace');
        onClose();
      },
    },
    {
      id: 'nav-patch',
      category: 'Navigation',
      label: 'Open Patch Intelligence & Classifier',
      icon: FileDiff,
      handler: () => {
        navigate('/patch-intelligence');
        onClose();
      },
    },
    {
      id: 'nav-bug',
      category: 'Navigation',
      label: 'Investigate Bug & Root Cause Trace',
      icon: Bug,
      handler: () => {
        navigate('/bug-investigation');
        onClose();
      },
    },
    {
      id: 'nav-review',
      category: 'Navigation',
      label: 'Review Pull Request & Static Rules',
      icon: Code2,
      handler: () => {
        navigate('/code-review');
        onClose();
      },
    },
    {
      id: 'nav-verify',
      category: 'Navigation',
      label: 'Run Docker Sandbox Verification',
      icon: FlaskConical,
      handler: () => {
        navigate('/verification');
        onClose();
      },
    },
    {
      id: 'nav-risk',
      category: 'Navigation',
      label: 'Compute Change Impact & Blast Radius',
      icon: Shield,
      handler: () => {
        navigate('/impact-risk');
        onClose();
      },
    },
    {
      id: 'nav-reports',
      category: 'Navigation',
      label: 'View Telemetry & Comprehensive Report',
      icon: BarChart3,
      handler: () => {
        navigate('/reports');
        onClose();
      },
    },
    {
      id: 'nav-settings',
      category: 'Navigation',
      label: 'Configure Engine & Health Settings',
      icon: Settings,
      handler: () => {
        navigate('/settings');
        onClose();
      },
    },
  ];

  const filtered = actions.filter((a) =>
    a.label.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % (filtered.length || 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % (filtered.length || 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[selectedIndex]) {
          filtered[selectedIndex].handler();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filtered, selectedIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-[#0C2233]/45 backdrop-blur-xs animate-in fade-in-50 duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-[#D1DAE3] rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-[#E0E6ED] bg-white">
          <Search className="w-5 h-5 text-[#008C87] shrink-0 mr-3" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command or search workspace... (e.g. Scan, Architecture, Settings)"
            className="w-full bg-transparent text-sm text-[#102033] placeholder-[#8491A3] focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[#F5F7FA] border border-[#E0E6ED] text-[10px] font-mono text-[#526477]">
            <span>ESC</span>
          </kbd>
        </div>

        {/* Command List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#8491A3]">
              No commands matching &quot;{query}&quot;
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={item.handler}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl cursor-pointer text-xs transition duration-100 ${
                    isSelected
                      ? 'bg-[#E6F5F3] text-[#008C87] font-semibold'
                      : 'text-[#102033] hover:bg-[#F5F7FA]'
                  }`}
                >
                  <div className="flex items-center space-x-3 truncate">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-[#008C87] text-white' : 'bg-[#F5F7FA] text-[#526477]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span className="truncate">{item.label}</span>
                  </div>

                  <div className="flex items-center space-x-2 text-[#8491A3]">
                    {item.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E0E6ED] text-[10px] font-mono font-bold text-[#008C87]">
                        {item.shortcut}
                      </kbd>
                    )}
                    <ArrowRight className={`w-3.5 h-3.5 ${isSelected ? 'opacity-100' : 'opacity-0'}`} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 border-t border-[#E0E6ED] bg-[#FAFCFE] flex items-center justify-between text-[11px] text-[#526477]">
          <span>Navigation: <kbd className="font-mono">↑</kbd> <kbd className="font-mono">↓</kbd> to select</span>
          <span>Press <kbd className="font-mono">ENTER</kbd> to execute</span>
        </div>
      </div>
    </div>
  );
};
