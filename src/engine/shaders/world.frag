uniform vec3 soilColor;
uniform vec3 grassColor;
uniform vec3 rockColor;
uniform vec3 peakColor;
uniform float terrainHeight;

varying float vHeight;
varying float vDepthBelowSurface;
varying vec3 vNormal;

#include <fog_pars_fragment>

void main() {
  vec3 normal = normalize(vNormal);
  if (!gl_FrontFacing) normal = -normal;

  /*
   * This is a rather complicated looking fragement shader however the main idea is rather simple,
   * We want to color the world (which is one model), based on the type of terrain we're generating,
   * however without directly specifying the type of the terrain the only way todo this is to use the vertex information itself.
   *
   * Rules:
   * Peaks: When the height of the vertex is above a certain threshold and the slope is relatively flat.
   * Grass: When the slope is relatively flat and the vertex is not too deep below the surface.
   * Rock: When the slope is steep and the vertex is not too deep below the surface.
   * Soil: When the vertex is deep below the surface.
   * 
   * The slope is determined by the normal of the vertex. The slope is 0 when the normal is pointing straight up, and 
   * 1 when the normal is pointing straight down.
   *
   * The height of the vertex is determined by the vHeight varying variable which is passed from the vertex shader. 
   * The depth below the surface is determined by the vDepthBelowSurface varying variable which is also passed from the vertex shader.
   *
   */
  float heightFraction = clamp(vHeight / max(terrainHeight, 0.001), 0.0, 1.0);
  float slope = 1.0 - abs(normal.y);
  float dirtBlend = 1.0 - smoothstep(5.0, 11.0, vDepthBelowSurface);
  float grassBlend =
    smoothstep(0.45, 0.8, normal.y) *
    (1.0 - smoothstep(0.0, 0.75, vDepthBelowSurface));
  float peakBlend =
    smoothstep(0.58, 0.84, heightFraction) * smoothstep(0.4, 0.72, slope);

  vec3 color = mix(rockColor, soilColor, dirtBlend);
  color = mix(color, grassColor, grassBlend);
  color = mix(color, peakColor, peakBlend);

  // This is some rather simple lighting applied to the world, we use a simple directional light and apply 
  // it to the color of the fragment.
  vec3 lightDirection = normalize(vec3(-0.4, 0.8, 0.5));
  float diffuse = max(dot(normal, lightDirection), 0.0);
  float wrappedDiffuse = max((dot(normal, lightDirection) + 0.3) / 1.3, 0.0);
  float lighting = 0.28 + 0.72 * wrappedDiffuse;

  gl_FragColor = vec4(color * lighting, 1.0);
  #include <fog_fragment>
  // These are special three.js includes that handle tone mapping and color space conversion for us.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}