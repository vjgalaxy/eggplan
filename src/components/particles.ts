/**
 * Física del fondo de berenjenas. Sin DOM (se prueba en tests): cada partícula deriva con empujones
 * aleatorios, recibe de vez en cuando un golpe, rebota en los bordes y choca con las demás.
 * Unidades: píxeles y segundos.
 */
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radio: tamaño en pantalla y masa en los choques. */
  r: number;
  angle: number;
  /** Velocidad de giro (rad/s). */
  spin: number;
}

export const PHYSICS = {
  minRadius: 9,
  maxRadius: 22,
  /** Velocidad a la que tienden a volver. */
  cruise: 16,
  maxSpeed: 90,
  /** Intensidad de los empujones continuos. */
  jitter: 34,
  /** Golpes sueltos por partícula y segundo, y su fuerza. */
  kicksPerSecond: 0.06,
  kick: 60,
  /** Rebote: 1 = sin pérdida de energía. */
  restitution: 0.92,
  maxSpin: 1.2,
} as const;

type Random = () => number;

/** Cuántas berenjenas caben en la pantalla sin recargarla. */
export function particleCount(width: number, height: number): number {
  return Math.min(26, Math.max(8, Math.round((width * height) / 48_000)));
}

export function createParticle(width: number, height: number, random: Random = Math.random): Particle {
  const r = PHYSICS.minRadius + random() * (PHYSICS.maxRadius - PHYSICS.minRadius);
  const direction = random() * Math.PI * 2;
  const speed = PHYSICS.cruise * (0.5 + random());
  return {
    x: r + random() * Math.max(0, width - 2 * r),
    y: r + random() * Math.max(0, height - 2 * r),
    vx: Math.cos(direction) * speed,
    vy: Math.sin(direction) * speed,
    r,
    angle: random() * Math.PI * 2,
    spin: (random() - 0.5) * PHYSICS.maxSpin,
  };
}

/** Avanza la simulación `dt` segundos (modifica las partículas). */
export function step(particles: Particle[], width: number, height: number, dt: number, random: Random = Math.random): void {
  for (const p of particles) {
    p.vx += (random() - 0.5) * PHYSICS.jitter * dt;
    p.vy += (random() - 0.5) * PHYSICS.jitter * dt;
    if (random() < PHYSICS.kicksPerSecond * dt) {
      const direction = random() * Math.PI * 2;
      p.vx += Math.cos(direction) * PHYSICS.kick;
      p.vy += Math.sin(direction) * PHYSICS.kick;
      p.spin = (random() - 0.5) * PHYSICS.maxSpin * 3;
    }

    // Rozamiento: tras un golpe se calma poco a poco; si casi se para, recupera impulso.
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 0) {
      const target = speed + (PHYSICS.cruise - speed) * Math.min(1, dt * 0.6);
      const scale = Math.min(target, PHYSICS.maxSpeed) / speed;
      p.vx *= scale;
      p.vy *= scale;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
  }

  collide(particles);
  for (const p of particles) keepInside(p, width, height);
}

/** Choques elásticos entre parejas; la masa crece con el área. */
function collide(particles: Particle[]): void {
  for (let i = 0; i < particles.length; i += 1) {
    const a = particles[i] as Particle;
    for (let j = i + 1; j < particles.length; j += 1) {
      const b = particles[j] as Particle;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      const overlap = a.r + b.r - distance;
      if (overlap <= 0 || distance === 0) continue;

      const nx = dx / distance;
      const ny = dy / distance;
      const ma = a.r * a.r;
      const mb = b.r * b.r;
      // Se separan (la más ligera se mueve más) y, si se acercaban, intercambian impulso.
      a.x -= nx * overlap * (mb / (ma + mb));
      a.y -= ny * overlap * (mb / (ma + mb));
      b.x += nx * overlap * (ma / (ma + mb));
      b.y += ny * overlap * (ma / (ma + mb));

      const approach = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (approach >= 0) continue;
      const impulse = (-(1 + PHYSICS.restitution) * approach) / (1 / ma + 1 / mb);
      a.vx -= (impulse / ma) * nx;
      a.vy -= (impulse / ma) * ny;
      b.vx += (impulse / mb) * nx;
      b.vy += (impulse / mb) * ny;
      const spin = a.spin;
      a.spin = b.spin;
      b.spin = spin;
    }
  }
}

export function keepInside(p: Particle, width: number, height: number): void {
  if (p.x < p.r) {
    p.x = p.r;
    p.vx = Math.abs(p.vx) * PHYSICS.restitution;
  } else if (p.x > width - p.r) {
    p.x = Math.max(p.r, width - p.r);
    p.vx = -Math.abs(p.vx) * PHYSICS.restitution;
  }
  if (p.y < p.r) {
    p.y = p.r;
    p.vy = Math.abs(p.vy) * PHYSICS.restitution;
  } else if (p.y > height - p.r) {
    p.y = Math.max(p.r, height - p.r);
    p.vy = -Math.abs(p.vy) * PHYSICS.restitution;
  }
}
