import React, { useRef, useMemo, useState, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sphere, Stars } from '@react-three/drei';
import * as THREE from 'three';

// Component Error Boundary for Bulletproof WebGL Safety
export class WebGLErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback?: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback?: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any) {
    console.warn('WebGL Rendering Error caught by Boundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || <HolographicCSSFallback />;
    }
    return this.props.children;
  }
}

// ---------------------------------------------------------------------------
// 3D SCENE: THE GREATEST CODE INTELLIGENCE NEURAL CRYSTAL
// ---------------------------------------------------------------------------
function GreatestNeuralGraph() {
  const mainGroup = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ring3Ref = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const coreOuterRef = useRef<THREE.Mesh>(null);

  // 4 Primary Subsystem Hubs + Satellite AST Symbols
  const hubs = useMemo(
    () => [
      { name: 'Gateway', pos: [1.8, 1.1, 0.4] as [number, number, number], color: '#21AFA0', size: 0.28 },
      { name: 'CoreEngine', pos: [-1.9, 0.9, -0.3] as [number, number, number], color: '#0E8F84', size: 0.28 },
      { name: 'Storage', pos: [1.2, -1.6, -0.5] as [number, number, number], color: '#2DD4BF', size: 0.26 },
      { name: 'Sandbox', pos: [-1.4, -1.5, 0.6] as [number, number, number], color: '#34D399', size: 0.26 },
    ],
    []
  );

  // High-precision satellite AST nodes
  const satellites = useMemo(() => {
    return [
      // Gateway Satellites
      { pos: [2.5, 1.6, 0.8] as [number, number, number], size: 0.12, color: '#21AFA0' },
      { pos: [2.4, 0.4, -0.2] as [number, number, number], size: 0.11, color: '#21AFA0' },
      { pos: [1.2, 1.8, 0.9] as [number, number, number], size: 0.11, color: '#7DD3FC' },
      // CoreEngine Satellites
      { pos: [-2.6, 1.5, -0.6] as [number, number, number], size: 0.12, color: '#0E8F84' },
      { pos: [-2.5, 0.1, 0.5] as [number, number, number], size: 0.11, color: '#A5B4FC' },
      { pos: [-1.3, 1.7, -0.8] as [number, number, number], size: 0.11, color: '#0E8F84' },
      // Storage Satellites
      { pos: [2.0, -2.1, -0.2] as [number, number, number], size: 0.12, color: '#2DD4BF' },
      { pos: [0.6, -2.3, 0.4] as [number, number, number], size: 0.11, color: '#BFEDE6' },
      // Sandbox Satellites
      { pos: [-2.1, -2.0, 0.9] as [number, number, number], size: 0.12, color: '#34D399' },
      { pos: [-0.7, -2.1, -0.3] as [number, number, number], size: 0.11, color: '#6EE7B7' },
    ];
  }, []);

  // Pre-allocated Line Geometry for Clean Energy Conduits
  const lineGeometry = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const center = new THREE.Vector3(0, 0, 0);

    // Conduits from center to 4 Hubs
    hubs.forEach((h) => {
      points.push(center);
      points.push(new THREE.Vector3(...h.pos));
    });

    // Conduits between sequential hubs
    for (let i = 0; i < hubs.length; i++) {
      const next = hubs[(i + 1) % hubs.length];
      points.push(new THREE.Vector3(...hubs[i].pos));
      points.push(new THREE.Vector3(...next.pos));
    }

    // Connect satellites to nearest hub
    satellites.forEach((sat) => {
      let nearest = hubs[0];
      let minDist = Infinity;
      const sPos = new THREE.Vector3(...sat.pos);
      hubs.forEach((h) => {
        const d = sPos.distanceTo(new THREE.Vector3(...h.pos));
        if (d < minDist) {
          minDist = d;
          nearest = h;
        }
      });
      points.push(new THREE.Vector3(...nearest.pos));
      points.push(sPos);
    });

    const geom = new THREE.BufferGeometry().setFromPoints(points);
    return geom;
  }, [hubs, satellites]);

  useEffect(()=>()=>lineGeometry.dispose(),[lineGeometry]);

  // Frame Loop: Smooth cinematic rotation and breathing crystal core
  useFrame(({ clock, pointer, camera }) => {
    camera.position.z = 5.8 - Math.min(1, window.scrollY / Math.max(1, window.innerHeight));
    const t = clock.getElapsedTime();

    if (mainGroup.current) {
      // Fluid inertial mouse parallax
      mainGroup.current.rotation.y = t * 0.12 + pointer.x * 0.35;
      mainGroup.current.rotation.x = Math.sin(t * 0.25) * 0.1 - pointer.y * 0.25;
    }

    // Thin Gyroscopic Rings
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z = t * 0.15;
      ring1Ref.current.rotation.x = Math.PI / 3 + Math.sin(t * 0.1) * 0.05;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.y = -t * 0.2;
      ring2Ref.current.rotation.z = Math.PI / 4;
    }
    if (ring3Ref.current) {
      ring3Ref.current.rotation.x = -t * 0.18;
      ring3Ref.current.rotation.y = Math.PI / 6;
    }

    // Pulsing Crystal Core
    if (coreRef.current && coreOuterRef.current) {
      const pulse = 1 + Math.sin(t * 2.2) * 0.06;
      coreRef.current.scale.set(pulse, pulse, pulse);
      coreRef.current.rotation.y = t * 0.35;
      coreRef.current.rotation.z = t * 0.2;

      coreOuterRef.current.rotation.y = coreRef.current.rotation.y;
      coreOuterRef.current.rotation.z = coreRef.current.rotation.z;
    }
  });

  return (
    <>
      {/* Dynamic Lighting */}
      <ambientLight intensity={0.65} />
      <pointLight position={[0, 0, 0]} color="#21AFA0" intensity={2.8} distance={8} />
      <pointLight position={[4, 3, 3]} color="#0E8F84" intensity={1.5} />
      <pointLight position={[-4, -3, -3]} color="#BFEDE6" intensity={1.2} />

      <group ref={mainGroup}>
        {/* =========================================================================
            CENTRAL QUANTUM NEXUS CORE (Layered Glass & Crystal)
            ========================================================================= */}
        {/* Inner Emissive Star Core */}
        <mesh ref={coreRef} position={[0, 0, 0]}>
          <boxGeometry args={[1.1,1.1,1.1]} />
          <meshStandardMaterial
            color="#21AFA0"
            emissive="#008779" transparent opacity={0.72}
            emissiveIntensity={1.4}
            roughness={0.1}
            metalness={0.8}
          />
        </mesh>

        {/* Outer Faceted Holographic Shield */}
        <mesh ref={coreOuterRef} position={[0, 0, 0]}>
          <boxGeometry args={[1.32,1.32,1.32]} />
          <meshStandardMaterial
            color="#0E8F84"
            emissive="#21AFA0"
            emissiveIntensity={0.3}
            roughness={0.05}
            metalness={0.9}
            wireframe={true}
            transparent={true}
            opacity={0.6}
          />
        </mesh>

        {/* =========================================================================
            PRIMARY 4-TIER SUBSYSTEM HUBS
            ========================================================================= */}
        {hubs.map((hub, idx) => (
          <Float key={idx} speed={1.8} rotationIntensity={0.6} floatIntensity={0.5}>
            <mesh position={hub.pos}>
              <sphereGeometry args={[hub.size, 24, 24]} />
              <meshStandardMaterial
                color={hub.color}
                emissive={hub.color}
                emissiveIntensity={0.85}
                roughness={0.15}
                metalness={0.85}
              />
            </mesh>
            {/* Halo Glow Ring around each Hub */}
            <mesh position={hub.pos}>
              <ringGeometry args={[hub.size * 1.3, hub.size * 1.45, 32]} />
              <meshBasicMaterial color={hub.color} transparent opacity={0.4} side={THREE.DoubleSide} />
            </mesh>
          </Float>
        ))}

        {/* =========================================================================
            SATELLITE AST SYMBOL NODES
            ========================================================================= */}
        {satellites.map((sat, idx) => (
          <Float key={idx} speed={1.4} rotationIntensity={0.8} floatIntensity={0.6}>
            <mesh position={sat.pos}>
              <octahedronGeometry args={[sat.size, 0]} />
              <meshStandardMaterial
                color={sat.color}
                emissive={sat.color}
                emissiveIntensity={0.7}
                roughness={0.2}
                metalness={0.8}
              />
            </mesh>
          </Float>
        ))}

        {/* =========================================================================
            CLEAN LASER CONDUITS (Pre-allocated Buffer Geometry)
            ========================================================================= */}
        <lineSegments geometry={lineGeometry}>
          <lineBasicMaterial color="#0e8f84" transparent opacity={0.5}/>
        </lineSegments>

        {/* =========================================================================
            SLEEK SCI-FI GYROSCOPIC QUANTUM RINGS
            ========================================================================= */}
        <mesh ref={ring1Ref}>
          <torusGeometry args={[3.1, 0.012, 16, 120]} />
          <meshBasicMaterial color="#21AFA0" transparent opacity={0.3} />
        </mesh>

        <mesh ref={ring2Ref}>
          <torusGeometry args={[2.7, 0.01, 16, 120]} />
          <meshBasicMaterial color="#2DD4BF" transparent opacity={0.25} />
        </mesh>

        <mesh ref={ring3Ref}>
          <torusGeometry args={[2.3, 0.01, 16, 120]} />
          <meshBasicMaterial color="#34D399" transparent opacity={0.25} />
        </mesh>
      </group>

      {/* Volumetric Micro-Particle Dust */}
      <Stars radius={30} depth={20} count={600} factor={3.5} saturation={0.8} fade speed={1.0} />
    </>
  );
}

// ---------------------------------------------------------------------------
// PURE CSS / SVG HOLOGRAPHIC FALLBACK (ZERO BLACK SCREENS GUARANTEED)
// ---------------------------------------------------------------------------
export const HolographicCSSFallback: React.FC = () => {
  return (
    <div className="relative w-full h-full min-h-[400px] flex items-center justify-center overflow-hidden">
      {/* Ambient Pulsing Glow Rings */}
      <div className="absolute w-72 h-72 rounded-full border border-cyan-500/25 animate-ping opacity-30" />
      <div className="absolute w-88 h-88 rounded-full border border-indigo-500/30 animate-spin-slow" />
      <div className="absolute w-64 h-64 rounded-full border-2 border-dashed border-cyan-400/30 animate-spin-slow" />
      <div className="absolute w-48 h-48 rounded-full bg-cyan-500/10 blur-2xl animate-pulse" />

      {/* Central SVG Quantum Nexus */}
      <svg className="w-56 h-56 relative z-10 drop-shadow-[0_0_30px_rgba(56,189,248,0.5)]" viewBox="0 0 100 100">
        <polygon
          points="50,15 82,32 82,68 50,85 18,68 18,32"
          fill="none"
          stroke="#21AFA0"
          strokeWidth="1.5"
          className="animate-pulse"
        />
        <polygon
          points="50,25 72,38 72,62 50,75 28,62 28,38"
          fill="rgba(79, 70, 229, 0.2)"
          stroke="#0E8F84"
          strokeWidth="1"
        />
        <circle cx="50" cy="50" r="12" fill="#21AFA0" className="animate-ping opacity-60" />
        <circle cx="50" cy="50" r="8" fill="#FFFFFF" />
        {/* Tier Nodes */}
        <circle cx="82" cy="32" r="5" fill="#21AFA0" />
        <circle cx="18" cy="32" r="5" fill="#0E8F84" />
        <circle cx="82" cy="68" r="5" fill="#2DD4BF" />
        <circle cx="18" cy="68" r="5" fill="#34D399" />
      </svg>

      <div className="absolute bottom-6 font-mono text-[11px] text-cyan-300/80 bg-slate-900/80 px-4 py-1.5 rounded-full border border-cyan-500/30">
        ⚡ Repository architecture
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// EXPORTED COMPONENT WITH BULLETPROOF FALLBACK & CLEAN LAYOUT
// ---------------------------------------------------------------------------
export const CrystallineGraph3D: React.FC = () => {
  const [mounted, setMounted] = useState(false);
  const [webglSupported, setWebglSupported] = useState(true);

  useEffect(() => {
    setMounted(true);
    // Check if WebGL is available in browser (e.g. Opera GX)
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      if (!gl) {
        setWebglSupported(false);
      }
    } catch {
      setWebglSupported(false);
    }
  }, []);

  if (!mounted) {
    return <HolographicCSSFallback />;
  }

  if (!webglSupported) {
    return <HolographicCSSFallback />;
  }

  return (
    <WebGLErrorBoundary fallback={<HolographicCSSFallback />}>
      <div className="w-full h-full min-h-[420px] lg:min-h-[500px] relative select-none">
        <Canvas
          camera={{ position: [0, 0, 5.8], fov: 46 }}
          dpr={[1, 1.5]}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
          }}
          fallback={<HolographicCSSFallback />}
        >
          <GreatestNeuralGraph />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
};

export default CrystallineGraph3D;
