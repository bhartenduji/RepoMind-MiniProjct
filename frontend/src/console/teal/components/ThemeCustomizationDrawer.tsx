import React from 'react';
import { Palette, X, Check } from 'lucide-react';
import { ThemeId, ArchitectureTheme, ARCHITECTURE_THEMES } from '../theme/architectureTheme';

interface ThemeCustomizationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentTheme: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
}

export const ThemeCustomizationDrawer: React.FC<ThemeCustomizationDrawerProps> = ({
  isOpen,
  onClose,
  currentTheme,
  onSelectTheme,
}) => {
  if (!isOpen) return null;

  const themesList = Object.values(ARCHITECTURE_THEMES);

  return (
    <div
      className="w-[270px] shrink-0 h-full bg-[#0C2432] border-l border-[#244553] flex flex-col z-30 select-none animate-in slide-in-from-right-5 duration-150 shadow-2xl"
      style={{
        boxShadow: '-8px 0 24px rgba(0, 0, 0, 0.4)',
      }}
    >
      {/* Header */}
      <div className="h-10 px-3.5 border-b border-[#244553] flex items-center justify-between bg-[#081B27]/80 shrink-0">
        <div className="flex items-center space-x-2">
          <Palette className="w-4 h-4 text-[#38BDF8]" />
          <span className="font-bold text-xs text-[#F1F5F9] font-mono tracking-wide">
            Change Theme
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#173541] transition cursor-pointer"
          title="Close theme panel"
          aria-label="Close theme panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Theme Cards List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 font-sans">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] font-semibold px-1">
          Select Workspace Theme
        </div>

        {themesList.map((theme: ArchitectureTheme) => {
          const isSelected = currentTheme === theme.id;

          return (
            <div
              key={theme.id}
              onClick={() => onSelectTheme(theme.id)}
              className={`group p-2.5 rounded-xl border transition-all cursor-pointer relative ${
                isSelected
                  ? 'bg-[#102A38] shadow-md'
                  : 'bg-[#081B27]/60 hover:bg-[#102A38]/70 border-[#244553]/70 hover:border-[#38BDF8]/40'
              }`}
              style={{
                borderColor: isSelected ? theme.primaryAccent : undefined,
                boxShadow: isSelected ? `0 0 12px ${theme.primaryAccent}40` : undefined,
              }}
            >
              {/* Miniature UI Preview Card */}
              <div className="w-full h-14 rounded-lg overflow-hidden flex border border-[#244553]/60 mb-2 bg-[#081B27] relative">
                {/* Mini Sidebar */}
                <div
                  className="w-5 h-full flex flex-col items-center py-1.5 space-y-1 shrink-0"
                  style={{ backgroundColor: theme.sidebar }}
                >
                  <div
                    className="w-2.5 h-2.5 rounded-xs"
                    style={{ backgroundColor: theme.primaryAccent }}
                  />
                  <div className="w-2 h-0.5 rounded-xs bg-white/30" />
                  <div className="w-2 h-0.5 rounded-xs bg-white/20" />
                  <div className="w-2 h-0.5 rounded-xs bg-white/20" />
                </div>

                {/* Mini Workspace Area */}
                <div className="flex-1 flex flex-col p-1 bg-[#081B27]">
                  {/* Mini Top Bar */}
                  <div className="h-2 w-full flex items-center justify-between border-b border-[#244553]/40 pb-0.5 mb-1">
                    <div className="w-6 h-1 rounded-xs bg-white/30" />
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: theme.brightAccent }}
                    />
                  </div>

                  {/* Mini Graph Nodes */}
                  <div className="flex-1 flex items-center justify-around gap-1 px-1">
                    <div
                      className="h-5 flex-1 rounded-xs border flex items-center justify-center"
                      style={{
                        backgroundColor: '#102A38',
                        borderColor: theme.primaryAccent,
                      }}
                    >
                      <div
                        className="w-2 h-2 rounded-xs"
                        style={{ backgroundColor: theme.primaryAccent }}
                      />
                    </div>
                    <div
                      className="h-5 flex-1 rounded-xs border flex items-center justify-center"
                      style={{
                        backgroundColor: '#102A38',
                        borderColor: theme.brightAccent,
                      }}
                    >
                      <div
                        className="w-2 h-2 rounded-xs"
                        style={{ backgroundColor: theme.brightAccent }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Theme Name & Swatches */}
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2 truncate">
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-white/20 shadow-xs"
                    style={{ backgroundColor: theme.primaryAccent }}
                  />
                  <span
                    className={`font-semibold text-xs truncate ${
                      isSelected ? 'text-[#F1F5F9]' : 'text-[#D1DAE3] group-hover:text-white'
                    }`}
                  >
                    {theme.name}
                  </span>
                </div>

                {isSelected ? (
                  <span
                    className="flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white shrink-0"
                    style={{ backgroundColor: theme.primaryAccent }}
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                    <span>Active</span>
                  </span>
                ) : (
                  <div className="flex items-center space-x-1 shrink-0">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: theme.brightAccent }}
                      title="Bright Accent"
                    />
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: theme.sidebar }}
                      title="Sidebar Background"
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-[#244553] bg-[#081B27]/90 text-[10px] font-mono text-[#94A3B8] flex items-center justify-between">
        <span>Themes saved locally</span>
        <button
          onClick={() => onSelectTheme('teal')}
          className="text-[#38BDF8] hover:underline cursor-pointer"
        >
          Reset Default
        </button>
      </div>
    </div>
  );
};
