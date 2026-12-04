import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, Box, Braces, CheckCheck, GitFork, ShieldCheck, Terminal } from 'lucide-react';
import { api } from '../services/api';
import { DevelopersModal } from './DevelopersModal';
import { Chip, GlassCard, KbdHint, PillButton } from './Primitives';

const Scene = lazy(() => import('./landing/CrystallineGraph3D'));
const stages = [
  {name:'Ingest', icon:Box, text:'Connect a Git repository or local checkout. Index its files and symbols.', route:'/repositories'},
  {name:'Analyze', icon:GitFork, text:'Follow dependencies, inspect changes, and trace their impact through the repository.', route:'/architecture'},
  {name:'Verify', icon:CheckCheck, text:'Generate regression tests and inspect the results of a sandbox run.', route:'/verification'},
];
const tools = [['Architecture','Explore modules and dependencies','/architecture'],['Patch intelligence','Inspect the risk of a proposed change','/patch-intelligence'],['Bug investigation','Trace symptoms to source files','/bug-investigation'],['Verification','Run regression checks','/verification'],['Code review','Review code and metrics','/code-review'],['Impact and risk','Explore the reach of a change','/impact-risk']];
export function SplashLaunchScreen({onComplete}:{onComplete:()=>void}) {
  const [opening,setOpening] = useState(false);
  const [developers,setDevelopers] = useState(false);
  const [health,setHealth] = useState<Awaited<ReturnType<typeof api.health.getHealth>>>();
  const [stage,setStage] = useState(0);
  const [preview,setPreview] = useState(0);
  const reduced = useReducedMotion();
  useEffect(()=>{
    if(reduced || developers || opening) return;
    const scroll = new Lenis({autoRaf:true, anchors:true});
    scroll.on('scroll',({scroll:position}:{scroll:number})=>root.current?.style.setProperty('--aurora-travel',Math.min(position/10,90)+'px'));
    return ()=>scroll.destroy();
  },[reduced,developers,opening]);
  const root = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLElement>(null);
  const timer = useRef<number>();
  const {scrollYProgress} = useScroll({target:deck,offset:['start start','end end']});
  const rotation = useTransform(scrollYProgress,[0,.25,.5,.75,1],[0,-9,0,-9,0]);
  useEffect(()=>scrollYProgress.on('change',n=>setStage(Math.min(2,Math.floor(n*3)))),[scrollYProgress]);
  useEffect(()=>{let mounted=true; api.health.getHealth().then(data=>{if(mounted)setHealth(data)}).catch(()=>{});return ()=>{mounted=false;window.clearTimeout(timer.current)}},[]);
  const openDevelopers = () => setDevelopers(true);
  const launch = useCallback((path = '/') => {
    if (timer.current !== undefined) return;
    sessionStorage.setItem('repomind_target_route', path);
    setDevelopers(false);
    setOpening(true);
    timer.current = window.setTimeout(onComplete, reduced ? 200 : 1450);
  }, [onComplete, reduced]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat && !developers && !opening &&
          !(e.target instanceof Element && e.target.closest('button,a,input,textarea,select,[contenteditable]'))) launch();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [launch, developers, opening]);
  const close = useCallback(() => setDevelopers(false), []);
  const { scrollYProgress: pageProgress } = useScroll();
  const roll = useTransform(pageProgress, [0, 1], [0, 720]);
  const travel = useTransform(pageProgress,[0,1],['0%','96%']);
  const sceneRoll = useTransform(pageProgress,[0,.25],[0,105]);
  const fallback=<div className="rm-cube-fallback" aria-hidden="true"><Box size={104}/></div>;
  const current=stages[stage];
  return <div ref={root} className={'rm-landing '+(opening?'entering':'')} onPointerMove={e=>{if(!reduced)root.current?.style.setProperty('--pointer',e.clientX+'px')}}>
    {opening && <div className="rm-initializing" role="status" aria-live="polite"><div className="rm-init-orbit"><Box size={48}/></div><strong>Initializing RepoMind</strong><div className="rm-init-progress"/></div>}
    <header className="rm-land-nav"><button className="rm-brand" onClick={openDevelopers} aria-label="RepoMind developers"><Box/>RepoMind</button><div><button onClick={openDevelopers}>Developers</button><PillButton onClick={()=>launch()}>Enter console <ArrowRight size={15}/></PillButton></div></header>
    <main><section className="rm-land-hero"><div><h1>RepoMind</h1><p>Trace every dependency. Verify every change.</p><PillButton onClick={()=>launch('/')}>Open workspace <KbdHint>Enter</KbdHint></PillButton></div><motion.div className="rm-stage" style={{rotate:reduced?0:sceneRoll}}>{reduced?fallback:<Suspense fallback={fallback}><Scene/></Suspense>}<span className="rm-shield"><ShieldCheck/> <Braces/></span></motion.div></section>
    <div className="rm-scroll-track" aria-hidden="true"><motion.div className="rm-scroll-fill" style={{scaleX:pageProgress}}/><motion.span style={{left:travel,rotate:reduced?0:roll}}><Box size={20}/></motion.span></div>
    <div className="rm-tech"><div className="rm-marquee">{[0,1].map(copy=><div key={copy} aria-hidden={copy===1}>{['Tree-sitter','FastAPI','React','Docker','Three.js'].map(t=><span key={t}>{t}</span>)}</div>)}</div></div>
    {health && <p className="rm-service-count"><strong>{Object.values(health.services).length}</strong> services reported by the API</p>}
    <section ref={deck} className="rm-deck"><div className="rm-pin"><div><h2>How it works</h2><ol>{stages.map((s,i)=><li key={s.name} aria-current={stage===i?'step':undefined}><button onClick={()=>setStage(i)}>{s.name}</button></li>)}</ol></div><motion.article className="rm-card rm-window" style={{rotateX:reduced?0:rotation}} key={current.name} initial={reduced?false:{opacity:0,rotateY:-58,rotateZ:-5,y:34,z:-100}} animate={{opacity:1,rotateY:0,rotateZ:0,y:0,z:0}}><current.icon/><h3>{current.name}</h3><p>{current.text}</p><PillButton secondary onClick={()=>launch(current.route)}>Open {current.name.toLowerCase()} tools <ArrowRight size={16}/></PillButton></motion.article></div></section>
    <section className="rm-tools"><h2>Explore the workspace</h2><div className="rm-tool-grid">{tools.map(([name,description,path])=><button className="rm-card" key={path} onClick={()=>launch(path)}><strong>{name}</strong><p>{description}</p><ArrowRight size={17}/></button>)}</div></section>
    <GlassCard className="rm-preview"><Terminal/><h2>Product preview</h2><div>{stages.map((s,i)=><button key={s.name} aria-pressed={preview===i} onClick={()=>setPreview(i)}>{s.name}</button>)}</div><p>{stages[preview].text}</p><PillButton onClick={()=>launch(stages[preview].route)}>Open in console</PillButton></GlassCard></main>
    <footer className="rm-land-nav"><span>RepoMind</span><button onClick={openDevelopers}>Meet the developers</button></footer><DevelopersModal isOpen={developers} onClose={close} onProceedToConsole={launch}/></div>
}
export default SplashLaunchScreen;
