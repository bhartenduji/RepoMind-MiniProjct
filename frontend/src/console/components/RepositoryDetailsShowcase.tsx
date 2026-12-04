import { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { Group } from 'three';
import { Boxes, Code2, Network } from 'lucide-react';
import './repository-showcase.css';

export type RepositoryDetailTab = 'files' | 'architecture' | 'interfaces' | 'languages' | 'errors';

interface Props {
  name: string;
  branch?: string;
  status: string;
  files: number;
  symbols: number;
  modules: number;
  endpoints: number;
  tables: number;
  activeTab: RepositoryDetailTab;
  onOpen: (tab: RepositoryDetailTab) => void;
}

const cards: Array<{title: string; kicker: string; tab: RepositoryDetailTab; color: string; icon: typeof Code2}> = [
  {title: 'Codebase', kicker: 'FILES & SYMBOLS', tab: 'files', color: '#c9a678', icon: Code2},
  {title: 'Architecture', kicker: 'MODULES & GRAPH', tab: 'architecture', color: '#9a8f68', icon: Network},
  {title: 'Interfaces', kicker: 'API & DATA', tab: 'interfaces', color: '#a97956', icon: Boxes},
];

function Book({index, title, kicker, color, active, onOpen}: {
  index: number; title: string; kicker: string; color: string; active: boolean; onOpen: () => void;
}) {
  const group = useRef<Group>(null);
  const [hovered, setHovered] = useState(false);
  useFrame((state, delta) => {
    if (!group.current) return;
    const targetY = hovered || active ? 0 : index === 0 ? 0.24 : -0.24;
    group.current.rotation.y += (targetY - group.current.rotation.y) * Math.min(1, delta * 5);
    group.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.7 + index) * 0.025;
    group.current.position.y = Math.sin(state.clock.elapsedTime * 0.8 + index * 1.4) * 0.045;
    const targetScale = hovered || active ? 1.06 : 1;
    const factor = Math.min(1, delta * 6);
    group.current.scale.x += (targetScale - group.current.scale.x) * factor;
    group.current.scale.y += (targetScale - group.current.scale.y) * factor;
    group.current.scale.z += (targetScale - group.current.scale.z) * factor;
  });
  const x = (index - 1) * 2.15;
  const z = index === 1 ? 0.25 : -0.2;
  return <group ref={group} position={[x, -0.03, z]} rotation={[0, index === 0 ? 0.32 : index === 2 ? -0.32 : 0, index === 0 ? -0.045 : index === 2 ? 0.045 : 0]}>
    <mesh castShadow receiveShadow onClick={onOpen} onPointerOver={(event) => { event.stopPropagation(); setHovered(true); }} onPointerOut={() => setHovered(false)}>
      <boxGeometry args={[1.72, 2.42, 0.22]} />
      <meshStandardMaterial color="#3b3022" roughness={0.78} />
    </mesh>
    <mesh position={[0, 0, 0.116]} onClick={onOpen}>
      <planeGeometry args={[1.58, 2.27]} />
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
    <mesh position={[-0.835, 0, 0.005]}>
      <boxGeometry args={[0.055, 2.32, 0.215]} />
      <meshStandardMaterial color="#6d5234" roughness={0.85} />
    </mesh>
    <Html transform position={[0, 0, 0.125]} center distanceFactor={6.1} style={{pointerEvents:'none'}}>
      <div className={`repo-book-face ${active ? 'active' : ''}`}>
        <span className="repo-book-rule" />
        <span className="repo-book-kicker">{kicker}</span>
        <strong>{title}</strong>
        <span className="repo-book-rule" />
        <span className="repo-book-emblem">✳</span>
      </div>
    </Html>
  </group>;
}

export function RepositoryDetailsShowcase(props: Props) {
  return <section className="repo-showcase" aria-label="Interactive repository details">
    <div className="repo-showcase-copy">
      <div className="repo-showcase-eyebrow">REPOSITORY FIELD GUIDE · {props.status.toUpperCase()}</div>
      <h2>{props.name}</h2>
      <p>{props.branch ? `Branch ${props.branch}` : 'Repository'} · {props.files.toLocaleString()} files · {props.symbols.toLocaleString()} symbols</p>
      <div className="repo-showcase-stats"><span>{props.modules} modules</span><span>{props.endpoints} API routes</span><span>{props.tables} data tables</span></div>
    </div>
    <div className="repo-showcase-stage">
      <Canvas camera={{position:[0,0,7.8], fov:38}} dpr={[1,1.5]} shadows gl={{alpha:true, antialias:true}}>
        <ambientLight intensity={1.8}/>
        <directionalLight position={[-4,5,7]} intensity={3.2} castShadow/>
        <pointLight position={[4,1,3]} intensity={1.2} color="#d7b783"/>
        {cards.map((card,index) => <Book key={card.title} index={index} title={card.title} kicker={card.kicker} color={card.color} active={props.activeTab===card.tab} onOpen={() => props.onOpen(card.tab)}/>)}
      </Canvas>
    </div>
    <div className="repo-showcase-actions">
      {cards.map(({title,kicker,tab,icon:Icon}) => <button key={tab} onClick={() => props.onOpen(tab)}><Icon size={15}/><span>{title}</span><small>{kicker}</small></button>)}
    </div>
  </section>;
}
