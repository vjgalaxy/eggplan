/**
 * Pinta el fondo de berenjenas en un <canvas> fijo detrás de la página. Es solo decoración: no
 * recibe toques ni lo leen los lectores de pantalla. Con «reducir movimiento» activado en el
 * sistema se pinta quieto; con la pestaña oculta el navegador detiene la animación solo.
 */
import { createParticle, keepInside, particleCount, PHYSICS, step, type Particle } from './particles.ts';

export function startBackground(canvas: HTMLCanvasElement, emoji: string): void {
  const context = canvas.getContext('2d');
  if (!context) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const particles: Particle[] = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;

  // El emoji se dibuja una vez en un lienzo aparte y luego solo se copia: mucho más barato.
  const sprite = document.createElement('canvas');
  const size = PHYSICS.maxRadius * 2 * 3;
  sprite.width = sprite.height = size;
  const brush = sprite.getContext('2d');
  if (!brush) return;
  brush.font = `${size * 0.82}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  brush.textAlign = 'center';
  brush.textBaseline = 'middle';
  brush.fillText(emoji, size / 2, size / 2);

  function draw() {
    context!.clearRect(0, 0, width, height);
    for (const p of particles) {
      context!.save();
      context!.translate(p.x, p.y);
      context!.rotate(p.angle);
      // El dibujo del emoji ocupa algo menos que su caja: se amplía para que coincida con el radio.
      context!.drawImage(sprite, -p.r * 1.15, -p.r * 1.15, p.r * 2.3, p.r * 2.3);
      context!.restore();
    }
  }

  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context!.setTransform(ratio, 0, 0, ratio, 0, 0);

    const count = particleCount(width, height);
    particles.length = Math.min(particles.length, count);
    while (particles.length < count) particles.push(createParticle(width, height));
    for (const p of particles) keepInside(p, width, height);
    draw();
  }

  function tick(now: number) {
    // Paso limitado: al volver a la pestaña no dan un salto.
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(particles, width, height, Math.max(0, dt));
    draw();
    frame = requestAnimationFrame(tick);
  }

  function play() {
    cancelAnimationFrame(frame);
    if (reducedMotion.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  resize();
  play();
  window.addEventListener('resize', resize);
  reducedMotion.addEventListener('change', play);
}
