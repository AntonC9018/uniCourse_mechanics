---
slug: en/balls/theory-collisions
---
<!-- course-site-backlink:start -->
[This lesson on the website](https://collisions.curmanschii.top/en/balls/theory-collisions/)
<!-- course-site-backlink:end -->
# Discrete 2D Physics Simulation

1. Building a simulation with multiple objects
2. Momentum transfer between objects
3. Detecting collision between objects
4. Optimization techniques:
    - Uniform Grid
    - Sweep and Prune algorithm
    - KD trees and Quadtrees

## Broad phase

Checking every pair of balls is slow when there are many of them.
The broad phase quickly finds the few pairs that are close enough to touch,
and only those are then checked exactly.

### Uniform grid

<!-- <visualization src="03_broadphase_grid.html" title="Broad Phase with a Grid"> -->

[▶ Broad Phase with a Grid (interactive visualization on the course site)](https://collisions.curmanschii.top/en/balls/theory-collisions/#uniform-grid)

<!-- </visualization> -->

### Sweep and prune

<!-- <visualization src="03_sweep_and_prune.html" title="Sweep and Prune"> -->

[▶ Sweep and Prune (interactive visualization on the course site)](https://collisions.curmanschii.top/en/balls/theory-collisions/#sweep-and-prune)

<!-- </visualization> -->

## Resources
- [Sweep and prune](https://leanrada.com/notes/sweep-and-prune/)
