import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotionPreference } from '../useReducedMotionPreference';
import { Link, useNavigate } from 'react-router-dom';
import { motion, MotionValue, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { Box, ChartColumn, FlaskConical, FolderPlus, GitFork, House, Layers, Plus, ScanLine, ShieldCheck, Users } from 'lucide-react';

const links = [
  { path: '/', label: 'Overview', Icon: House },
  { path: '/access', label: 'People', Icon: Users },
  { path: '/#admin-controls', label: 'Office', Icon: ShieldCheck },
  { path: '/repositories', label: 'Repositories', Icon: Layers },
  { path: '/architecture', label: 'Architecture', Icon: GitFork },
  { path: '/workspace', label: 'Studio', Icon: Box },
  { path: '/reports', label: 'Reports', Icon: ChartColumn },
];
const actions = [
  { label: 'Add repository', Icon: FolderPlus, path: '/', command: 'add' },
  { label: 'Scan repository', Icon: ScanLine, path: '/', command: 'scan' },
  { label: 'Open verification', Icon: FlaskConical, path: '/verification' },
];
const resting = -10;
const spring = { stiffness: 450, damping: 42, mass: 0.7 };

function DockIcon({ index, position, reduced, children }: React.PropsWithChildren<{ index: number; position: MotionValue<number>; reduced: boolean }>) {
  const proximity = useTransform(position, value => {
    const distance = Math.min(1, Math.abs(value - index) / 1.9);
    return (1 + Math.cos(Math.PI * distance)) / 2;
  });
  const weight = useSpring(proximity, spring);
  const scale = useTransform(weight, value => 1 + 0.24 * value);
  const y = useTransform(weight, value => -8 * value);
  return <motion.span aria-hidden="true" className="dock-icon" style={reduced ? undefined : {scale, y}}>{children}</motion.span>;
}

export function WorkspaceDock({ activePath, locationKey }: {activePath: string; locationKey: string}) {
  const navigate = useNavigate();
  const reduced = useReducedMotionPreference();
  const position = useMotionValue(resting);
  const centers = useRef<number[]>([]);
  const keyboardItem = useRef(resting);
  const dock = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const nav = dock.current;
    if (!nav) return;
    const measure = () => {
      centers.current = Array.from(nav.querySelectorAll<HTMLElement>('[data-dock-item]'), el => {
        const rect = el.getBoundingClientRect();
        return rect.left + rect.width / 2;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  useEffect(() => { setOpen(false); }, [locationKey]);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector('button')?.focus({preventScroll:true});
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({preventScroll:true});
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function track(event: React.PointerEvent) {
    if (event.pointerType === 'touch' || reduced || open) return;
    const xs = centers.current;
    if (!xs.length) return;
    const right = xs.findIndex(x => x >= event.clientX);
    if (right < 0) position.set(xs.length - 1);
    else if (right === 0) position.set(0);
    else position.set(right - 1 + (event.clientX - xs[right - 1]) / (xs[right] - xs[right - 1]));
  }
  function focusItem(event: React.FocusEvent, index: number) {
    keyboardItem.current = event.currentTarget.matches(':focus-visible') ? index : resting;
    if (keyboardItem.current !== resting) position.set(index);
  }
  function menuKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const destinations: Record<string,number> = {
      ArrowDown: (index + 1) % items.length, ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0, End: items.length - 1,
    };
    if (event.key in destinations) { event.preventDefault(); items[destinations[event.key]].focus(); }
  }
  return <nav ref={dock} className="rm-light-dock" aria-label="Quick workspace dock"
    onPointerMove={track} onPointerLeave={()=>position.set(keyboardItem.current)}
    onBlurCapture={event=>{
      keyboardItem.current = resting;
      if (!event.currentTarget.contains(event.relatedTarget)) { position.set(resting); setOpen(false); }
    }}>
    {links.map(({path,label,Icon}, index) => <Link key={path} to={path} aria-label={label} data-dock-item
      aria-current={activePath === path ? 'page' : undefined} onFocus={event=>focusItem(event,index)}>
      {activePath === path && <motion.span aria-hidden="true" className="rm-light-dock-pill" layoutId="light-dock-pill"
        transition={reduced ? {duration:0} : {type:'spring', ...spring}}/>}
      <DockIcon index={index} position={position} reduced={reduced}><Icon size={18}/></DockIcon>
      <span className="dock-label" data-label={label}>{label}</span><span className="navigation-tip dock-tip" aria-hidden="true">{label}</span>
    </Link>)}
    <div className="dock-actions" onBlur={event=>{if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}>
      <button type="button" ref={trigger} className="rm-light-dock-add" data-dock-item aria-label="Quick actions"
        aria-haspopup="menu" aria-controls={open ? 'workspace-quick-actions' : undefined} aria-expanded={open}
        onFocus={event=>focusItem(event,links.length)} onClick={()=>setOpen(!open)}
        onKeyDown={event=>{if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }}}>
        <DockIcon index={links.length} position={position} reduced={reduced}><Plus size={16}/></DockIcon>
        {!open && <span className="navigation-tip dock-tip" aria-hidden="true">Quick actions</span>}
      </button>
      {open && <motion.div ref={menu} className="dock-action-menu" id="workspace-quick-actions" role="menu" aria-label="Quick actions"
        initial={reduced ? false : {opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:0.15}}
        onKeyDown={menuKeys}>
        {actions.map(({label,Icon,path,command}) => <button type="button" role="menuitem" key={label} tabIndex={-1}
          onClick={()=>{setOpen(false); trigger.current?.focus({preventScroll:true}); navigate(path,{state:command ? {command} : null});}}>
          <Icon size={16} aria-hidden="true"/>{label}
        </button>)}
      </motion.div>}
    </div>
  </nav>;
}
