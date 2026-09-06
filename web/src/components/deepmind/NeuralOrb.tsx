import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

/** True when the browser/machine can actually create a WebGL context (VMs and some remote desktops cannot). */
function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

interface NeuralOrbProps {
  /** Rotation speed multiplier — raise while the AI is "thinking" */
  speed?: number;
  className?: string;
}

function makeSpherePoints(count: number, radius: number, jitter: number): Float32Array {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = radius + (Math.random() - 0.5) * jitter;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  return positions;
}

function makeStarPoints(count: number, spread: number): Float32Array {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 2] = -2 - Math.random() * 6;
  }
  return positions;
}

function OrbCore({ speed = 1 }: { speed?: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const outerRef = useRef<THREE.Points>(null);
  const innerRef = useRef<THREE.Points>(null);

  const outerPositions = useMemo(() => makeSpherePoints(2600, 1.05, 0.12), []);
  const innerPositions = useMemo(() => makeSpherePoints(1400, 0.72, 0.3), []);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (group) {
      group.rotation.y += delta * 0.18 * speed;
      group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, state.pointer.y * 0.35, 0.04);
      group.rotation.z = THREE.MathUtils.lerp(group.rotation.z, -state.pointer.x * 0.2, 0.04);
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 1.4) * 0.03;
      group.scale.setScalar(pulse);
    }
    if (innerRef.current) {
      innerRef.current.rotation.y -= delta * 0.3 * speed;
    }
  });

  return (
    <group ref={groupRef}>
      <points ref={outerRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[outerPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.016}
          color="#22d3ee"
          transparent
          opacity={0.9}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={innerRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[innerPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.02}
          color="#8b5cf6"
          transparent
          opacity={0.8}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <mesh>
        <sphereGeometry args={[0.34, 32, 32]} />
        <meshBasicMaterial color="#67e8f9" transparent opacity={0.16} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

function Starfield() {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => makeStarPoints(500, 14), []);

  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.z += delta * 0.008;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.02}
        color="#7dd3fc"
        transparent
        opacity={0.35}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/** Pure-CSS fallback orb for machines without WebGL (VMs, remote desktops, old GPUs). */
function CssOrb() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="relative h-40 w-40">
        <div className="absolute inset-0 animate-pulse rounded-full bg-gradient-to-br from-cyan-400 to-violet-500 opacity-90 blur-[2px]" />
        <div className="absolute -inset-6 rounded-full bg-cyan-400/20 blur-2xl" />
        <div className="absolute inset-4 rounded-full bg-gradient-to-tl from-violet-500/60 to-transparent" />
      </div>
    </div>
  );
}

/** The living 3D "neural core" — GPU particle orb that reacts to the cursor. Falls back to CSS when WebGL is unavailable. */
export function NeuralOrb({ speed = 1, className }: NeuralOrbProps) {
  const hasWebgl = useMemo(() => webglAvailable(), []);
  if (!hasWebgl) {
    return (
      <div className={className}>
        <CssOrb />
      </div>
    );
  }
  return (
    <div className={className}>
      <Canvas
        camera={{ position: [0, 0, 3], fov: 50 }}
        dpr={[1, 2]}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
      >
        <Starfield />
        <OrbCore speed={speed} />
      </Canvas>
    </div>
  );
}
