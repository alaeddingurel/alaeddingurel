import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Agent, Sprite } from "../api/types";
import { drawCharacter, drawStation, STATION_H, STATION_W, type SpriteState } from "./sprites";

// One shared animation clock for every sprite on the page.
let frame = 0;
const subs = new Set<() => void>();
let timer: number | undefined;
function subscribe(fn: () => void) {
  subs.add(fn);
  if (!timer) {
    timer = window.setInterval(() => {
      frame++;
      subs.forEach((f) => f());
    }, 220);
  }
  return () => {
    subs.delete(fn);
    if (!subs.size) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}
export const useFrame = (animated = true) => useSyncExternalStore(animated ? subscribe : () => () => {}, () => (animated ? frame : 0));

interface CanvasProps {
  width: number;
  height: number;
  scale?: number;
  draw: (ctx: CanvasRenderingContext2D, frame: number) => void;
  animated?: boolean;
  className?: string;
  title?: string;
}

export function PixelCanvas({ width, height, scale = 3, draw, animated = true, className, title }: CanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const f = useFrame(animated);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    draw(ctx, f);
  });
  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className={`pixel-canvas ${className ?? ""}`}
      style={{ width: width * scale, height: height * scale }}
      title={title}
      aria-label={title}
    />
  );
}

export function AgentSprite({ sprite, state = "idle", scale = 3, title }: { sprite: Sprite; state?: SpriteState; scale?: number; title?: string }) {
  return <PixelCanvas width={16} height={20} scale={scale} title={title} animated={state !== "off"}
    draw={(ctx, f) => drawCharacter(ctx, sprite, state, f)} />;
}

export function AgentAvatar({ agent, state = "idle", size = 40 }: { agent?: Agent; state?: SpriteState; size?: number }) {
  if (!agent) return <span className="avatar-fallback" style={{ width: size, height: size }}>?</span>;
  return (
    <span className="agent-avatar" style={{ width: size, height: size, background: `${agent.color}22`, borderColor: `${agent.color}55` }}>
      <AgentSprite sprite={agent.sprite} state={state} scale={Math.max(1, Math.floor(size / 20))} title={agent.name} />
    </span>
  );
}

export function Station({ agent, state, scale = 4 }: { agent: Agent; state: SpriteState; scale?: number }) {
  return <PixelCanvas width={STATION_W} height={STATION_H} scale={scale} draw={(ctx, f) => drawStation(ctx, agent.sprite, agent.color, state, f)} />;
}
