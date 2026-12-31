import test from 'node:test';
import assert from 'node:assert';
import { Spring, SpringChain2D } from '../packages/rig/src/spring.ts';

test('Spring - Reaches target value over time with damping', () => {
  const spring = new Spring(0, 150, 15, 1.0);
  spring.setTarget(10);

  // Step 60 frames at 60fps (~1 second)
  for (let i = 0; i < 60; i++) {
    spring.update(1 / 60);
  }

  // Value should converge close to 10
  assert.ok(Math.abs(spring.value - 10) < 0.2);
});

test('SpringChain2D - Updates both X and Y components', () => {
  const chain = new SpringChain2D(0, 0, 120, 12, 1.0);
  chain.setTarget(5, -5);

  for (let i = 0; i < 60; i++) {
    chain.update(1 / 60);
  }

  assert.ok(Math.abs(chain.xSpring.value - 5) < 0.2);
  assert.ok(Math.abs(chain.ySpring.value - (-5)) < 0.2);
});
