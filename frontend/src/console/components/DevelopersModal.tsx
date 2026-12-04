import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Box, Copy, Linkedin, Mail, X } from 'lucide-react';

import { REPOMIND_DEVELOPERS } from './developerProfiles';
import './workspace-developers.css';

interface DevelopersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProceedToConsole?: () => void;
}

const connections = [
  'M160 150 V48',
  'M160 150 C131 164 91 178 56 219',
  'M160 150 C189 164 229 178 264 219',
];

export function DevelopersModal({ isOpen, onClose, onProceedToConsole }: DevelopersModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLElement>(null);
  const nodes = useRef<Array<HTMLButtonElement | null>>([]);
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState(0);
  const [missingPhotos, setMissingPhotos] = useState<Record<string, boolean>>({});
  const [copyFeedback, setCopyFeedback] = useState<{ id: string; message: string } | null>(null);
  const developer = REPOMIND_DEVELOPERS[active];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    closeButton.current?.focus({ preventScroll: true });

    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [isOpen]);

  function select(index: number) {
    setActive(index);
    setCopyFeedback(null);
  }

  function navigateTeam(event: KeyboardEvent<HTMLDivElement>) {
    let offset: number;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') offset = -1;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') offset = 1;
    else return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const index = nodes.current.findIndex(node => node === event.target);
    if (index < 0) return;
    event.preventDefault();
    const count = REPOMIND_DEVELOPERS.length;
    const next = (index + offset + count) % count;
    select(next);
    nodes.current[next]?.focus();
  }

  async function copyEmail() {
    if (!developer.email) return;
    let message: string;
    try {
      await navigator.clipboard.writeText(developer.email);
      message = 'Email address copied.';
    } catch {
      message = developer.email;
    }
    setCopyFeedback({ id: developer.id, message });
  }

  if (!isOpen) return null;

  return createPortal(
    <dialog ref={dialogRef} className="rm-team-dialog"
      aria-labelledby="developers-modal-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}>
      <div className="rm-team-window">
        <header className="rm-team-header">
          <h2 id="developers-modal-title">Meet the developers</h2>
          <button ref={closeButton} type="button" className="rm-team-close" onClick={onClose} aria-label="Close developers panel">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="rm-team-layout">
          <section className="rm-team-map" aria-labelledby="rm-team-map-title">
            <h3 className="rm-team-map-title" id="rm-team-map-title">Team map</h3>
            <div className="rm-team-map-stage" role="group" aria-label="Select a developer" onKeyDown={navigateTeam}>
              <svg className="rm-team-map-lines" viewBox="0 0 320 300" aria-hidden="true">
                {connections.map((path, index) => (
                  <path key={path} d={path} data-active={index === active} />
                ))}
              </svg>
              <div className="rm-team-map-hub" aria-hidden="true">
                <Box size={23} /> <span>RepoMind</span>
              </div>
              {REPOMIND_DEVELOPERS.map((profile, index) => (
                <button key={profile.id} type="button" className="rm-team-node" data-index={index}
                  ref={node => { nodes.current[index] = node; }}
                  aria-pressed={index === active} aria-controls="rm-team-profile"
                  onClick={event => {
                    select(index);
                    if (event.detail && window.matchMedia('(max-width: 730px)').matches) {
                      window.requestAnimationFrame(() => {
                        profileRef.current?.scrollIntoView({
                          block: 'start',
                          behavior: reducedMotion ? 'instant' : 'smooth',
                        });
                      });
                    }
                  }}>
                  <span className="rm-team-node-avatar" aria-hidden="true">
                    {missingPhotos[profile.id] ? profile.fallbackInitials : (
                      <img src={profile.photoUrl} alt=""
                        onError={() => setMissingPhotos(current => ({ ...current, [profile.id]: true }))} />
                    )}
                  </span>
                  <span className="rm-team-node-label">{profile.name}</span>
                </button>
              ))}
            </div>
            <p className="rm-team-map-caption">Select a developer to see their role and contact links.</p>
          </section>

          <motion.article ref={profileRef} id="rm-team-profile" key={developer.id} className="rm-team-profile"
            aria-labelledby="rm-team-profile-name"
            initial={reducedMotion ? false : { opacity: 0, transformPerspective: 780, rotateY: -7, x: 10 }}
            animate={{ opacity: 1, rotateY: 0, x: 0 }}
            transition={{ duration: reducedMotion ? 0 : .34, ease: [.22, .7, .2, 1] }}>
            <div className="rm-team-portrait">
              {missingPhotos[developer.id] ? (
                <span aria-hidden="true">{developer.fallbackInitials}</span>
              ) : (
                <img src={developer.photoUrl} alt="" width={800} height={800}
                  onError={() => setMissingPhotos(current => ({ ...current, [developer.id]: true }))} />
              )}
            </div>
            <div className="rm-team-profile-copy">
              <h3 id="rm-team-profile-name">{developer.name}</h3>
              <p className="rm-team-role">{developer.role}</p>
              <p className="rm-team-bio">{developer.bio}</p>
              <ul className="rm-team-tags" aria-label="Areas of work">
                {developer.tags.map(tag => <li key={tag}>{tag}</li>)}
              </ul>
              <div className="rm-team-contact" role="group" aria-label={`Contact ${developer.name}`}>
                <a href={developer.linkedinUrl} target="_blank" rel="noopener noreferrer">
                  <Linkedin size={16} aria-hidden="true" /> LinkedIn
                </a>
                {developer.email && (
                  <>
                    <a href={`mailto:${developer.email}`}><Mail size={16} aria-hidden="true" /> Email</a>
                    <button type="button" onClick={copyEmail}><Copy size={15} aria-hidden="true" /> Copy email</button>
                  </>
                )}
              </div>
              <p className="rm-team-feedback" role="status">
                {copyFeedback?.id === developer.id ? copyFeedback.message : ''}
              </p>
            </div>
          </motion.article>
        </div>

        {onProceedToConsole && (
          <footer className="rm-team-footer">
            <button type="button" className="rm-team-proceed" onClick={() => onProceedToConsole()}>
              Enter workspace <ArrowRight size={16} aria-hidden="true" />
            </button>
          </footer>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
