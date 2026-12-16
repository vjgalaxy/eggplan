import { describe, expect, it } from 'vitest';
import { createParticle, particleCount, PHYSICS, step, type Particle } from '../src/components/particles.ts';

/** Aleatorio repetible (mulberry32). */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('fondo de berenjenas', () => {
  it('tras un rato largo siguen dentro de la pantalla, moviéndose y sin desbocarse', () => {
    const random = seeded(7);
    const particles = Array.from({ length: 20 }, () => createParticle(400, 700, random));
    for (let i = 0; i < 60 * 120; i += 1) step(particles, 400, 700, 1 / 60, random);
    for (const p of particles) {
      expect(p.x).toBeGreaterThanOrEqual(p.r);
      expect(p.x).toBeLessThanOrEqual(400 - p.r);
      expect(p.y).toBeGreaterThanOrEqual(p.r);
      expect(p.y).toBeLessThanOrEqual(700 - p.r);
      expect(Math.hypot(p.vx, p.vy)).toBeLessThan(PHYSICS.maxSpeed * 2);
    }
    expect(particles.some((p) => Math.hypot(p.vx, p.vy) > 5)).toBe(true);
  });

  it('dos que chocan de frente rebotan', () => {
    const base = { r: 10, angle: 0, spin: 0, y: 100, vy: 0 };
    const particles: Particle[] = [
      { ...base, x: 91, vx: 16 },
      { ...base, x: 109, vx: -16 },
    ];
    step(particles, 300, 300, 1 / 60, () => 0.5);
    expect(particles[0]!.vx).toBeLessThan(0);
    expect(particles[1]!.vx).toBeGreaterThan(0);
  });

  it('el número se adapta al tamaño de la pantalla, con un mínimo y un máximo', () => {
    expect(particleCount(320, 480)).toBe(8);
    expect(particleCount(1000, 800)).toBe(17);
    expect(particleCount(4000, 2000)).toBe(26);
  });
});
