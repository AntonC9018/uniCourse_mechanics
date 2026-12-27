---
slug: en/balls/theory-simple-collisions
---
<!-- course-site-backlink:start -->
[This lesson on the website](https://collisions.curmanschii.top/en/balls/theory-simple-collisions/)
<!-- course-site-backlink:end -->
# Basic 2D Physics

## 2D Movement

1. Position
2. Simulating movement with velocity
3. What is a collision
4. Momentum, momentum transfer on collision with walls
5. Tunneling

### Bouncing off a wall

The part of the velocity that points into the wall changes its sign, and the other part stays.

<!-- <visualization src="03_wall_bounce.html" title="Bouncing off a Wall"> -->

[▶ Bouncing off a Wall (interactive visualization on the course site)](https://collisions.curmanschii.top/en/balls/theory-simple-collisions/#bouncing-off-a-wall)

<!-- </visualization> -->

### Tunneling

The ball jumps from one position to the next, and collisions are only checked there.
So a fast ball can jump over a thin wall.

<!-- <visualization src="03_tunneling.html" title="Tunneling"> -->

[▶ Tunneling (interactive visualization on the course site)](https://collisions.curmanschii.top/en/balls/theory-simple-collisions/#tunneling)

<!-- </visualization> -->

## Resources:

Theory:
- [Main video](https://www.youtube.com/watch?v=eED4bSkYCB8)
- [Good overview](https://www.cs.cmu.edu/~jbruce/thesis/chapters/thesis-ch03.pdf)

Practical:
- [Collisions + Movement in p5.js](https://youtu.be/dJNFPv9Mj-Y)
- [Course on 2D game engines](https://www.youtube.com/playlist?list=PLbuK0gG93AsENAa67XysaOr5K0cczxye_)
