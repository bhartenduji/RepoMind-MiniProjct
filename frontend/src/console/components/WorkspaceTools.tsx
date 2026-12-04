import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUp, Maximize, Monitor, Keyboard, CircleHelp, X } from 'lucide-react';
import {navSections} from './Sidebar';
import {Tooltip} from './Primitives';

const tour = [
  {selector:'header',title:'Select your repository',text:'Use the repository selector to choose the codebase for this session.'},
  {selector:'.rm-sidebar',title:'Explore your code',text:'Open Architecture to trace dependencies, or choose a code analysis tool.'},
  {selector:'[aria-label="Open command palette"]',title:'Find an action',text:'Press Ctrl or Cmd + K to search pages and repository actions.'}
];
export function WorkspaceTools(){
  const {pathname,hash,state}=useLocation();
  const [step,setStep]=useState(-1);
  const [present,setPresent]=useState(false);
  const [full,setFull]=useState(false);
  const [burst,setBurst]=useState(0);
  const help=useRef<HTMLDialogElement>(null);
  const name=navSections.flatMap(s=>s.items).find(i=>i.path===(pathname==='/' && hash==='#admin-controls' ? pathname+hash : pathname))?.label || 'Overview';
  useEffect(()=>{setFull(false);document.querySelector('main')?.scrollTo(0,0)},[pathname,hash]);
  useEffect(()=>{const el=document.querySelector('.rm-shell');el?.classList.toggle('presenting',present);el?.classList.toggle('graph-full',full);return ()=>el?.classList.remove('graph-full','presenting')},[full,present]);
  useEffect(()=>{if(step<0)return;const el=document.querySelector(tour[step].selector);el?.classList.add('rm-spot');return ()=>el?.classList.remove('rm-spot')},[step]);
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setFull(false);if(e.key==='?'&&!(e.target as HTMLElement).closest('input,textarea,select,[contenteditable],dialog')){e.preventDefault();help.current?.showModal()}};const success=()=>setBurst(i=>i+1);window.addEventListener('keydown',key);window.addEventListener('rm-success',success);return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('rm-success',success)}},[]);
  function finish(){setStep(-1)}
  return <><div className="rm-utility"><span>Workspace <b> / </b><strong>{name}</strong></span><div>
    {pathname==='/architecture'&&<button onClick={()=>setFull(!full)} aria-pressed={full}><Maximize size={15}/>{full?'Exit fullscreen':'Fullscreen'}</button>}
    <Tooltip label="Larger type and simplified navigation"><button aria-label="Presentation mode" aria-pressed={present} onClick={()=>setPresent(!present)}><Monitor size={16}/></button></Tooltip>
    <button aria-label="Keyboard shortcuts" onClick={()=>help.current?.showModal()}><Keyboard size={16}/></button>
    <button aria-label="Workspace tour" onClick={()=>setStep(0)}><CircleHelp size={16}/></button>
    <button aria-label="Back to top" onClick={()=>document.querySelector('main')?.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}><ArrowUp size={16}/></button></div></div>
    {state?.missing && <div className="rm-missing" role="status"><strong>404 · Page not found</strong> — {state.missing}. You’re on Overview.</div>}
    {step>=0 && <aside className="rm-tour rm-card" aria-label="Workspace tour"><small>Workspace tour · {step+1} / {tour.length}</small><h3>{tour[step].title}</h3><p>{tour[step].text}</p><div><button onClick={finish}>Skip tour</button><button className="rm-button" onClick={()=>step===tour.length-1?finish():setStep(step+1)}>{step===tour.length-1?'Done':'Next'}</button></div></aside>}
    <dialog ref={help} className="rm-dialog rm-help" aria-label="Keyboard shortcuts"><button aria-label="Close shortcuts" onClick={()=>help.current?.close()}><X size={17}/></button><h2>Keyboard shortcuts</h2><p>Ctrl / Cmd + K　 Command palette</p><p>↑ ↓　 Select command</p><p>Enter　 Run selected command</p><p>?　 Keyboard shortcuts</p><p>Esc　 Close dialog or exit graph fullscreen</p></dialog>
    {burst>0&&<div key={burst} className="rm-confetti" aria-hidden="true">{Array.from({length:12},(_,i)=><i key={i} style={{'--i':i} as React.CSSProperties}/>)}</div>}</>;
}

