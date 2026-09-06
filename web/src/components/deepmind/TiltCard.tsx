import React, { useCallback, useRef, useState } from "react";

import { cn } from "@/lib/utils";

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  /** Max tilt in degrees */
  intensity?: number;
}

/** A card that tilts in 3D toward the cursor with a moving glow spotlight. */
export function TiltCard({ children, className, onClick, intensity = 7 }: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);

  const handleMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rx = (0.5 - py) * intensity;
      const ry = (px - 0.5) * intensity;
      setStyle({
        transform: `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`,
      });
      setSpot({ x: px * 100, y: py * 100 });
    },
    [intensity],
  );

  const handleLeave = useCallback(() => {
    setStyle({ transform: "perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0px)" });
    setSpot(null);
  }, []);

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={onClick}
      style={{ ...style, transition: "transform 0.12s ease-out" }}
      className={cn("relative will-change-transform", onClick && "cursor-pointer", className)}
    >
      {spot && (
        <div
          className="pointer-events-none absolute inset-0 z-10 rounded-[inherit]"
          style={{
            background: `radial-gradient(280px circle at ${spot.x}% ${spot.y}%, hsl(187 100% 55% / 0.10), transparent 65%)`,
          }}
        />
      )}
      {children}
    </div>
  );
}
