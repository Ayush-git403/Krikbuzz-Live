import { useEffect, useRef } from 'react';

type Spark = { x: number; y: number; vx: number; vy: number; life: number; hue: number };

export default function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext('2d')!;
    const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
    resize();
    addEventListener('resize', resize);
    let sparks: Spark[] = [], frame = 0, lastBurst = 0;
    const burst = () => {
      const x = 40 + Math.random() * (canvas.width - 80), y = 40 + Math.random() * canvas.height * 0.5;
      const hue = Math.random() * 360;
      for (let i = 0; i < 80; i++) {
        const angle = Math.random() * Math.PI * 2, speed = 1 + Math.random() * 4;
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, hue });
      }
    };
    const tick = (now: number) => {
      if (now - lastBurst > 450) { burst(); lastBurst = now; }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      sparks = sparks.filter(s => s.life > 0);
      for (const s of sparks) {
        s.x += s.vx; s.y += s.vy; s.vy += 0.04; s.life -= 0.012;
        ctx.fillStyle = `hsla(${s.hue}, 100%, 60%, ${s.life})`;
        ctx.fillRect(s.x, s.y, 3, 3);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} className="fireworks" aria-hidden="true" />;
}
