import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import './spatial-diagram.css';

type Point = { label: string; x: number; y: number };
type Face = { x: number; y: number; width: number; height: number };
type Diagram = { image: string; width: number; height: number; points: Point[]; faces: Face[] };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const initialView = { pitch: 15, yaw: -16, zoom: 1, x: 0, y: 0 };

// Read label positions after Mermaid has laid out the diagram, including HTML labels.
function captureDiagram(svg: SVGSVGElement): Diagram | undefined {
  const bounds = svg.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const points: Point[] = [];
  const faces: Face[] = [];
  // Crop the rendered nodes themselves so that fields, fonts and actor names
  // move together, while relationships stay visible on the base plane.
  svg.querySelectorAll('g.node, g.entityGroup, rect.actor, rect.actor-top, rect.actor-bottom').forEach(node => {
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return;
    faces.push({ x:(box.left-bounds.left)/bounds.width, y:(box.top-bounds.top)/bounds.height,
      width:box.width/bounds.width, height:box.height/bounds.height });
  });
  svg.querySelectorAll('text, foreignObject').forEach(element => {
    if (element.closest('defs, marker, pattern, clipPath')) return;
    const label = (element.textContent || '').replace(/\s+/g, ' ').trim();
    const rect = element.getBoundingClientRect();
    if (!label || !rect.width || !rect.height) return;
    points.push({
      label,
      x: (rect.left + rect.width / 2 - bounds.left) / bounds.width,
      y: (rect.top - bounds.top) / bounds.height,
    });
  });
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('width', String(bounds.width));
  copy.setAttribute('height', String(bounds.height));
  copy.style.maxWidth = 'none';
  const xml = new XMLSerializer().serializeToString(copy);
  return { image: URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' })),
    width: bounds.width, height: bounds.height, points, faces };
}

export function SpatialDiagram({ children }: { children: ReactNode }) {
  const source = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pan: boolean; view: typeof initialView }>();
  const [available, setAvailable] = useState(false);
  const [diagram, setDiagram] = useState<Diagram>();
  const [view, setView] = useState(initialView);
  const [mode, setMode] = useState<'rotate' | 'pan'>('rotate');
  const [selected, setSelected] = useState(-1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const findSvg = () => source.current?.querySelector<SVGSVGElement>('svg[viewBox][id^="mermaid"]');

  useEffect(() => {
    const sync = () => {
      const ready = Boolean(findSvg());
      setAvailable(ready);
      setDiagram(undefined);
    };
    sync();
    const observer = new MutationObserver(sync);
    if (source.current) observer.observe(source.current, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => { if (diagram) URL.revokeObjectURL(diagram.image); }, [diagram]);
  useEffect(() => {
    const el = viewport.current;
    if (!el || !diagram) return;
    const measure = () => setSize({width: el.clientWidth, height: el.clientHeight});
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => resize.disconnect();
  }, [diagram]);

  function open() {
    if (diagram) return;
    const svg = findSvg();
    const snapshot = svg && captureDiagram(svg);
    if (!snapshot) return;
    setView(initialView);
    setMode('rotate');
    setSelected(-1);
    setDiagram(snapshot);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    setView(start.pan ? { ...start.view, x: start.view.x + dx, y: start.view.y + dy } :
      { ...start.view, pitch: clamp(start.view.pitch - dy * .3, -65, 65),
        yaw: clamp(start.view.yaw + dx * .3, -75, 75) });
  }
  const zoom = (factor: number) => setView(v => ({ ...v, zoom: clamp(v.zoom * factor, .5, 5) }));
  const scale = diagram ? .82 * Math.min(size.width / diagram.width, size.height / diagram.height) : 1;

  return <section className="rm-spatial" aria-label="Diagram views">
    <div className="rm-spatial-modes">
      <button aria-pressed={!diagram} onClick={() => setDiagram(undefined)}>2D diagram</button>
      <button aria-pressed={!!diagram} disabled={!available} onClick={open}>Explore in 3D</button>
    </div>
    <div ref={source} hidden={!!diagram} className="dark rm-diagram-frame">{children}</div>
    {diagram && <>
      <div className="rm-spatial-tools">
        <button aria-pressed={mode === 'rotate'} onClick={() => setMode('rotate')}>Rotate</button>
        <button aria-pressed={mode === 'pan'} onClick={() => setMode('pan')}>Pan</button>
        <button aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button>
        <output>{Math.round(view.zoom * 100)}%</output>
        <button aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
        <button onClick={() => setView(initialView)}>Reset view</button>
        {diagram.points.length > 0 && <select aria-label="Inspect diagram label" value={selected}
          onChange={e => setSelected(Number(e.target.value))}>
          <option value={-1}>Inspect a label…</option>
          {diagram.points.map((p,i) => <option key={i} value={i}>{p.label}</option>)}
        </select>}
      </div>
      <div className="rm-spatial-stage" ref={viewport} tabIndex={0} aria-label="3D diagram. Drag or use arrow keys to rotate or pan."
        onPointerDown={e => {
          if (e.button !== 0 || (e.target as Element).closest('button')) return;
          drag.current = { x:e.clientX, y:e.clientY, pan:mode==='pan' || e.shiftKey, view };
          e.currentTarget.setPointerCapture(e.pointerId);
        }} onPointerMove={move} onLostPointerCapture={() => { drag.current = undefined; }}
        onKeyDown={e => {
          if (e.target !== e.currentTarget || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
          e.preventDefault();
          const x = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
          const y = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
          setView(v => mode === 'pan' ? {...v,x:v.x+x*25,y:v.y+y*25} :
            {...v,yaw:clamp(v.yaw+x*6,-75,75),pitch:clamp(v.pitch-y*6,-65,65)});
        }}>
        <div className="rm-spatial-plane" style={{width:diagram.width*scale,height:diagram.height*scale,
          transform:`translate(-50%,-50%) translate(${view.x}px,${view.y}px) scale(${view.zoom}) rotateX(${view.pitch}deg) rotateY(${view.yaw}deg)`}}>
          <img draggable={false} src={diagram.image} alt="Repository diagram in perspective"/>
          {diagram.faces.map((face,i) => <div key={i} aria-hidden="true" className="rm-spatial-face"
            style={{left:face.x*diagram.width*scale, top:face.y*diagram.height*scale,
              width:face.width*diagram.width*scale, height:face.height*diagram.height*scale,
              backgroundImage:`url("${diagram.image}")`, backgroundSize:`${diagram.width*scale}px ${diagram.height*scale}px`,
              backgroundPosition:`${-face.x*diagram.width*scale}px ${-face.y*diagram.height*scale}px`}}/>)}
          {diagram.points.map((p,i) => <button key={i} tabIndex={-1} title={p.label}
            aria-label={p.label} aria-pressed={selected===i} className="rm-spatial-pin"
            style={{left:`${p.x*100}%`,top:`${p.y*100}%`}} onClick={() => setSelected(i)}/>)}
        </div>
      </div>
      <p className="rm-spatial-detail" aria-live="polite">{diagram.points[selected]?.label ||
        'Drag the diagram to explore. Select a marker to read its label.'}</p>
    </>}
  </section>;
}
