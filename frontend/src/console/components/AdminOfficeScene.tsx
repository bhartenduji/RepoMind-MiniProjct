import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import { Group, MathUtils, OrthographicCamera, Vector3 } from 'three';
import type { RepositoryItem } from '../types';
import './admin-office-scene.css';

export interface AdminOfficeSceneProps {
  darkMode: boolean;
  repositories: RepositoryItem[];
  selectedId?: string;
  onSelect: (id: string) => void;
  zoom: number;
  resetKey: number;
  focusId?: string | null;
}

type Vec3 = [number, number, number];
const clothes = ['#7260de', '#e9af42', '#2da68b', '#5097cb', '#db7e79', '#696cc0', '#4fa9b2', '#b98155', '#879a5f'];
const skins = ['#d49b74', '#81543d', '#efc7a2', '#bd865a', '#e4af8a'];
const hairs = ['#28252c', '#372820', '#eee4d4', '#66412c'];

function Block({ position, size, color, rotation, transparent, opacity = 1 }: {
  position: Vec3; size: Vec3; color: string; rotation?: Vec3; transparent?: boolean; opacity?: number;
}) {
  return <mesh position={position} rotation={rotation} castShadow={!transparent} receiveShadow>
    <boxGeometry args={size}/><meshStandardMaterial color={color} roughness={0.78} transparent={transparent} opacity={opacity}/>
  </mesh>;
}

function Ball({ position, size, color, scale }: { position: Vec3; size: number; color: string; scale?: Vec3 }) {
  return <mesh position={position} scale={scale} castShadow><sphereGeometry args={[size, 16, 12]}/><meshStandardMaterial color={color} roughness={0.8}/></mesh>;
}

function Plant({ position, scale = 1 }: { position: Vec3; scale?: number }) {
  return <group position={position} scale={scale}>
    <mesh position={[0, 0.18, 0]} castShadow><cylinderGeometry args={[0.23, 0.16, 0.36, 16]}/><meshStandardMaterial color="#f6efe1"/></mesh>
    <mesh position={[0, 0.56, 0]}><cylinderGeometry args={[0.028, 0.035, 0.65, 8]}/><meshStandardMaterial color="#756343"/></mesh>
    <Ball position={[-0.12, 0.72, 0]} size={0.27} color="#4f9e60" scale={[1, 1.2, 0.85]}/>
    <Ball position={[0.13, 0.91, 0.02]} size={0.29} color="#69b66c" scale={[0.85, 1.1, 0.85]}/>
    <Ball position={[0.05, 0.65, 0.18]} size={0.24} color="#3d8653"/>
  </group>;
}

function Avatar({ index, active, reduced }: { index: number; active: boolean; reduced: boolean }) {
  const head = useRef<Group>(null);
  const hands = useRef<Group>(null);
  const skin = skins[index % skins.length];
  useFrame(({ clock }) => {
    if (head.current) head.current.rotation.y = reduced ? 0 : Math.sin(clock.elapsedTime * 0.6 + index) * (active ? 0.1 : 0.035);
    if (hands.current) hands.current.rotation.x = reduced ? 0 : Math.sin(clock.elapsedTime * 2.1 + index * .8) * .075;
  });
  return <group position={[0, 0, -0.61]}>
    <RoundedBox args={[0.56, 0.62, 0.39]} radius={0.15} smoothness={3} position={[0, 1.24, 0]} castShadow><meshStandardMaterial color={clothes[index % clothes.length]}/></RoundedBox>
    <Block position={[-0.16, 0.66, 0.1]} size={[0.2, 0.4, 0.35]} color="#303844"/>
    <Block position={[0.16, 0.66, 0.1]} size={[0.2, 0.4, 0.35]} color="#303844"/>
    <Ball position={[-0.36, 1.19, 0.29]} size={0.12} color={skin}/>
    <Ball position={[0.36, 1.19, 0.29]} size={0.12} color={skin}/>
    <group ref={hands} position={[0, 1.16, 0.2]}>
      <Block position={[-0.34, -0.07, 0.28]} size={[0.16, 0.15, 0.48]} color={clothes[index % clothes.length]} rotation={[.15,0,-.25]}/>
      <Block position={[0.34, -0.07, 0.28]} size={[0.16, 0.15, 0.48]} color={clothes[index % clothes.length]} rotation={[.15,0,.25]}/>
      <Ball position={[-0.34, -0.13, 0.53]} size={0.105} color={skin}/>
      <Ball position={[0.34, -0.13, 0.53]} size={0.105} color={skin}/>
    </group>
    <group ref={head} position={[0, 1.88, 0]}>
      <Ball position={[0, 0, 0]} size={0.37} color={skin} scale={[1, 1.08, 0.91]}/>
      <mesh position={[0, 0.07, -0.035]} castShadow><sphereGeometry args={[0.39, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.57]}/><meshStandardMaterial color={hairs[index % hairs.length]}/></mesh>
      <Ball position={[-0.13, -0.025, 0.322]} size={0.052} color="#2d2527" scale={[0.8, 1.28, 0.55]}/>
      <Ball position={[0.13, -0.025, 0.322]} size={0.052} color="#2d2527" scale={[0.8, 1.28, 0.55]}/>
      <Ball position={[-0.143, -0.009, 0.35]} size={0.015} color="#ffffff"/>
      <Ball position={[0.118, -0.009, 0.35]} size={0.015} color="#ffffff"/>
      <Ball position={[0, -0.11, 0.345]} size={0.038} color={skin}/>
      <Block position={[0, -0.18, 0.3]} size={[0.11, 0.025, 0.02]} color="#794f45"/>
      <mesh position={[0, 0.06, 0]} rotation={[0, 0, 0]}><torusGeometry args={[0.397, 0.039, 8, 24, Math.PI]}/><meshStandardMaterial color="#252831"/></mesh>
      <Ball position={[-0.39, 0, 0]} size={0.12} color="#252831" scale={[0.55, 1.2, 1]}/>
      <Ball position={[0.39, 0, 0]} size={0.12} color="#252831" scale={[0.55, 1.2, 1]}/>
    </group>
  </group>;
}

function Workstation({ repository, index, selected, onSelect, reduced }: {
  repository: RepositoryItem; index: number; selected: boolean; onSelect: (id: string) => void; reduced: boolean;
}) {
  const x = -5.55 + (index % 3) * 2.8;
  const z = -2.35 + Math.floor(index / 3) * 2.65;
  const stateColor = repository.status === 'indexed' ? '#40a989' : repository.status === 'index_failed' ? '#d66a65' : '#e4af48';
  const [hovered, setHovered] = useState(false);
  const activate = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect(repository.id); };
  return <group position={[x, 0, z]} onClick={activate}
    onPointerOver={(event) => { event.stopPropagation(); setHovered(true); }} onPointerOut={() => setHovered(false)}>
    {(selected || hovered) && <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[2.5, 2.28]}/><meshBasicMaterial color={selected ? '#b5d9ce' : '#e8e0cb'} transparent opacity={0.7}/></mesh>}
    <RoundedBox args={[2.05, 0.12, 1.08]} radius={0.04} smoothness={2} position={[0, 1.03, 0.13]} castShadow receiveShadow><meshStandardMaterial color="#fffdf8" roughness={0.7}/></RoundedBox>
    <Block position={[0, 0.58, 0.63]} size={[2.05, 0.87, 0.1]} color={selected ? '#cde2da' : '#f4f2ec'}/>
    <Block position={[-0.94, 0.55, 0.15]} size={[0.12, 0.98, 1.05]} color="#eeede7"/>
    <Block position={[0.94, 0.55, 0.15]} size={[0.12, 0.98, 1.05]} color="#eeede7"/>
    <Block position={[0, 1.12, 0.25]} size={[0.72, 0.04, 0.45]} color="#afb6bc"/>
    <Block position={[0, 1.38, 0.13]} size={[0.74, 0.49, 0.05]} color="#58636c" rotation={[-0.17, 0, 0]}/>
    <Ball position={[0, 1.4, 0.16]} size={0.045} color={selected ? '#81cbb8' : '#b8c0c6'} scale={[1, 1, 0.2]}/>
    <Block position={[-0.76, 1.12, 0.24]} size={[0.25, 0.035, 0.34]} color="#292e3a" rotation={[0, 0.12, 0]}/>
    <mesh position={[0.7, 1.16, 0.4]} castShadow><cylinderGeometry args={[0.075, 0.065, 0.14, 12]}/><meshStandardMaterial color={clothes[index % clothes.length]}/></mesh>
    <Block position={[0, 0.95, -1.02]} size={[0.67, 0.73, 0.13]} color="#383d45"/>
    <Block position={[0, 0.65, -0.67]} size={[0.65, 0.12, 0.7]} color="#383d45"/>
    <Avatar index={index} active={selected} reduced={reduced}/>
    <Plant position={[0.76, 1.1, -0.1]} scale={0.37}/>
    <Html position={[0, 2.64, -0.55]} center zIndexRange={[15, 0]}>
      <button type="button" className={`admin-office-desk-label${selected ? ' is-selected' : ''}`}
        aria-pressed={selected} title={`${repository.name} · ${repository.status} · ${repository.file_count} files`}
        onClick={(event) => { event.stopPropagation(); onSelect(repository.id); }}>
        <i style={{ background: stateColor }}/><span>{repository.name}</span>
      </button>
    </Html>
  </group>;
}

function MeetingArea() {
  return <group position={[5, 0, 2.25]}>
    <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[2.1, 48]}/><meshStandardMaterial color="#f3eee5"/></mesh>
    <mesh position={[0, 0.99, 0]} castShadow receiveShadow><cylinderGeometry args={[1.18, 1.18, 0.12, 40]}/><meshStandardMaterial color="#fffdfa" roughness={0.7}/></mesh>
    <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.16, 0.38, 1, 16]}/><meshStandardMaterial color="#d7d5d0"/></mesh>
    {Array.from({ length: 7 }, (_, i) => {
      const angle = i * Math.PI * 2 / 7;
      return <group key={i} position={[Math.sin(angle) * 1.65, 0, Math.cos(angle) * 1.65]} rotation={[0, angle, 0]}>
        <Block position={[0, 0.55, 0]} size={[0.47, 0.12, 0.48]} color="#303d49"/>
        <Block position={[0, 0.86, 0.21]} size={[0.47, 0.59, 0.1]} color="#303d49"/>
        <Block position={[0, 0.28, 0]} size={[0.07, 0.55, 0.07]} color="#7b8081"/>
      </group>;
    })}
    <Plant position={[0, 1.06, 0]} scale={0.48}/>
    <Block position={[-0.55, 1.08, 0.25]} size={[0.42, 0.04, 0.55]} color="#80b7a7" rotation={[0, 0.45, 0]}/>
    <Block position={[0.55, 1.08, -0.25]} size={[0.42, 0.04, 0.55]} color="#c9a86d" rotation={[0, -0.45, 0]}/>
  </group>;
}

function Office({ repositories, selectedId, focusId, onSelect, zoom, resetKey, reduced, darkMode }: AdminOfficeSceneProps & { reduced: boolean }) {
  const floor = darkMode
    ? ['#44362c', '#47382d', '#4c3c30', '#41342b', '#49392e']
    : ['#cda477', '#d4ad82', '#dfbc92', '#c69a6c', '#d8b489'];
  const { camera, size, invalidate } = useThree();
  const controls = useRef<any>(null);
  const extraRows = Math.max(0, Math.ceil(repositories.length / 3) - 3);
  const tileRows = 11 + Math.ceil(extraRows * 2.65 / 1.03);
  const extension = (tileRows - 11) * 1.03;
  const barSpacing = Math.min(0.65, 6 / Math.max(1, repositories.length));
  const maxSymbols = Math.max(1, ...repositories.map(repo => repo.symbol_count));
  useEffect(() => { controls.current?.reset(); invalidate(); }, [resetKey, invalidate]);
  useFrame((_, delta) => {
    const ortho = camera as OrthographicCamera;
    const focusIndex = repositories.findIndex(repo => repo.id === focusId);
    const desiredTarget = focusIndex < 0 ? new Vector3(0,1.1,extension / 2) : new Vector3((-5.55 + (focusIndex % 3) * 2.8) * .42,1.2,(-2.35 + Math.floor(focusIndex / 3) * 2.65) * .42);
    if (controls.current) {
      const oldTarget = controls.current.target.clone();
      const factor = reduced ? 1 : 1 - Math.exp(-delta * 3.5);
      controls.current.target.lerp(desiredTarget, factor);
      ortho.position.add(controls.current.target.clone().sub(oldTarget));
      controls.current.update();
    }
    const targetZoom = Math.min(size.width / (21.5 + extension * .65), size.height / (14.5 + extension * .82)) * zoom * (focusIndex >= 0 ? 1.3 : 1);
    ortho.zoom = reduced ? targetZoom : MathUtils.damp(ortho.zoom, targetZoom, 3.7, delta);
    ortho.updateProjectionMatrix();
  });
  return <>
    <color attach="background" args={[darkMode ? '#211914' : '#ebe6dc']}/>
    <ambientLight intensity={darkMode ? 0.95 : 1.8}/>
    <hemisphereLight args={darkMode ? ['#e4c6a6', '#332820', 1.2] : ['#fffdf5', '#c8c0b2', 1.8]}/>
    <directionalLight position={[-4, 13, 9]} color={darkMode ? '#f5ede4' : '#ffffff'} intensity={darkMode ? 1.55 : 2.5} castShadow shadow-mapSize={[1024, 1024]}
      shadow-camera-left={-11} shadow-camera-right={11} shadow-camera-top={10} shadow-camera-bottom={-10} shadow-normalBias={0.04}/>
    <Block position={[0, -0.19, extension / 2]} size={[16.4, 0.34, 11.4 + extension]} color={darkMode ? '#423428' : '#b88b61'}/>
    {Array.from({ length: tileRows }, (_, row) => Array.from({ length: 8 }, (_, col) =>
      <Block key={`${row}-${col}`} position={[-7.15 + col * 2.04, 0, -5.15 + row * 1.03]} size={[2.015, 0.05, 1.007]}
        color={floor[(row * 3 + col * 7) % floor.length]}/>
    ))}
    <Block position={[0, 2.5, -5.65]} size={[16.4, 5, 0.16]} color={darkMode ? '#514238' : '#e8e8df'}/>
    <Block position={[-8.1, 2.5, -1.3]} size={[0.16, 5, 8.6]} color={darkMode ? '#55493f' : '#f7f6f1'}/>
    <Block position={[-2.4, 2.5, -5.54]} size={[8.7, 5, 0.08]} color={darkMode ? '#493b30' : '#cbd5c6'}/>
    <Block position={[-2.5, 3.35, -5.44]} size={[6.8, 2.65, 0.18]} color="#292e32"/>
    <Block position={[-2.5, 3.35, -5.33]} size={[6.55, 2.4, 0.04]} color="#20272b"/>
    {repositories.map((repo, index) => {
      const h = 0.25 + (repo.symbol_count / maxSymbols) * 1.37;
      return <Block key={repo.id} position={[-5.25 + index * barSpacing, 2.48 + h / 2, -5.28]} size={[barSpacing * .54, h, 0.045]}
        color={repo.id === selectedId ? '#df956f' : '#d8e6df'}/>;
    })}
    <Html position={[-5.35, 4.2, -5.21]} transform scale={0.35} zIndexRange={[3, 0]}>
      <div className="admin-office-wall-label"><span>REPOSITORY ACTIVITY</span><strong>{repositories.reduce((sum, repo) => sum + repo.symbol_count, 0).toLocaleString()} <small>indexed symbols</small></strong></div>
    </Html>
    <Block position={[-3.3, 0.06, 0.45 + extension / 2]} size={[9.2, 0.045, 8.1 + extension]} color={darkMode ? '#44372e' : '#eeeae2'}/>
    <Plant position={[-7.05, 0.04, 4.65 + extension]} scale={1.4}/><Plant position={[7.13, 0.04, 4.65 + extension]} scale={1.45}/>
    <Plant position={[-6.95, 0.04, -4.6]} scale={1.6}/><Plant position={[2.1, 0.04, -4.5]} scale={1.15}/>
    <Plant position={[7.18, 0.04, -4.6]} scale={1.5}/>
    <group position={[5.05, 0, -3.1]}>
      <Block position={[0, 0.04, 0]} size={[4.3, 0.06, 3.9]} color={darkMode ? '#42372d' : '#ede9e0'}/>
      <Block position={[0, 1.75, 1.8]} size={[4.3, 0.055, 0.055]} color="#505a59"/>
      <Block position={[-2.12, 0.9, 1.8]} size={[0.055, 1.8, 0.055]} color="#505a59"/>
      <Block position={[2.12, 0.9, 1.8]} size={[0.055, 1.8, 0.055]} color="#505a59"/>
      <Block position={[0, 0.9, 1.8]} size={[4.2, 1.7, 0.025]} color="#d4e8e5" transparent opacity={0.16}/>
      <Block position={[0, 1.05, -0.3]} size={[2.65, 0.15, 1.15]} color={darkMode ? '#8b7765' : '#faf9f5'}/>
      <Block position={[-1.1, 0.53, -0.3]} size={[0.15, 1, 1]} color={darkMode ? '#695749' : '#dadbd4'}/>
      <Block position={[1.1, 0.53, -0.3]} size={[0.15, 1, 1]} color={darkMode ? '#695749' : '#dadbd4'}/>
      <Block position={[0, 1.4, -0.2]} size={[0.8, 0.55, 0.07]} color="#4c555a"/>
      <Block position={[0, 3.3, -2.36]} size={[2.4, 1.75, 0.12]} color="#343b40"/>
      {[0, 1, 2].map(i => <Block key={i} position={[-0.55, 3.65 - i * 0.26, -2.28]} size={[0.7 + i * 0.25, 0.035, 0.02]} color={i === 0 ? '#82b7aa' : '#848f91'}/>)}
    </group>
    <MeetingArea/>
    {repositories.map((repo, index) => <Workstation key={repo.id} repository={repo} index={index} selected={repo.id === selectedId} onSelect={onSelect} reduced={reduced}/>)}
    <OrbitControls ref={controls} makeDefault target={[0, 1.1, 0]} enablePan={false} enableZoom={false}
      minPolarAngle={0.58} maxPolarAngle={1.15} minAzimuthAngle={-0.5} maxAzimuthAngle={0.7}
      enableDamping={!reduced} dampingFactor={0.08}/>
  </>;
}

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function AdminOfficeScene(props: AdminOfficeSceneProps) {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const fallback = <div className="admin-office-fallback"><p>Office view is unavailable on this device. Select a repository below.</p>
    {props.repositories.map(repo => <button key={repo.id} onClick={() => props.onSelect(repo.id)}>{repo.name}</button>)}</div>;
  return <div className="admin-office-canvas" aria-label="Interactive repository office">
    <SceneBoundary fallback={fallback}>
      <Canvas orthographic camera={{ position: [8.5, 12.5, 18], zoom: 30, near: 0.1, far: Math.max(100, props.repositories.length * 3) }} shadows
        dpr={[1, 1.5]} gl={{ antialias: true, alpha: false }} fallback={fallback}>
        <Office {...props} reduced={reduced}/>
      </Canvas>
    </SceneBoundary>
  </div>;
}
