uniform vec3 soilColor;
uniform vec3 grassColor;
uniform vec3 rockColor;
uniform vec3 peakColor;

varying float vHeight;
varying vec3 vNormal;

void main() {
  vec3 normal = normalize(vNormal);
  if (!gl_FrontFacing) normal = -normal;

  // Blend soil into grass, then rock, then pale peaks by elevation.
  float grassBlend = smoothstep(20.0, 28.0, vHeight);
  float rockBlend = smoothstep(43.0, 50.0, vHeight);
  float peakBlend = smoothstep(52.0, 58.0, vHeight);

  vec3 color = mix(soilColor, grassColor, grassBlend);
  color = mix(color, rockColor, rockBlend);
  color = mix(color, peakColor, peakBlend);

  // Expose rock on steep faces, even at lower elevations.
  float slope = 1.0 - abs(normal.y);
  float cliffBlend = smoothstep(0.35, 0.75, slope);
  color = mix(color, rockColor, cliffBlend * 0.35);

  // Soft directional shading to bring out the contours.
  vec3 lightDirection = normalize(vec3(-0.4, 0.8, 0.5));
  float diffuse = max(dot(normal, lightDirection), 0.0);
  float wrappedDiffuse = max((dot(normal, lightDirection) + 0.3) / 1.3, 0.0);
  float lighting = 0.28 + 0.72 * wrappedDiffuse;

  gl_FragColor = vec4(color * lighting, 1.0);
  // These are special three.js includes that handle tone mapping and color space conversion for us.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}