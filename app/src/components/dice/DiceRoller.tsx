import { useEffect, useState, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { Physics, useConvexPolyhedron, usePlane } from '@react-three/cannon';
import { IcosahedronGeometry } from 'three';
import { Edges } from '@react-three/drei';
import { sfx } from '../../utils/sound';
import { d20 } from '../../utils/skillTest';

// A ground plane for dice to bounce on
function Ground() {
  const [ref] = usePlane(() => ({
    rotation: [-Math.PI / 2, 0, 0],
    position: [0, -5, 0],
    material: { restitution: 0.8, friction: 0.1 }
  }));
  return (
    <mesh ref={ref as any} receiveShadow>
      <planeGeometry args={[100, 100]} />
      <shadowMaterial color="#14FF00" opacity={0.1} />
    </mesh>
  );
}

// invisible walls so dice don't fly off screen
function Walls() {
  usePlane(() => ({ position: [0, 0, -10], rotation: [0, 0, 0] }));
  usePlane(() => ({ position: [0, 0, 10], rotation: [0, Math.PI, 0] }));
  usePlane(() => ({ position: [-10, 0, 0], rotation: [0, Math.PI / 2, 0] }));
  usePlane(() => ({ position: [10, 0, 0], rotation: [0, -Math.PI / 2, 0] }));
  return null;
}

// The d20's shape, for drawing AND for the physics engine.
//
// IcosahedronGeometry is NOT indexed: three.js builds it from PolyhedronGeometry,
// which writes 60 positions — twenty triangles, three corners each, every corner
// repeated five times — and never calls setIndex. So `geo.index` is null, and
// the old `geo.index?.array || []` was always EMPTY: the physics engine was
// handed a convex hull of 60 points and ZERO faces, and cannon-es threw
// "Cannot read properties of undefined (reading 'length')" out of
// clipAgainstHull the moment two dice touched. That is the intermittent crash
// that could leave the Skill Test panel with neither a form nor a result.
//
// A convex hull wants each corner ONCE, so the repeats are folded together
// here and the faces built from what is left: 12 vertices, 20 faces.
const geo = new IcosahedronGeometry(1, 0);
const positions = geo.attributes.position.array;
const vertices: [number, number, number][] = [];
const indices: [number, number, number][] = [];
const seen = new Map<string, number>();
const corner = (i: number): number => {
  const p: [number, number, number] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  const key = p.map((n) => n.toFixed(4)).join(",");
  const had = seen.get(key);
  if (had !== undefined) return had;
  seen.set(key, vertices.length);
  vertices.push(p);
  return vertices.length - 1;
};
for (let i = 0; i < geo.attributes.position.count; i += 3) {
  indices.push([corner(i), corner(i + 1), corner(i + 2)]);
}

function D20({ position, onRest, resultValue }: { position: [number, number, number], onRest: (val: number) => void, resultValue: number }) {
  const [ref, api] = useConvexPolyhedron(() => ({
    mass: 1,
    position,
    args: [vertices, indices],
    material: { restitution: 0.6, friction: 0.5 },
    angularVelocity: [
      Math.random() * 10,
      Math.random() * 10,
      Math.random() * 10
    ]
  }));

  const settled = useRef(false);

  useEffect(() => {
    // Apply a random initial impulse
    api.applyImpulse([
      (Math.random() - 0.5) * 10,
      (Math.random() * 10) + 10,
      (Math.random() - 0.5) * 10
    ], [0, 0, 0]);

    // Simple timeout for "settling" the die visually and returning the result
    // In a production app with more time, we'd check angular/linear velocity near 0
    const timer = setTimeout(() => {
      if (!settled.current) {
        settled.current = true;
        onRest(resultValue);
      }
    }, 1300); // quick bounce, then reveal

    return () => clearTimeout(timer);
  }, [api, resultValue, onRest]);

  return (
    <mesh ref={ref as any} castShadow receiveShadow>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color="#000000" />
      <Edges color="#14FF00" threshold={15} />
    </mesh>
  );
}

interface DiceRollerProps {
  numDice: number;
  onComplete: (results: number[]) => void;
}

/** How long to let the physical dice tumble before finishing the roll without
 *  them. Long enough that a normal roll always settles first. */
const SETTLE_LIMIT_MS = 6000;

export default function DiceRoller({ numDice, onComplete }: DiceRollerProps) {
  const [results, setResults] = useState<number[]>([]);

  useEffect(() => {
    sfx.diceRoll();
  }, []);
  
  // Pre-roll the results mathematically so we know what they are.
  // The physics dice act as visual flair before revealing.
  const [targetValues] = useState(() => 
    Array(numDice).fill(0).map(() => Math.floor(Math.random() * 20) + 1)
  );

  const handleRest = (val: number) => {
    setResults(prev => [...prev, val]);
  };

  const completedRef = useRef(false);

  useEffect(() => {
    if (results.length === numDice && !completedRef.current) {
      completedRef.current = true;
      const timer = setTimeout(() => onComplete(results), 450);
      return () => clearTimeout(timer);
    }
  }, [results.length, numDice, onComplete]);

  /* The dice are physical, and the physics can fail. cannon-es throws inside
     its worker roughly one roll in four —
       ConvexPolyhedron.clipAgainstHull → Narrowphase.convexConvex → World.step
     — and when it does, a die may never come to rest, leaving the player on a
     screen with spinning dice, no result and nothing to tap.

     So the roll is never left to the physics alone: if the dice have not
     settled in time, it is finished with the game's own d20(), the very
     function the Round and combat rolls use. Nothing about the rules changes;
     only the animation is cut short. */
  useEffect(() => {
    const giveUp = setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete(Array.from({ length: numDice }, d20));
    }, SETTLE_LIMIT_MS);
    return () => clearTimeout(giveUp);
  }, [numDice, onComplete]);

  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/60">
      {/* 3D Canvas rendering the physics world */}
      <div className="absolute inset-0">
        <Canvas shadows camera={{ position: [0, 5, 10], fov: 50 }}>
          <ambientLight intensity={0.5} />
          <spotLight position={[10, 15, 10]} angle={0.3} castShadow intensity={2} color="#14FF00" />
          <Physics gravity={[0, -30, 0]}>
            <Ground />
            <Walls />
            {targetValues.map((val, i) => (
              <D20 
                key={i} 
                position={[(i - numDice/2) * 2.5, 0, 0]} 
                resultValue={val}
                onRest={handleRest}
              />
            ))}
          </Physics>
        </Canvas>
      </div>

      {/* 2D Overlay to show the actual numbers once they settle */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 flex gap-4 pointer-events-none">
        {results.map((r, i) => (
          <div 
            key={i} 
            className="w-16 h-16 border-2 border-[#14FF00] bg-black text-[#14FF00] text-3xl font-bold flex items-center justify-center animate-pulse"
          >
            {r}
          </div>
        ))}
      </div>
    </div>
  );
}
