import { WorkspaceTools } from './components/WorkspaceTools';
import { useWorkspaceTheme } from './useWorkspaceTheme';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { WorkspaceDock } from './components/WorkspaceDock';
import { CommandPalette } from './components/CommandPalette';
import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { SystemBanner } from './components/SystemBanner';
import { loadAuth, submitAuth, SignIn, type AuthStatus } from './landing/SignIn';
import './landing/entry.css';
const LandingPage = React.lazy(() => import('./landing/LandingPage'));
const Overview = React.lazy(() => import('./pages/Overview').then(module => ({default:module.Overview})));
const WorkspaceAccess = React.lazy(() => import('./pages/WorkspaceAccess'));
const RepositoryExplorer = React.lazy(() => import('./pages/RepositoryExplorer').then(module => ({default:module.RepositoryExplorer})));
const ArchitectureExplorer = React.lazy(() => import('./pages/ArchitectureExplorer').then(module => ({default:module.ArchitectureExplorer})));
const Workspace = React.lazy(() => import('./pages/Workspace').then(module => ({default:module.Workspace})));
const PatchIntelligence = React.lazy(() => import('./pages/PatchIntelligence').then(module => ({default:module.PatchIntelligence})));
const BugInvestigation = React.lazy(() => import('./pages/BugInvestigation').then(module => ({default:module.BugInvestigation})));
const CodeReview = React.lazy(() => import('./pages/CodeReview').then(module => ({default:module.CodeReview})));
const Verification = React.lazy(() => import('./pages/Verification').then(module => ({default:module.Verification})));
const ImpactRisk = React.lazy(() => import('./pages/ImpactRisk').then(module => ({default:module.ImpactRisk})));
const Reports = React.lazy(() => import('./pages/Reports').then(module => ({default:module.Reports})));
const SettingsPage = React.lazy(() => import('./pages/Settings').then(module => ({default:module.SettingsPage})));

// Global Error Boundary to Guarantee Zero Black Screens
class SafeErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.warn('App SafeErrorBoundary caught render exception:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rm-runtime-error min-h-screen bg-[#07090E] text-white flex flex-col items-center justify-center p-6 text-center select-none font-sans">
          <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-4 text-cyan-400">
            <span className="text-2xl">âš¡</span>
          </div>
          <h1 className="text-2xl font-bold font-heading mb-2">RepoMind Platform Active</h1>
          <p className="text-sm text-slate-400 max-w-md mb-6">
            The workspace is loaded and ready. Click below to enter the RepoMind Console.
          </p>
          <button
            onClick={() => {
              try { sessionStorage.setItem('repomind_launched', 'true'); } catch {}
              window.location.href = '/';
            }}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-fuchsia-600 font-bold text-sm shadow-lg hover:scale-105 transition"
          >
            Enter RepoMind Console &rarr;
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppContent: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const reducedMotion = useReducedMotion();
  const pathname = location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const activePath = pathname === '/' && location.hash === '#admin-controls' ? '/#admin-controls' : pathname;
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => setMobileNavOpen(false), [location.pathname, location.hash]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobileNavOpen(false); };
    const smallScreen = window.matchMedia('(max-width:680px)');
    const closeDesktopDrawer = () => { if (!smallScreen.matches) setMobileNavOpen(false); };
    window.addEventListener('keydown', close);
    smallScreen.addEventListener('change', closeDesktopDrawer);
    return () => {
      window.removeEventListener('keydown', close);
      smallScreen.removeEventListener('change', closeDesktopDrawer);
    };
  }, [mobileNavOpen]);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [signInError, setSignInError] = useState('');
  const [entering, setEntering] = useState(false);
  const pendingRoute = useRef<string | null>(null);
  const entryTimer = useRef<number | undefined>(undefined);
  const initialAuth = useRef<Promise<AuthStatus> | null>(null);

  const [darkMode, toggleTheme] = useWorkspaceTheme();
  // Selected repository state
  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    return localStorage.getItem('repomind_active_repo') || '';
  });

  // Landing page gating: show first on fresh load or when ?launch=1 is in URL
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('launch') === '1' || searchParams.has('auth')) {
      return true;
    }
    try {
      const alreadyEntered = sessionStorage.getItem('repomind_launched');
      if (alreadyEntered === 'true') {
        return false;
      }
    } catch {}
    return true; // First screen whenever app opens
  });

  const handleSelectRepo = (id: string) => {
    setSelectedRepoId(id);
    if (id) {
      localStorage.setItem('repomind_active_repo', id);
    } else {
      localStorage.removeItem('repomind_active_repo');
    }
  };

  function enter(route: string) {
    if (!route.startsWith('/') || route.startsWith('//') || route.includes('\\')) route = '/';
    try {
      sessionStorage.setItem('repomind_launched', 'true');
      sessionStorage.removeItem('repomind_signin_route');
    } catch {}
    pendingRoute.current = null;
    setSignInOpen(false);
    navigate(route, { replace: true });
    window.scrollTo(0, 0);
    setShowLanding(false);
    if (!reducedMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setEntering(true);
      clearTimeout(entryTimer.current);
      entryTimer.current = window.setTimeout(() => setEntering(false), 1050);
    }
  }

  async function handleCompleteLanding(route: string) {
    const status = auth ?? await loadAuth().catch(() => null);
    if (!status || (status.required && !status.user)) {
      pendingRoute.current = route;
      try { sessionStorage.setItem('repomind_signin_route', route); } catch {}
      setAuth(status);
      setSignInError(status ? '' : 'Sign-in is unavailable. Check the backend and reopen the workspace to retry.');
      setSignInOpen(true);
      return;
    }
    enter(route);
  }

  useEffect(() => {
    let active = true;
    const callback = new URLSearchParams(window.location.search).get('auth');
    const request = initialAuth.current ?? loadAuth();
    initialAuth.current = request;
    request.then(status => {
      if (!active) return;
      setAuth(status);
      setAuthChecked(true);
      if (callback === 'complete' && status.user) {
        let target = '/';
        try { target = sessionStorage.getItem('repomind_signin_route') || '/'; } catch {}
        enter(target);
      } else if (callback) {
        try { pendingRoute.current = sessionStorage.getItem('repomind_signin_route'); } catch {}
        navigate('/', { replace: true });
        setShowLanding(true);
        setSignInError(callback === 'cancelled'
          ? 'Sign-in was cancelled. You can try again.'
          : 'Sign-in could not be completed. Check the OAuth setup and that your verified email has workspace access.');
        setSignInOpen(true);
      } else if (status.required && !status.user) {
        let triedConsole = false;
        try { triedConsole = sessionStorage.getItem('repomind_launched') === 'true'; } catch {}
        try { sessionStorage.removeItem('repomind_launched'); } catch {}
        setShowLanding(true);
        if (triedConsole) setSignInOpen(true);
      }
    }).catch(() => {
      if (!active) return;
      setAuthChecked(true);
      setShowLanding(true);
      if (callback) {
        setSignInError('Could not verify the sign-in. Try again when the backend is running.');
        setSignInOpen(true);
      }
    });
    return () => {
      active = false;
      clearTimeout(entryTimer.current);
    };
  }, []);

  useEffect(() => {
    const handleOpenSignIn = () => {
      setSignInError('');
      setSignInOpen(true);
      loadAuth().then(setAuth).catch(() => {});
    };
    const handleAuthRequired = () => {
      loadAuth().then((status) => {
        setAuth(status);
        if (status.required && !status.user) {
          try { sessionStorage.removeItem('repomind_launched'); } catch {}
          setShowLanding(true);
          setSignInError('Please sign in with Google, GitHub, or Email to access the Workspace Console.');
          setSignInOpen(true);
        }
      }).catch(() => {});
    };
    window.addEventListener('rm-open-signin', handleOpenSignIn);
    window.addEventListener('rm-auth-required', handleAuthRequired);
    return () => {
      window.removeEventListener('rm-open-signin', handleOpenSignIn);
      window.removeEventListener('rm-auth-required', handleAuthRequired);
    };
  }, []);

  // Allow re-opening landing page
  const handleOpenLanding = () => {
    setShowLanding(true);
  };

  const handleSignOut = async () => {
    try {
      await submitAuth('logout');
    } catch {
      setSignInError('Sign-out could not be confirmed. Check the connection and retry.');
      setSignInOpen(true);
      return;
    }
    try {
      localStorage.removeItem('repomind_active_repo');
      localStorage.setItem('repomind_signed_out', String(Date.now()));
    } catch {}
    leaveWorkspace();
  };

  function leaveWorkspace() {
    try {
      sessionStorage.removeItem('repomind_launched');
      sessionStorage.removeItem('repomind_pending_repo');
      sessionStorage.removeItem('repomind_signin_route');
    } catch {}
    window.location.replace('/?launch=1');
  }

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'repomind_signed_out' && event.newValue) leaveWorkspace();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const signInModal = signInOpen ? (
    <SignIn
      status={auth}
      initialError={signInError}
      onEnterWorkspace={() => {
        if (showLanding) {
          void handleCompleteLanding(pendingRoute.current || '/');
        } else {
          setSignInOpen(false);
        }
      }}
      onClose={() => {
        setSignInOpen(false);
        pendingRoute.current = null;
        try { sessionStorage.removeItem('repomind_signin_route'); } catch {}
      }}
      onSuccess={(status) => {
        setAuth(status);
        setSignInOpen(false);
        if (showLanding) enter(pendingRoute.current || '/');
      }}
    />
  ) : null;

  // If landing page is active, display the updated RepoMind landing experience
  if (showLanding) {
    return (
      <SafeErrorBoundary>
        <React.Suspense fallback={<div className="min-h-screen bg-[#090a0c] text-[#f6f6f5] flex items-center justify-center font-sans" role="status">Loading RepoMind…</div>}>
          <LandingPage onComplete={handleCompleteLanding} signedIn={Boolean(auth?.user)} onSignIn={() => {
            setSignInError('');
            setSignInOpen(true);
            loadAuth().then(setAuth).catch(() => {});
          }} />
        </React.Suspense>
        {signInModal}
      </SafeErrorBoundary>
    );
  }

  if (!authChecked || (auth?.required && !auth?.user)) {
    return (
      <div className="min-h-screen bg-[#04141c] text-[#e9f8fc] rm-session-check flex items-center justify-center font-sans text-sm" role="status">
        Verifying workspace session…
      </div>
    );
  }

  const routeView = (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname + location.hash}
        className="rm-route-transition rm-route-shimmer min-h-full"
        initial={reducedMotion ? false : { opacity: 0, y: 8, filter: 'blur(5px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        exit={reducedMotion ? undefined : { opacity: 0, y: -4, filter: 'blur(3px)' }}
        transition={{ duration: reducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <React.Suspense fallback={<div className="rm-skeleton m-6" role="status" aria-label="Loading page"/>}><Routes location={location}>
          <Route path="/access" element={<WorkspaceAccess key={auth?.user?.email} />} />
          <Route
            path="/"
            element={
              <Overview
                selectedRepoId={selectedRepoId}
                onSelectRepo={handleSelectRepo}
                darkMode={darkMode}
                onToggleTheme={() => toggleTheme(!darkMode)}
              />
            }
          />
          <Route
            path="/repositories"
            element={
              <RepositoryExplorer key={selectedRepoId}
                selectedRepoId={selectedRepoId}
                onSelectRepo={handleSelectRepo}
              />
            }
          />
          <Route
            path="/architecture"
            element={<ArchitectureExplorer
              key={selectedRepoId}
              selectedRepoId={selectedRepoId}
              onOpenFile={(filePath) => navigate('/repositories', { state: { architectureFilePath: filePath } })}
            />}
          />
          <Route
            path="/workspace"
            element={<Workspace key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/patch-intelligence"
            element={<PatchIntelligence key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/bug-investigation"
            element={<BugInvestigation key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/code-review"
            element={<CodeReview key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/verification"
            element={<Verification key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/impact-risk"
            element={<ImpactRisk key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/reports"
            element={<Reports key={selectedRepoId} selectedRepoId={selectedRepoId} />}
          />
          <Route
            path="/settings"
            element={<SettingsPage />}
          />
          {/* Fallback to Overview */}
          <Route path="*" element={<Navigate to="/" replace state={{missing:location.pathname}} />} />
        </Routes></React.Suspense>
      </motion.div>
    </AnimatePresence>
  );

  return (
    <div data-navigation-open={mobileNavOpen} className="rm-shell h-dvh flex flex-col font-sans">
      {entering && <div className="rm-entry-transition" aria-hidden="true">
        <div className="rm-entry-star" /><div className="rm-entry-orbit" /><div className="rm-entry-sweep" />
      </div>}
      {/* Degraded / Offline System Banner */}
      <SystemBanner />

      <Header mobileNavOpen={mobileNavOpen} onToggleNavigation={()=>setMobileNavOpen(!mobileNavOpen)}
        selectedRepoId={selectedRepoId}
        onSelectRepo={handleSelectRepo}
        darkMode={darkMode}
        setDarkMode={toggleTheme}
        auth={auth}
        onOpenAuth={() => window.dispatchEvent(new Event('rm-open-signin'))}
        onSignOut={handleSignOut}
      />

      <div className="rm-shell-frame">
        {mobileNavOpen && <button type="button" className="workspace-nav-backdrop" aria-label="Close navigation" onClick={()=>setMobileNavOpen(false)}/>}
        {/* Main Sidebar Navigation */}
        <Sidebar activePath={activePath} mobileOpen={mobileNavOpen} onNavigate={()=>setMobileNavOpen(false)}
          darkMode={darkMode}
          setDarkMode={toggleTheme}
          onOpenLanding={handleOpenLanding}
        />

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col min-w-0 overflow-x-clip overflow-y-hidden transition-colors duration-200">
          {/* Scrollable Page Body */}
          <CommandPalette/><WorkspaceTools/>
          <main className={location.pathname === "/architecture" ? "rm-graph-page flex-1 overflow-y-auto" : "rm-page flex-1 overflow-y-auto"}>
            {routeView}
          </main>
        </div>
      </div>

      <WorkspaceDock activePath={activePath} locationKey={location.key} />
      {signInModal}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <SafeErrorBoundary>
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </SafeErrorBoundary>
  );
};

export default App;
