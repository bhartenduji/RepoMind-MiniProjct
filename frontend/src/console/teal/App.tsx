
import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

import { useWorkspaceTheme } from '../useWorkspaceTheme';
import LandingPage from './LandingPage';

import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { SystemBanner } from './components/SystemBanner';
import { AnimatedBackground } from './components/AnimatedBackground';
import { ToastProvider } from './components/ToastProvider';
import { CommandPalette } from './components/CommandPalette';

import { Overview } from './pages/Overview';
import { RepositoryExplorer } from './pages/RepositoryExplorer';
import { ArchitectureExplorer } from './pages/ArchitectureExplorer';
import { Workspace } from './pages/Workspace';
import { PatchIntelligence } from './pages/PatchIntelligence';
import { BugInvestigation } from './pages/BugInvestigation';
import { CodeReview } from './pages/CodeReview';
import { Verification } from './pages/Verification';
import { ImpactRisk } from './pages/ImpactRisk';
import { Reports } from './pages/Reports';
import { SettingsPage } from './pages/Settings';

interface DashboardLayoutProps {
  children: React.ReactNode;
  darkMode: boolean;
  setDarkMode: (dark: boolean) => void;
  selectedRepoId: string;
  handleSelectRepo: (id: string) => void;
}

const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  darkMode,
  setDarkMode,
  selectedRepoId,
  handleSelectRepo,
}) => {
  const [isCommandOpen, setIsCommandOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add('dashboard-active');
    document.body.classList.add('dashboard-mode');
    return () => {
      document.documentElement.classList.remove('dashboard-active');
      document.body.classList.remove('dashboard-mode');
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <ToastProvider>
      <div className="dashboard-layout font-sans text-[#102033]">
        {/* Decorative Wave & Ambient Background (Strictly bounded to layout, never participates in document flow) */}
        <AnimatedBackground />

        {/* Global Command Palette (Ctrl+K / Cmd+K) */}
        <CommandPalette
          isOpen={isCommandOpen}
          onClose={() => setIsCommandOpen(false)}
        />

        {/* Fixed Viewport Sidebar */}
        <Sidebar
          darkMode={darkMode}
          setDarkMode={setDarkMode}
        />

        {/* Workspace Column: Header + Scrollable Content */}
        <div className="dashboard-workspace">
          <SystemBanner />

          <Header
            selectedRepoId={selectedRepoId}
            onSelectRepo={handleSelectRepo}
          />

          <main className="dashboard-content">
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
};

export const App: React.FC = () => {
  const [darkMode, setDarkMode] = useWorkspaceTheme();

  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    return localStorage.getItem('repomind_active_repo') || '';
  });

  const handleSelectRepo = (id: string) => {
    setSelectedRepoId(id);

    if (id) {
      localStorage.setItem('repomind_active_repo', id);
    } else {
      localStorage.removeItem('repomind_active_repo');
    }
  };

  const dashboardProps = {
    darkMode,
    setDarkMode,
    selectedRepoId,
    handleSelectRepo,
  };

  return (
    <BrowserRouter basename="/teal">
      <Routes>

        {/* Primary Dashboard Overview Route */}
        <Route
          path="/"
          element={
            <DashboardLayout {...dashboardProps}>
              <Overview
                selectedRepoId={selectedRepoId}
                onSelectRepo={handleSelectRepo}
              />
            </DashboardLayout>
          }
        />

        <Route
          path="/dashboard"
          element={
            <DashboardLayout {...dashboardProps}>
              <Overview
                selectedRepoId={selectedRepoId}
                onSelectRepo={handleSelectRepo}
              />
            </DashboardLayout>
          }
        />

        <Route
          path="/overview"
          element={
            <DashboardLayout {...dashboardProps}>
              <Overview
                selectedRepoId={selectedRepoId}
                onSelectRepo={handleSelectRepo}
              />
            </DashboardLayout>
          }
        />

        {/* Landing Page */}
        <Route path="/landing" element={<LandingPage />} />

        <Route
          path="/repositories"
          element={
            <DashboardLayout {...dashboardProps}>
              <RepositoryExplorer
                selectedRepoId={selectedRepoId}
                onSelectRepo={handleSelectRepo}
              />
            </DashboardLayout>
          }
        />

        <Route
          path="/architecture"
          element={
            <DashboardLayout {...dashboardProps}>
              <ArchitectureExplorer key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/workspace"
          element={
            <DashboardLayout {...dashboardProps}>
              <Workspace key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/patch-intelligence"
          element={
            <DashboardLayout {...dashboardProps}>
              <PatchIntelligence key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/bug-investigation"
          element={
            <DashboardLayout {...dashboardProps}>
              <BugInvestigation key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/code-review"
          element={
            <DashboardLayout {...dashboardProps}>
              <CodeReview key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/verification"
          element={
            <DashboardLayout {...dashboardProps}>
              <Verification key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/impact-risk"
          element={
            <DashboardLayout {...dashboardProps}>
              <ImpactRisk key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/reports"
          element={
            <DashboardLayout {...dashboardProps}>
              <Reports key={selectedRepoId} selectedRepoId={selectedRepoId} />
            </DashboardLayout>
          }
        />

        <Route
          path="/settings"
          element={
            <DashboardLayout {...dashboardProps}>
              <SettingsPage />
            </DashboardLayout>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />

      </Routes>
    </BrowserRouter>
  );
};

export default App;
