using System;
using NaughtyAttributes;
using UnityEngine;

namespace Core
{
    [Serializable]
    public struct MinMaxValue
    {
        private const float MinPossible = 0.00001f;

        [MinValue(MinPossible)]
        public float Min;

        [MinValue(MinPossible)]
        public float Max;

        public void Fix()
        {
            if (Max < Min)
            {
                var a = Max;
                Max = Min;
                Min = a;
            }
        }
    }

    public sealed class MainLogic : MonoBehaviour
    {
        [SerializeField] private BallSpawner _spawner = null!;
        [SerializeField] private SceneBoundsProvider _bounds = null!;

        [SerializeField] private int _ballCount = 100;
        private Ball[] _balls = null!;
        private Transform[] _ballTransforms = null!;

        [SerializeField] private bool _isSimulating = true;
        [SerializeField] private MinMaxValue Radius = new()
        {
            Min = 0.1f,
            Max = 1.0f,
        };
        [SerializeField] private MinMaxValue Speed = new()
        {
            Min = 0.1f,
            Max = 2.0f,
        };

        private Color[] _baseColors =
        {
            Color.white,
            Color.red,
            Color.green,
            Color.darkGreen,
            Color.blue,
            Color.lightBlue,
            Color.purple,
            Color.magenta,
            Color.brown,
            Color.orange,
        };

        private void Start()
        {
            Radius.Fix();
            Speed.Fix();

            // public Vector2 Position;    alegem orice punct în scenă
            // public Vector2 Velocity;    orice direcție cu o anumită lungime maximă
            // public float Radius;        um număr aleatoriu
            // public float Mass;          = Radius * Radius
            // public Color Color;         tablou cu culori, și o să alegem din acest tablou, blend la acele 2 culori

            _balls = new Ball[_ballCount];
            for (int i = 0; i < _ballCount; i++)
            {
                var ball = new Ball();

                float radius;
                {
                    var r = UnityEngine.Random.Range(Radius.Min, Radius.Max);
                    ball.Radius = r;
                    ball.Mass = r * r;
                    radius = r;
                }

                {
                    var sceneBounds = _bounds.GetSceneBounds();
                    var radiusv = Vector2.one * radius;
                    var min = sceneBounds.Min + radiusv;
                    var max = sceneBounds.Max - radiusv;
                    var x = UnityEngine.Random.Range(min.x, max.x);
                    var y = UnityEngine.Random.Range(min.y, max.y);
                    var pos = new Vector2(x, y);
                    ball.Position = pos;
                }

                {
                    var v = UnityEngine.Random.insideUnitCircle;
                    // 0 - 1
                    var t = v.magnitude;
                    float speed = Mathf.LerpUnclamped(Speed.Min, Speed.Max, t);
                    v *= (speed / t);
                    ball.Velocity = v;
                }

                {
                    Color GetColor()
                    {
                        var i_ = UnityEngine.Random.Range(0, _baseColors.Length);
                        return _baseColors[i_];
                    }

                    var color1 = GetColor();
                    var color2 = GetColor();
                    var portion = UnityEngine.Random.value;
                    // var c = color1 * portion + color2 * (1 - portion);
                    var c = Color.LerpUnclamped(color1, color2, portion);
                    ball.Color = c;
                }

                _balls[i] = ball;
            }

            _ballTransforms = new Transform[_balls.Length];
            for (int i = 0; i < _balls.Length; i++)
            {
                _ballTransforms[i] = _spawner.SpawnBall();
            }
        }

        private void Update()
        {
            if (_isSimulating)
            {
                for (int i = 0; i < _balls.Length; i++)
                {
                    var ball = _balls[i];
                    BallHelper.ApplyMovement(ball, Time.deltaTime);
                }

                HandleWallCollisions();

                // Broad phase: uniform grid, sweep and prune
                // O(N*N)
                for (int i1 = 0; i1 < _ballCount - 1; i1++) // O(N)
                {
                    for (int i2 = i1 + 1; i2 < _ballCount; i2++) // O(N)
                    {
                        HandleCollisionBetweenBalls(i1, i2);
                    }
                }
            }

            for (int i = 0; i < _balls.Length; i++)
            {
                var ball = _balls[i];
                BallHelper.Apply(new(ball, _ballTransforms[i]));
            }
        }

        // Narrow phase
        private void HandleCollisionBetweenBalls(int i1, int i2)
        {
            var b1 = _balls[i1];
            var b2 = _balls[i2];
            ref var p1 = ref b1.Position;
            ref var p2 = ref b2.Position;
            var d = p2 - p1;
            var dlen = d.magnitude;
            var r1 = b1.Radius;
            var r2 = b2.Radius;
            var rsum = r1 + r2;
            var overlap = rsum - dlen;
            if (overlap >= 0)
            {
                ref var v1 = ref b1.Velocity;
                ref var v2 = ref b2.Velocity;
                var n = d / dlen;

                var a1 = Vector2.Dot(v1, n);
                var a2 = -Vector2.Dot(v2, n);
                // if (a1 + a2 > 0)
                {
                    var v1n = a1;
                    var v2n = -a2;

                    var m1 = b1.Mass;
                    var m2 = b2.Mass;
                    var msum = m1 + m2;
                    var vcenter = (m1 * v1n + m2 * v2n) / msum;
                    var v1New = -v1n + 2 * vcenter;
                    var v2New = -v2n + 2 * vcenter;
                    v1 = v1 + (-v1n + v1New) * n;
                    v2 = v2 + (-v2n + v2New) * n;
                }

                {
                    var portion1 = r1 / rsum;
                    var portion2 = 1 - portion1;
                    var d1 = portion1 * overlap * -n;
                    var d2 = portion2 * overlap * n;
                    p1 += d1;
                    p2 += d2;
                }
            }
        }

        private void HandleWallCollisions()
        {
            var bounds = _bounds.GetSceneBounds();
            ReadOnlySpan<Wall> walls = stackalloc Wall[4]
            {
                new(Point: new(bounds.MinX, bounds.MaxY), NormalTowardScene: new(1, 0)),
                new(Point: new(bounds.MinX, bounds.MaxY), NormalTowardScene: new(0, -1)),
                new(Point: new(bounds.MaxX, bounds.MinY), NormalTowardScene: new(-1, 0)),
                new(Point: new(bounds.MaxX, bounds.MinY), NormalTowardScene: new(0, 1)),
            };

            for (int i = 0; i < _balls.Length; i++)
            {
                var ball = _balls[i];
                foreach (var w in walls)
                {
                    if (IsBallCollidingWithWall(ball, w.Point, w.NormalTowardScene))
                    {
                        ResolveCollisionBallWall(ball, w.NormalTowardScene);
                    }
                }
            }
        }

        private static bool IsBallCollidingWithWall(
            Ball ball,
            Vector2 wallPoint,
            Vector2 wallNormalTowardScene)
        {
            // 1. extremitatea
            Vector2 extremity = ball.Position - ball.Radius * wallNormalTowardScene;
            // 2. difference
            Vector2 diff = extremity - wallPoint;
            // 3. dot(difference, normal) < 0
            float dot = Vector2.Dot(diff, wallNormalTowardScene);
            if (dot <= 0)
            {
                return true;
            }
            return false;
        }

        private static void ResolveCollisionBallWall(
            Ball ball,
            Vector2 wallNormalTowardScene)
        {
            // 1. cata viteza merge spre perete
            // 2. eliminam aceasta bucata
            // 3. o scadem inca o data (pentru a o reflecta)

            float speedTowardWall = -Vector2.Dot(ball.Velocity, wallNormalTowardScene);
            if (speedTowardWall > 0)
            {
                Vector2 velocityTowardScene = speedTowardWall * -wallNormalTowardScene;
                ball.Velocity -= 2 * velocityTowardScene;
            }
        }

    }

    public readonly record struct Wall(
        Vector2 Point,
        Vector2 NormalTowardScene);
}