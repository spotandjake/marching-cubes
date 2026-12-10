attribute float surfaceHeight;

varying float vHeight;
varying float vDepthBelowSurface;
varying vec3 vNormal;

#include <fog_pars_vertex>

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vHeight = worldPosition.y;
  vDepthBelowSurface = max(surfaceHeight - worldPosition.y, 0.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}