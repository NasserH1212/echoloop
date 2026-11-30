export const FILTER_VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vFrameCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main() {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * uOutputFrame.zw * uInputSize.zw;
  vFrameCoord = aPosition;
}
`;

const INPUT = `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec4 uInputClamp;

vec4 sceneAt(vec2 uv) {
  return texture(uTexture, clamp(uv, uInputClamp.xy, uInputClamp.zw));
}
`;

export const BLOOM_EXTRACT =
  INPUT +
  `
uniform float uThreshold;
uniform float uBlurRadius;

vec3 highlight(vec2 uv) {
  vec4 color = sceneAt(uv);
  float brightness = max(max(color.r, color.g), color.b) / max(color.a, 0.001);
  return color.rgb * smoothstep(uThreshold, 0.91, brightness);
}

void main() {
  vec2 stepUv = uInputSize.zw * uBlurRadius;
  vec3 light = vec3(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float weight = float(2 - abs(x)) * float(2 - abs(y)) / 16.0;
      light += highlight(vTextureCoord + vec2(float(x), float(y)) * stepUv) * weight;
    }
  }
  finalColor = vec4(light, max(max(light.r, light.g), light.b));
}
`;

export const BLOOM_COMPOSITE =
  INPUT +
  `
in vec2 vFrameCoord;
uniform sampler2D uBloom;
uniform vec4 uBloomFrame;
uniform float uBloomStrength;

void main() {
  vec4 base = sceneAt(vTextureCoord);
  vec2 bloomUv = clamp(
    vFrameCoord * uBloomFrame.xy,
    uBloomFrame.zw,
    uBloomFrame.xy - uBloomFrame.zw
  );
  vec4 halo = texture(uBloom, bloomUv) * uBloomStrength * (1.0 - base.a);
  finalColor = base + halo;
}
`;

export function shockwaveFragment(capacity: number): string {
  return (
    INPUT +
    `
uniform vec4 uWaves[${capacity}];
uniform int uWaveCount;
uniform float uBandWidth;
uniform float uMaxShift;

void main() {
  vec2 point = vTextureCoord * uInputSize.xy;
  vec2 shift = vec2(0.0);
  for (int i = 0; i < ${capacity}; i++) {
    if (i >= uWaveCount) break;
    vec4 wave = uWaves[i];
    vec2 delta = point - wave.xy;
    float distance = length(delta);
    float band = (distance - wave.z) / uBandWidth;
    float weight = max(0.0, 1.0 - abs(band));
    shift += delta / max(distance, 0.001) * (weight * weight * wave.w);
  }
  float scale = uMaxShift / max(uMaxShift, length(shift));
  finalColor = sceneAt(vTextureCoord - shift * scale * uInputSize.zw);
}
`
  );
}

export const REWIND_CHROMATIC =
  INPUT +
  `
in vec2 vFrameCoord;
uniform float uSeparation;

void main() {
  vec2 radial = vFrameCoord * 2.0 - 1.0;
  vec2 shift = radial * uSeparation * uInputSize.zw;
  vec4 base = sceneAt(vTextureCoord);
  float red = sceneAt(vTextureCoord - shift).r;
  float blue = sceneAt(vTextureCoord + shift).b;
  finalColor = vec4(red, base.g, blue, max(base.a, max(red, blue)));
}
`;
