import React from 'react';

type Attributes = React.HTMLAttributes<HTMLDivElement>;
export function GlassCard({ className = '', ...props }: Attributes) {
  return <div className={`rm-card ${className}`} {...props} />;
}
export function Chip({ children, live = false }: React.PropsWithChildren<{live?: boolean}>) {
  return <span className="rm-chip">{live && <i className="rm-dot" />}{children}</span>;
}
export function PillButton({ className = '', secondary, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return <button type="button" onPointerMove={event=>{
    if(event.pointerType!=='mouse'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const button=event.currentTarget, rect=button.getBoundingClientRect();
    button.style.setProperty('--press-x',((event.clientX-rect.left)/rect.width-.5)*5+'px');
    button.style.setProperty('--press-y',((event.clientY-rect.top)/rect.height-.5)*4+'px');
  }} onPointerLeave={event=>{
    event.currentTarget.style.removeProperty('--press-x');
    event.currentTarget.style.removeProperty('--press-y');
  }} className={`rm-button ${secondary ? 'secondary' : ''} ${className}`} {...props} />;
}
export function StatCard({ label, value, samples = [], bars = false }: {label: string; value: React.ReactNode; samples?: number[]; bars?: boolean}) {
  const [display,setDisplay]=React.useState<number>();
  React.useEffect(()=>{
    if(typeof value!=='number'||matchMedia('(prefers-reduced-motion: reduce)').matches){setDisplay(undefined);return}
    const start=performance.now();let frame=0;
    const tick=(now:number)=>{const t=Math.min(1,(now-start)/420);setDisplay(Math.round(value*(1-(1-t)**3)));if(t<1) frame=requestAnimationFrame(tick)};
    frame=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(frame);
  },[value]);
  const peak = Math.max(1, ...samples);
  const points = samples.map((n,i) => `${100*i/Math.max(1,samples.length-1)},${26-24*n/peak}`).join(' ');
  return <GlassCard className="rm-stat">
    <span>{label}</span>
    <strong>{typeof value === 'number' ? (display ?? value).toLocaleString() : value}</strong>
    {samples.length > 1 && <svg aria-hidden="true" viewBox="0 0 100 28">
      {bars ? samples.map((n,i) => {
        const step = 100 / samples.length;
        const height = 24 * n / peak;
        return <rect key={i} x={step*(i+.2)} y={26-height} width={step*.6} height={height} rx="1.3" fill="currentColor"/>;
      }) : <>
        <polygon points={`0,28 ${points} 100,28`} fill="currentColor" opacity=".12"/>
        <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={points}/>
      </>}
    </svg>}
  </GlassCard>;
}
export function ProgressPill({label, value}: {label:string;value?:number}) {
  return <label className="rm-progress">{label}<progress aria-label={label} max={100} value={value} /></label>;
}
export function Toast({children, error}: React.PropsWithChildren<{error?:boolean}>) {
  return <div className="rm-toast" role={error ? 'alert' : 'status'}>{children}</div>;
}
export function Skeleton(){return <div className="rm-skeleton" role="status" aria-label="Loading" />;}
export function EmptyState({children}:React.PropsWithChildren){return <p className="rm-empty">{children}</p>;}
export function KbdHint({children}:React.PropsWithChildren){return <kbd className="rm-key">{children}</kbd>;}
export function Tooltip({label, children}:React.PropsWithChildren<{label:string}>){return <span className="rm-tooltip">{children}<span role="tooltip">{label}</span></span>;}
