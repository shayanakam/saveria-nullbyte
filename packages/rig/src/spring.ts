/**
 * Saveria Nullbyte - Second-Order Spring Physics Solver
 *
 * Simulates secondary procedural motion with mass, stiffness, and damping:
 * - F = -k * (x - target) - c * v
 * - a = F / m
 * - v += a * dt
 * - x += v * dt
 */

export class Spring {
  public value: number;
  public velocity: number = 0;
  public target: number;
  public stiffness: number; // k
  public damping: number;   // c
  public mass: number;      // m

  constructor(initial = 0, stiffness = 120, damping = 12, mass = 1.0) {
    this.value = initial;
    this.target = initial;
    this.stiffness = stiffness;
    this.damping = damping;
    this.mass = mass;
  }

  public update(dt: number): number {
    const clampedDt = Math.min(dt, 0.05); // prevent explosion on lag spikes
    const force = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
    const accel = force / this.mass;

    this.velocity += accel * clampedDt;
    this.value += this.velocity * clampedDt;

    return this.value;
  }

  public setTarget(target: number): void {
    this.target = target;
  }

  public reset(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }
}

export class SpringChain2D {
  public xSpring: Spring;
  public ySpring: Spring;

  constructor(initialX = 0, initialY = 0, stiffness = 140, damping = 14, mass = 1.0) {
    this.xSpring = new Spring(initialX, stiffness, damping, mass);
    this.ySpring = new Spring(initialY, stiffness, damping, mass);
  }

  public update(dt: number): [number, number] {
    return [this.xSpring.update(dt), this.ySpring.update(dt)];
  }

  public setTarget(x: number, y: number): void {
    this.xSpring.setTarget(x);
    this.ySpring.setTarget(y);
  }
}
