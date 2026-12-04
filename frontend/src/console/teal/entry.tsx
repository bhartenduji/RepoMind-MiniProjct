import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadAuth } from '../landing/SignIn';
import App from './App';
import './index.css';
import '../theme-tokens.css';
import '../dark-surfaces.css';

function TealWorkspace() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline'>('loading');

  useEffect(() => {
    let mounted = true;
    function openSignIn() {
      window.location.replace('/?launch=1');
    }
    window.addEventListener('rm-auth-required', openSignIn);
    loadAuth().then(auth => {
      if (!mounted) return;
      if (auth.required && !auth.user) openSignIn();
      else setStatus('ready');
    }).catch(() => {
      if (mounted) setStatus('offline');
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (status === 'ready') return <App />;
  return <main className="p-6 text-slate-700" role="status">
    {status === 'loading' ? 'Checking workspace session…' :
      <>Session service unavailable. <a className="underline" href="/">Return to main console</a></>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<TealWorkspace />);
