import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer
} from 'three';

const vertexShader = `
attribute vec4 aSeed;
uniform float uTime;
uniform float uEnergy;
uniform float uPeak;
uniform float uImpact;
uniform float uIntensity;
uniform float uScale;
uniform float uMist;
varying vec3 vColor;
varying float vOpacity;
void main() {
  float along = aSeed.y;
  float angle = along * 7.8 + aSeed.x * 1.5707963 + uTime * .085;
  float radius = .15 + along * 2.85;
  float breadth = (.055 + along * .23) * (1. + uEnergy * .25);
  vec3 p = vec3(cos(angle) * radius, sin(angle) * radius * .68,
    sin(along * 8. + aSeed.x * 1.8 + uTime * .13) * .52);
  p += position * breadth;
  float drift = uTime * .19;
  p += vec3(sin(p.y * 1.7 + drift) * .27,
    sin(p.z * 1.8 + drift * .83) * .26,
    cos(p.x * 1.2 - drift * .7) * .38);
  float ripple = sin(radius * 5.5 - uTime * 1.4 + aSeed.x) * uImpact * .075;
  p *= 1. + uEnergy * uIntensity * .11 + ripple;
  p.z += sin(angle * 2. + drift) * uPeak * uIntensity * .12;
  vec4 view = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * view;
  float size = mix(3. + aSeed.z * 4.5, 36. + aSeed.z * 36., uMist);
  gl_PointSize = clamp(size * uScale * (5. / max(1., -view.z)), 1., 112. * uScale);
  vec3 blue = vec3(.075, .30, .95);
  vec3 cyan = vec3(.10, .83, 1.);
  vec3 pink = vec3(1., .24, .65);
  float hue = .5 + .5 * sin(along * 5.6 + aSeed.x * 1.4 - uTime * .065);
  vColor = mix(blue, cyan, smoothstep(0., .65, hue));
  vColor = mix(vColor, pink, smoothstep(.6, 1., hue));
  vColor = mix(vColor, vec3(.8, .94, 1.), pow(aSeed.w, 12.) * .6);
  float depth = 1. - smoothstep(4., 11., -view.z);
  vOpacity = mix(.85, .048, uMist) * (.6 + uEnergy * .65)
    * (.6 + aSeed.w * .6) * (.4 + depth * .6);
}
`;
const fragmentShader = `
varying vec3 vColor;
varying float vOpacity;
void main() {
  float distance = length(gl_PointCoord - .5);
  if (distance > .5) discard;
  float glow = exp(-distance * distance * 20.);
  gl_FragColor = vec4(vColor, glow * vOpacity);
}
`;

// A fixed seed keeps the same cloud when switching styles; motion runs on the GPU.
function cloudGeometry(count, seed) {
  let value = seed;
  const random = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return (value + 1) / 4294967297;
  };
  const gaussian = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(random() * Math.PI * 2);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let index = 0; index < count; index++) {
    positions[index * 3] = gaussian();
    positions[index * 3 + 1] = gaussian();
    positions[index * 3 + 2] = gaussian() * 1.4;
    seeds[index * 4] = index % 4;
    seeds[index * 4 + 1] = Math.pow(random(), 1.1);
    seeds[index * 4 + 2] = random();
    seeds[index * 4 + 3] = random();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seeds, 4));
  return geometry;
}

export function createNebula(canvas, onUnavailable) {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'low-power'
  });
  const scene = new Scene();
  scene.background = new Color('#040812');
  const camera = new PerspectiveCamera(49, 1, 0.1, 40);
  const resources = [];
  const uniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uPeak: { value: 0 },
    uImpact: { value: 0 },
    uIntensity: { value: 1 },
    uScale: { value: 1 }
  };
  const clouds = [];
  let width = 0,
    height = 0,
    ratio = 0,
    disposed = false;
  const lost = (event) => {
    event.preventDefault();
    if (!disposed) onUnavailable();
  };
  canvas.addEventListener('webglcontextlost', lost);
  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', lost);
    for (const resource of resources) resource.dispose();
    scene.clear();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  try {
    for (const [count, seed, mist] of [
      [24000, 1289, 0],
      [1800, 5419, 1]
    ]) {
      const geometry = cloudGeometry(count, seed);
      const material = new ShaderMaterial({
        uniforms: { ...uniforms, uMist: { value: mist } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: AdditiveBlending
      });
      const points = new Points(geometry, material);
      points.frustumCulled = false;
      points.position.y = 0.45;
      scene.add(points);
      clouds.push(points);
      resources.push(geometry, material);
    }
    // Compile now so an unsupported shader can fall back before starting animation.
    let shaderFailed = false;
    renderer.debug.onShaderError = () => {
      shaderFailed = true;
      onUnavailable();
    };
    renderer.compile(scene, camera);
    if (shaderFailed) throw new Error('The Nebula shader could not be compiled.');
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    resize(nextWidth, nextHeight, pixelRatio) {
      if (disposed || !nextWidth || !nextHeight) return;
      const nextRatio = Math.min(pixelRatio, 1.25);
      if (width === nextWidth && height === nextHeight && ratio === nextRatio) return;
      width = nextWidth;
      height = nextHeight;
      ratio = nextRatio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      uniforms.uScale.value = ratio;
    },
    render(time, energy, peak, intensity, impact) {
      if (disposed) return;
      uniforms.uTime.value = time;
      uniforms.uEnergy.value = energy;
      uniforms.uPeak.value = peak;
      uniforms.uIntensity.value = intensity;
      uniforms.uImpact.value = impact;
      for (const cloud of clouds)
        cloud.rotation.set(
          0.2 + Math.sin(time * 0.07) * 0.13,
          Math.sin(time * 0.055) * 0.5,
          -0.14 + Math.sin(time * 0.04) * 0.16
        );
      const distance = camera.aspect < 1 ? 6.8 / camera.aspect : 6.8;
      camera.position.set(
        Math.sin(time * 0.035) * 0.65,
        Math.sin(time * 0.045) * 0.22,
        distance + Math.cos(time * 0.03) * 0.35
      );
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    },
    dispose
  };
}
