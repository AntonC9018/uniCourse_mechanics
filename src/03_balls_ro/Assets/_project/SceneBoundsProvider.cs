using UnityEngine;

namespace Core
{
    public readonly record struct SceneBounds(
        float MinX,
        float MaxX,
        float MinY,
        float MaxY)
    {
        public Vector2 Max => new(MaxX, MaxY);
        public Vector2 Min => new(MinX, MinY);
    }

    public sealed class SceneBoundsProvider : MonoBehaviour
    {
        [SerializeField] private Camera _camera = null!;

        public SceneBounds GetSceneBounds()
        {
            var y = _camera.orthographicSize;
            var x = _camera.aspect * y;
            return new(
                MinX: -x,
                MaxX: x,
                MinY: -y,
                MaxY: y);
        }
    }
}