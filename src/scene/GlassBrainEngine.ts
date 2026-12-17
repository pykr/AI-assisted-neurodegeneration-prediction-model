import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BRAIN_NODES,
  BRAIN_NODE_MAP,
  CONNECTOME_TRACTS,
  NODE_IDS,
  PHASE_META,
  type NodeId,
  type SimulationSnapshot,
  type TrajectoryPhase,
} from '../simulation/neuroModel';
import {
  createBrainstemGeometry,
  createCerebellumLobeGeometry,
  createContactShadowTexture,
  createCorpusCallosumGeometry,
  createCorticalBumpTexture,
  createGlowSpriteTexture,
  createHemisphereGeometry,
  createStageReticleTexture,
} from './brainGeometry';

export type CameraPresetId = 'three-quarter' | 'sagittal' | 'axial' | 'coronal';

const CAMERA_PRESETS: Record<CameraPresetId, { position: [number, number, number]; target: [number, number, number] }> = {
  'three-quarter': { position: [5.55, 1.48, 3.65], target: [0.02, -0.34, 0.02] },
  sagittal: { position: [6.45, 0.12, 0.08], target: [0.0, -0.32, 0.04] },
  axial: { position: [0.06, 6.75, 0.45], target: [0.0, -0.08, 0.04] },
  coronal: { position: [0.12, 0.36, 6.55], target: [0.0, -0.32, 0.0] },
};

const PULSES_PER_TRACT = 5;
const ARROWS_PER_TRACT = 2;

const PHASE_COLORS: Record<TrajectoryPhase, THREE.Color> = {
  homeostatic: new THREE.Color('#06b6d4'),
  compensatory: new THREE.Color('#f59e0b'),
  degenerative: new THREE.Color('#f43f5e'),
};

const NODE_CORE_COLORS: Record<TrajectoryPhase, THREE.Color> = {
  homeostatic: new THREE.Color('#22d3ee'),
  compensatory: new THREE.Color('#fbbf24'),
  degenerative: new THREE.Color('#fb3c5c'),
};

const LABEL_OFFSETS_PX: Record<NodeId, [number, number]> = {
  PFC: [0, -18],
  STR: [0, -18],
  BF: [-8, -16],
  EC: [-18, 28],
  HPC: [6, -18],
  SN: [14, -15],
};

const DIM_TRACT_COLOR = new THREE.Color('#263f57');
const COOL_GLASS_BASE = new THREE.Color('#7dd3fc');
const WHITE_COLOR = new THREE.Color('#ffffff');
const UP_AXIS = new THREE.Vector3(0, 1, 0);

// Pre-allocated scratch math helpers to keep the render loop allocation-free
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat = new THREE.Matrix4();
const _proj = new THREE.Vector3();
const _color = new THREE.Color();
const _mouse = new THREE.Vector2();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface NodeRig {
  id: NodeId;
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  shellMat: THREE.MeshPhysicalMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  selectRingMesh: THREE.Mesh;
  selectRingMat: THREE.MeshBasicMaterial;
  glowSprite: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
  echoMat: THREE.MeshBasicMaterial;
  commissureMat: THREE.LineBasicMaterial;
  hitMesh: THREE.Mesh;
}

interface TractRig {
  id: string;
  from: NodeId;
  to: NodeId;
  curve: THREE.CatmullRomCurve3;
  tubeMesh: THREE.Mesh;
  tubeMat: THREE.MeshBasicMaterial;
  haloTubeMesh: THREE.Mesh;
  haloTubeMat: THREE.MeshBasicMaterial;
  strandMats: THREE.LineBasicMaterial[];
  phaseOffset: number;
  pulseClock: number;
}

export interface GlassBrainEngineOptions {
  container: HTMLDivElement;
  initialSnapshot: SimulationSnapshot;
  initialSelectedNode: NodeId;
  labelElementsRef: { current: Partial<Record<NodeId, HTMLButtonElement | null>> };
  onSelectNode: (nodeId: NodeId) => void;
  onHoverNode: (nodeId: NodeId | null) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

const FRESNEL_VERTEX = /* glsl */ `
  attribute float aSulcus;
  varying vec3 vNormalWorld;
  varying vec3 vPosWorld;
  varying float vSulcus;

  void main() {
    vSulcus = aSulcus;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vPosWorld = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRESNEL_FRAGMENT = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uRimColor;
  uniform float uOpacityScale;
  uniform vec3 uNodePositions[6];
  uniform vec3 uNodeColors[6];
  uniform float uNodeStress[6];

  varying vec3 vNormalWorld;
  varying vec3 vPosWorld;
  varying float vSulcus;

  void main() {
    vec3 n = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vPosWorld);
    float ndotv = abs(dot(n, viewDir));
    float fresnel = pow(1.0 - ndotv, 2.15);
    float broadRim = pow(1.0 - ndotv, 1.05);

    // Distinct darkfield sulcal filament tracing derived from procedural cortical folding
    float deepSulcus = smoothstep(0.32, 0.05, vSulcus);
    float sulcusRidge = smoothstep(0.42, 0.22, vSulcus) * smoothstep(0.02, 0.16, vSulcus);
    float crownSheen = smoothstep(0.62, 0.96, vSulcus) * 0.08;

    // Gentle directional key specular glaze across rounded gyri
    vec3 lightDir = normalize(vec3(0.55, 0.72, 0.42));
    vec3 halfVec = normalize(lightDir + viewDir);
    float spec = pow(max(dot(n, halfVec), 0.0), 22.0) * 0.18 * (0.4 + 0.6 * vSulcus);

    // Subtle localized tint bleeding into overlying glass cortex near stressed hubs
    vec3 stressTint = vec3(0.0);
    float stressWeight = 0.0;
    for (int i = 0; i < 6; i++) {
      float d = distance(vPosWorld, uNodePositions[i]);
      float influence = exp(-d * d * 1.55) * uNodeStress[i];
      stressTint += uNodeColors[i] * influence;
      stressWeight += influence;
    }

    vec3 glassColor = mix(uBaseColor, uRimColor, clamp(fresnel + sulcusRidge * 0.45, 0.0, 1.0));
    glassColor += stressTint * (0.42 + 0.45 * fresnel);
    glassColor += vec3(0.75, 0.92, 1.0) * spec;

    float foldAlpha = deepSulcus * 0.15 + sulcusRidge * (0.19 + 0.34 * broadRim) + crownSheen;
    float alpha = (fresnel * 0.56 + broadRim * 0.06 + foldAlpha + spec * 0.65 + stressWeight * 0.13) * uOpacityScale;
    gl_FragColor = vec4(glassColor, clamp(alpha, 0.0, 0.74));
  }
`;

export class GlassBrainEngine {
  private readonly container: HTMLDivElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly isSoftwareGl: boolean;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private readonly labelElementsRef: { current: Partial<Record<NodeId, HTMLButtonElement | null>> };
  private readonly onSelectNode: (nodeId: NodeId) => void;
  private readonly onHoverNode: (nodeId: NodeId | null) => void;
  private readonly onContextLostCb?: () => void;
  private readonly onContextRestoredCb?: () => void;

  private readonly nodeRigs = {} as Record<NodeId, NodeRig>;
  private readonly tractRigs: TractRig[] = [];
  private readonly hitMeshes: THREE.Mesh[] = [];
  private readonly pulseInstanced: THREE.InstancedMesh;
  private readonly arrowInstanced: THREE.InstancedMesh;
  private readonly fresnelUniforms: {
    uBaseColor: { value: THREE.Color };
    uRimColor: { value: THREE.Color };
    uOpacityScale: { value: number };
    uNodePositions: { value: THREE.Vector3[] };
    uNodeColors: { value: THREE.Color[] };
    uNodeStress: { value: number[] };
  };
  private readonly secondaryFresnelMat: THREE.ShaderMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private snapshot: SimulationSnapshot;
  private selectedNodeId: NodeId;
  private hoveredNodeId: NodeId | null = null;
  private isPlaying = false;
  private showLabels = true;
  private transitionActive = false;
  private disposed = false;
  private contextLost = false;
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private lastTickMs = performance.now();
  private elapsedSeconds = 0;
  private lastHoverCheckMs = 0;
  private pointerDownPos: { x: number; y: number } | null = null;
  private viewportWidth = 1;
  private viewportHeight = 1;

  constructor(options: GlassBrainEngineOptions) {
    this.container = options.container;
    this.snapshot = options.initialSnapshot;
    this.selectedNodeId = options.initialSelectedNode;
    this.labelElementsRef = options.labelElementsRef;
    this.onSelectNode = options.onSelectNode;
    this.onHoverNode = options.onHoverNode;
    this.onContextLostCb = options.onContextLost;
    this.onContextRestoredCb = options.onContextRestored;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.className = 'block h-full w-full outline-none cursor-grab active:cursor-grabbing';
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D Glass Brain connectome canvas');
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0B0F17');
    this.scene.fog = new THREE.FogExp2('#0B0F17', 0.048);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 48);
    const hero = CAMERA_PRESETS['three-quarter'];
    const aspectScale = this.computeAspectDistanceScale(width, height);
    this.camera.position.set(
      hero.target[0] + (hero.position[0] - hero.target[0]) * aspectScale,
      hero.target[1] + (hero.position[1] - hero.target[1]) * aspectScale,
      hero.target[2] + (hero.position[2] - hero.target[2]) * aspectScale,
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...hero.target);
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 12.0;
    this.controls.maxPolarAngle = Math.PI * 0.84;
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.autoRotate = false;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.transitionActive = false;
    });
    this.controls.addEventListener('change', () => {
      this.updateLabelProjections();
      if (this.isSoftwareGl && !this.isPlaying) {
        this.requestRender();
      }
    });

    // Balanced warm/cool 3-point studio lighting rig
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.9);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(5.2, 6.4, 4.8);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rimLight.position.set(-5.0, 2.8, -5.2);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x94a3b8, 0.55);
    fillLight.position.set(-3.5, -3.0, 3.6);
    this.scene.add(fillLight);

    // Uniforms powering localized cortical Fresnel tint response
    this.fresnelUniforms = {
      uBaseColor: { value: new THREE.Color('#3b6e8c') },
      uRimColor: { value: new THREE.Color('#8be9fd') },
      uOpacityScale: { value: 1.0 },
      uNodePositions: { value: BRAIN_NODES.map((n) => new THREE.Vector3(...n.position)) },
      uNodeColors: { value: BRAIN_NODES.map(() => new THREE.Color(PHASE_META.homeostatic.hex)) },
      uNodeStress: { value: BRAIN_NODES.map(() => 0) },
    };

    const brainGroup = new THREE.Group();
    this.scene.add(brainGroup);

    const bumpTex = createCorticalBumpTexture();
    const glowTex = createGlowSpriteTexture();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const reticleTex = createStageReticleTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    this.disposables.push(bumpTex, glowTex, reticleTex, shadowTex);

    // Inner frosted glass cerebral material (varies opacity cleanly without software-GL transmission bottleneck)
    const innerCortexMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#1c354c'),
      emissive: new THREE.Color('#0a1b2b'),
      emissiveIntensity: 0.45,
      roughness: 0.32,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.22,
      bumpMap: bumpTex,
      bumpScale: 0.022,
      transmission: this.isSoftwareGl ? 0 : 0.32,
      ior: 1.42,
      thickness: 0.55,
      transparent: true,
      opacity: this.isSoftwareGl ? 0.16 : 0.17,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const outerFresnelMat = new THREE.ShaderMaterial({
      vertexShader: FRESNEL_VERTEX,
      fragmentShader: FRESNEL_FRAGMENT,
      uniforms: this.fresnelUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });

    const cerebellumInnerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#182a3e'),
      roughness: 0.62,
      metalness: 0.08,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });

    this.secondaryFresnelMat = new THREE.ShaderMaterial({
      vertexShader: FRESNEL_VERTEX,
      fragmentShader: FRESNEL_FRAGMENT,
      uniforms: {
        ...this.fresnelUniforms,
        uBaseColor: { value: new THREE.Color('#2d4d66') },
        uRimColor: { value: new THREE.Color('#7dd3fc') },
        uOpacityScale: { value: 0.72 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });

    const callosumMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#64748b'),
      emissive: new THREE.Color('#1e3a5f'),
      emissiveIntensity: 0.35,
      roughness: 0.55,
      metalness: 0.05,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });

    this.disposables.push(
      innerCortexMat,
      outerFresnelMat,
      cerebellumInnerMat,
      this.secondaryFresnelMat,
      callosumMat,
    );

    // Left & right cerebral hemispheres
    for (const side of [-1, 1] as const) {
      const hemiGeo = createHemisphereGeometry(side);
      this.disposables.push(hemiGeo);

      const innerMesh = new THREE.Mesh(hemiGeo, innerCortexMat);
      innerMesh.renderOrder = 2;
      brainGroup.add(innerMesh);

      const outerMesh = new THREE.Mesh(hemiGeo, outerFresnelMat);
      outerMesh.renderOrder = 7;
      brainGroup.add(outerMesh);

      // Cerebellar lobe
      const cbGeo = createCerebellumLobeGeometry(side);
      this.disposables.push(cbGeo);
      const cbInner = new THREE.Mesh(cbGeo, cerebellumInnerMat);
      cbInner.renderOrder = 2;
      brainGroup.add(cbInner);

      const cbOuter = new THREE.Mesh(cbGeo, this.secondaryFresnelMat);
      cbOuter.renderOrder = 6;
      brainGroup.add(cbOuter);
    }

    // Brainstem
    const stemGeo = createBrainstemGeometry();
    this.disposables.push(stemGeo);
    const stemInner = new THREE.Mesh(stemGeo, cerebellumInnerMat);
    stemInner.renderOrder = 2;
    brainGroup.add(stemInner);
    const stemOuter = new THREE.Mesh(stemGeo, this.secondaryFresnelMat);
    stemOuter.renderOrder = 6;
    brainGroup.add(stemOuter);

    // Corpus callosum inner arch
    const callosumGeo = createCorpusCallosumGeometry();
    this.disposables.push(callosumGeo);
    const callosumMesh = new THREE.Mesh(callosumGeo, callosumMat);
    callosumMesh.renderOrder = 1;
    brainGroup.add(callosumMesh);

    // Grounded stereotaxic reference reticle + soft offset shadow plane
    const reticleGeo = new THREE.PlaneGeometry(5.5, 5.5);
    const reticleMat = new THREE.MeshBasicMaterial({
      map: reticleTex,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
    reticleMesh.rotation.x = -Math.PI / 2;
    reticleMesh.position.set(0, -1.62, -0.06);
    reticleMesh.renderOrder = 0;
    this.scene.add(reticleMesh);

    const shadowGeo = new THREE.PlaneGeometry(4.5, 4.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, -1.65, -0.06);
    this.scene.add(shadowMesh);
    this.disposables.push(reticleGeo, reticleMat, shadowGeo, shadowMat);

    // Subtle spatial background dust field outside the cortex
    const dustCount = 120;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const theta = i * 2.3999632;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / dustCount);
      const radius = 3.6 + (i % 7) * 0.46;
      dustPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      dustPositions[i * 3 + 1] = Math.cos(phi) * radius * 0.68;
      dustPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.032,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(dust);
    this.disposables.push(dustGeo, dustMat);

    // Build the 6 precision composite anatomical nodes + contralateral balance echoes
    const coreGeo = new THREE.IcosahedronGeometry(0.068, 2);
    const capsuleGeo = new THREE.SphereGeometry(0.104, 18, 14);
    const ringGeo = new THREE.TorusGeometry(0.138, 0.0072, 10, 36);
    const selectRingGeo = new THREE.TorusGeometry(0.186, 0.0055, 8, 42);
    const echoGeo = new THREE.SphereGeometry(0.038, 12, 10);
    const hitGeo = new THREE.SphereGeometry(0.28, 12, 10);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    this.disposables.push(coreGeo, capsuleGeo, ringGeo, selectRingGeo, echoGeo, hitGeo, hitMat);

    BRAIN_NODES.forEach((spec, idx) => {
      const group = new THREE.Group();
      group.position.set(...spec.position);
      brainGroup.add(group);

      const coreMat = new THREE.MeshStandardMaterial({
        color: PHASE_COLORS.homeostatic.clone(),
        emissive: PHASE_COLORS.homeostatic.clone(),
        emissiveIntensity: 1.55,
        roughness: 0.22,
        metalness: 0.08,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.renderOrder = 4;
      group.add(coreMesh);

      const shellMat = new THREE.MeshPhysicalMaterial({
        color: COOL_GLASS_BASE.clone(),
        roughness: 0.14,
        metalness: 0.05,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      const shellMesh = new THREE.Mesh(capsuleGeo, shellMat);
      shellMesh.renderOrder = 5;
      group.add(shellMesh);

      const ringMat = new THREE.MeshStandardMaterial({
        color: PHASE_COLORS.homeostatic.clone(),
        emissive: PHASE_COLORS.homeostatic.clone(),
        emissiveIntensity: 0.55,
        metalness: 0.76,
        roughness: 0.26,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.set(0.65 + idx * 0.28, 0.4 + idx * 0.35, 0);
      ringMesh.renderOrder = 5;
      group.add(ringMesh);

      const selectRingMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const selectRingMesh = new THREE.Mesh(selectRingGeo, selectRingMat);
      selectRingMesh.rotation.set(-0.55, 0.85, 0.3);
      selectRingMesh.renderOrder = 6;
      group.add(selectRingMesh);

      const glowMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: PHASE_COLORS.homeostatic.clone(),
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowSprite = new THREE.Sprite(glowMat);
      glowSprite.scale.set(0.72, 0.72, 1);
      glowSprite.renderOrder = 8;
      group.add(glowSprite);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.nodeId = spec.id;
      group.add(hitMesh);
      this.hitMeshes.push(hitMesh);

      // Subtle contralateral mirrored landmark + arched commissural filament
      const mirrorPos = new THREE.Vector3(-spec.position[0], spec.position[1], spec.position[2]);
      const echoMat = new THREE.MeshBasicMaterial({
        color: PHASE_COLORS.homeostatic.clone(),
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      });
      const echoMesh = new THREE.Mesh(echoGeo, echoMat);
      echoMesh.position.copy(mirrorPos);
      echoMesh.renderOrder = 3;
      brainGroup.add(echoMesh);

      const midX = new THREE.Vector3(0, spec.position[1] + 0.14, spec.position[2]);
      const commCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...spec.position),
        midX,
        mirrorPos,
      );
      const commGeo = new THREE.BufferGeometry().setFromPoints(commCurve.getPoints(18));
      const commissureMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      });
      const commLine = new THREE.Line(commGeo, commissureMat);
      commLine.renderOrder = 2;
      brainGroup.add(commLine);

      this.disposables.push(coreMat, shellMat, ringMat, selectRingMat, glowMat, echoMat, commGeo, commissureMat);

      this.nodeRigs[spec.id] = {
        id: spec.id,
        group,
        coreMat,
        shellMat,
        ringMesh,
        ringMat,
        selectRingMesh,
        selectRingMat,
        glowSprite,
        glowMat,
        echoMat,
        commissureMat,
        hitMesh,
      };
    });

    // Build curved white-matter tract bundles with subtle DTI companion strands
    CONNECTOME_TRACTS.forEach((tract, idx) => {
      const start = new THREE.Vector3(...BRAIN_NODE_MAP[tract.from].position);
      const end = new THREE.Vector3(...BRAIN_NODE_MAP[tract.to].position);
      const mid = start
        .clone()
        .add(end)
        .multiplyScalar(0.5)
        .add(new THREE.Vector3(...tract.archOffset));

      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      const tubeGeo = new THREE.TubeGeometry(curve, 38, 0.0115, 7, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: PHASE_COLORS.homeostatic.clone(),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        toneMapped: false,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      tubeMesh.renderOrder = 3;
      brainGroup.add(tubeMesh);

      const haloTubeGeo = new THREE.TubeGeometry(curve, 32, 0.026, 6, false);
      const haloTubeMat = new THREE.MeshBasicMaterial({
        color: PHASE_COLORS.homeostatic.clone(),
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
        toneMapped: false,
      });
      const haloTubeMesh = new THREE.Mesh(haloTubeGeo, haloTubeMat);
      haloTubeMesh.renderOrder = 3;
      brainGroup.add(haloTubeMesh);

      const strandMats: THREE.LineBasicMaterial[] = [];
      const offsets: Array<[number, number, number]> = [
        [0.056, 0.044, -0.028],
        [-0.048, -0.038, 0.034],
      ];
      for (const off of offsets) {
        const subMid = mid.clone().add(new THREE.Vector3(...off));
        const subCurve = new THREE.CatmullRomCurve3([start, subMid, end]);
        const subGeo = new THREE.BufferGeometry().setFromPoints(subCurve.getPoints(28));
        const subMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          toneMapped: false,
        });
        const subLine = new THREE.Line(subGeo, subMat);
        subLine.renderOrder = 3;
        brainGroup.add(subLine);
        strandMats.push(subMat);
        this.disposables.push(subGeo, subMat);
      }

      // Faint contralateral tract mirror for volumetric continuity
      const mStart = new THREE.Vector3(-start.x, start.y, start.z);
      const mEnd = new THREE.Vector3(-end.x, end.y, end.z);
      const mMid = new THREE.Vector3(-mid.x, mid.y, mid.z);
      const mCurve = new THREE.CatmullRomCurve3([mStart, mMid, mEnd]);
      const mGeo = new THREE.BufferGeometry().setFromPoints(mCurve.getPoints(22));
      const mMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      });
      const mLine = new THREE.Line(mGeo, mMat);
      mLine.renderOrder = 1;
      brainGroup.add(mLine);

      this.disposables.push(tubeGeo, tubeMat, haloTubeGeo, haloTubeMat, mGeo, mMat);

      this.tractRigs.push({
        id: tract.id,
        from: tract.from,
        to: tract.to,
        curve,
        tubeMesh,
        tubeMat,
        haloTubeMesh,
        haloTubeMat,
        strandMats,
        phaseOffset: (idx * 0.173) % 1,
        pulseClock: 0,
      });
    });

    // Instanced crisp elongated directional propagation pulse beads (non-whiteout tinted glow)
    const totalPulses = this.tractRigs.length * PULSES_PER_TRACT;
    const pulseGeo = new THREE.CapsuleGeometry(0.0155, 0.068, 4, 8);
    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      toneMapped: false,
    });
    this.pulseInstanced = new THREE.InstancedMesh(pulseGeo, pulseMat, totalPulses);
    this.pulseInstanced.frustumCulled = false;
    this.pulseInstanced.renderOrder = 9;
    this.scene.add(this.pulseInstanced);

    // Instanced directional arrowheads reinforcing upstream -> downstream tract polarity
    const totalArrows = this.tractRigs.length * ARROWS_PER_TRACT;
    const arrowGeo = new THREE.ConeGeometry(0.023, 0.062, 8);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: false,
    });
    this.arrowInstanced = new THREE.InstancedMesh(arrowGeo, arrowMat, totalArrows);
    this.arrowInstanced.frustumCulled = false;
    this.arrowInstanced.renderOrder = 8;
    this.scene.add(this.arrowInstanced);
    this.disposables.push(pulseGeo, pulseMat, arrowGeo, arrowMat);

    // Apply initial colors & pulse instance transforms before first paint
    this.syncVisualState();
    this.updatePulses(0.35);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind pointer & context listeners
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Start GPU continuous animation loop or software-WebGL coalesced on-demand first paint
    if (this.isSoftwareGl) {
      this.requestRender();
    } else {
      this.lastTickMs = performance.now();
      this.frameId = requestAnimationFrame(this.gpuTick);
    }
  }

  public updateState(snapshot: SimulationSnapshot, selectedNodeId: NodeId, isPlaying: boolean, showLabels: boolean) {
    const startedPlaying = !this.isPlaying && isPlaying;
    this.snapshot = snapshot;
    this.selectedNodeId = selectedNodeId;
    this.isPlaying = isPlaying;
    this.showLabels = showLabels;
    this.syncVisualState();

    if (this.isSoftwareGl) {
      if (startedPlaying) {
        this.lastTickMs = performance.now();
      }
      this.requestRender();
    }
  }

  private computeAspectDistanceScale(width: number, height: number): number {
    const aspect = width / Math.max(1, height);
    if (aspect >= 1.12) return 1.0;
    return THREE.MathUtils.clamp(1.12 / Math.max(aspect, 0.58), 1.0, 1.56);
  }

  public setCameraPreset(presetId: CameraPresetId) {
    const preset = CAMERA_PRESETS[presetId];
    if (!preset) return;
    const scale = this.computeAspectDistanceScale(this.viewportWidth, this.viewportHeight);
    _targetLookAt.set(...preset.target);
    _targetCamPos.set(
      preset.target[0] + (preset.position[0] - preset.target[0]) * scale,
      preset.target[1] + (preset.position[1] - preset.target[1]) * scale,
      preset.target[2] + (preset.position[2] - preset.target[2]) * scale,
    );
    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetLookAt);
      this.controls.update();
      this.transitionActive = false;
      this.requestRender();
    } else {
      this.transitionActive = true;
    }
  }

  public getIsSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  private syncVisualState() {
    NODE_IDS.forEach((id, idx) => {
      const nodeSnap = this.snapshot.nodes[id];
      const rig = this.nodeRigs[id];
      const baseColor = PHASE_COLORS[nodeSnap.phase];
      const coreColor = NODE_CORE_COLORS[nodeSnap.phase];
      const isSelected = id === this.selectedNodeId;
      const isHovered = id === this.hoveredNodeId;

      const isNeighbor = this.snapshot.tracts.some(
        (t) => (t.from === this.selectedNodeId && t.to === id) || (t.to === this.selectedNodeId && t.from === id),
      );

      rig.coreMat.color.copy(coreColor);
      rig.coreMat.emissive.copy(baseColor);
      rig.coreMat.emissiveIntensity = isSelected ? 1.35 : isHovered ? 1.15 : isNeighbor ? 0.95 : 0.68;

      rig.shellMat.color.copy(baseColor);
      rig.shellMat.opacity = isSelected ? 0.36 : isHovered ? 0.3 : 0.2;

      rig.ringMat.color.copy(coreColor);
      rig.ringMat.emissive.copy(baseColor);
      rig.ringMat.emissiveIntensity = isSelected ? 0.85 : isHovered ? 0.62 : 0.34;

      rig.selectRingMat.color.copy(coreColor).lerp(WHITE_COLOR, 0.3);
      rig.selectRingMat.opacity = isSelected ? 0.82 : isHovered ? 0.42 : 0;

      const stressNorm =
        nodeSnap.phase === 'degenerative' ? 1.0 : nodeSnap.phase === 'compensatory' ? 0.56 : 0.1;
      const scaleMul = isSelected ? 1.18 : isHovered ? 1.08 : 0.96 + stressNorm * 0.08;
      rig.group.scale.setScalar(scaleMul);

      rig.glowMat.color.copy(baseColor);
      rig.glowMat.opacity = isSelected ? 0.68 : isHovered ? 0.54 : isNeighbor ? 0.44 : 0.28;
      const haloSize = isSelected ? 0.72 : 0.48 + stressNorm * 0.16;
      rig.glowSprite.scale.set(haloSize, haloSize, 1);

      rig.echoMat.color.copy(baseColor);
      rig.echoMat.opacity = isSelected ? 0.38 : 0.18;
      rig.commissureMat.color.copy(baseColor);
      rig.commissureMat.opacity = isSelected ? 0.24 : 0.07;

      this.fresnelUniforms.uNodeColors.value[idx].copy(baseColor);
      this.fresnelUniforms.uNodeStress.value[idx] =
        nodeSnap.phase === 'degenerative' ? 0.9 : nodeSnap.phase === 'compensatory' ? 0.48 : 0.04;
    });

    this.tractRigs.forEach((rig) => {
      const snap = this.snapshot.tracts.find((t) => t.id === rig.id);
      const phase = snap?.phase ?? 'homeostatic';
      const flux = snap?.flux ?? 0;
      const isIncident = rig.from === this.selectedNodeId || rig.to === this.selectedNodeId;
      const tractColor = PHASE_COLORS[phase];

      if (isIncident) {
        rig.tubeMat.color.copy(tractColor);
        rig.tubeMat.opacity = 0.52 + flux * 0.28;
        rig.haloTubeMat.color.copy(tractColor);
        rig.haloTubeMat.opacity = 0.14 + flux * 0.14;
        rig.strandMats.forEach((m) => {
          m.color.copy(tractColor);
          m.opacity = 0.28 + flux * 0.24;
        });
      } else {
        rig.tubeMat.color.copy(DIM_TRACT_COLOR).lerp(tractColor, 0.32 + flux * 0.64);
        rig.tubeMat.opacity = 0.2 + flux * 0.38;
        rig.haloTubeMat.color.copy(tractColor);
        rig.haloTubeMat.opacity = flux * 0.12;
        rig.strandMats.forEach((m) => {
          m.color.copy(DIM_TRACT_COLOR).lerp(tractColor, 0.28 + flux * 0.52);
          m.opacity = 0.08 + flux * 0.18;
        });
      }
    });
  }

  private updatePulses(dt: number) {
    this.elapsedSeconds += dt;

    NODE_IDS.forEach((id, idx) => {
      const rig = this.nodeRigs[id];
      rig.ringMesh.rotation.z += dt * (id === this.selectedNodeId ? 0.65 : 0.24) * (idx % 2 === 0 ? 1 : -1);
      if (id === this.selectedNodeId || id === this.hoveredNodeId) {
        rig.selectRingMesh.rotation.y -= dt * 0.52;
      }
    });

    let pulseIndex = 0;
    let arrowIndex = 0;

    for (let tIdx = 0; tIdx < this.tractRigs.length; tIdx++) {
      const rig = this.tractRigs[tIdx];
      const snap = this.snapshot.tracts[tIdx];
      const flux = snap?.flux ?? 0;
      const phase = snap?.phase ?? 'homeostatic';
      const isIncident = rig.from === this.selectedNodeId || rig.to === this.selectedNodeId;

      const speed = 0.15 + flux * 0.56;
      rig.pulseClock = (rig.pulseClock + dt * speed) % 1;

      const activeCount = flux >= 0.55 ? 5 : flux >= 0.2 ? 3 : isIncident ? 2 : 1;
      const baseColor = NODE_CORE_COLORS[phase];

      for (let p = 0; p < PULSES_PER_TRACT; p++) {
        if (p < activeCount) {
          const u = (rig.pulseClock + p / activeCount + rig.phaseOffset) % 1;
          rig.curve.getPointAt(u, _pos);
          rig.curve.getTangentAt(u, _tan).normalize();
          _quat.setFromUnitVectors(UP_AXIS, _tan);

          const edgeEnvelope = Math.sin(u * Math.PI);
          const emphasis = isIncident ? 1.06 : 0.74 + flux * 0.28;
          const radiusScale = (0.58 + flux * 0.34) * emphasis * Math.pow(edgeEnvelope, 0.45);
          const lenScale = (0.68 + flux * 0.68) * emphasis * Math.pow(edgeEnvelope, 0.38);
          _scale.set(radiusScale, lenScale, radiusScale);
          _mat.compose(_pos, _quat, _scale);
          this.pulseInstanced.setMatrixAt(pulseIndex, _mat);

          // Crisp luminous hue without bleaching coral-red to stark white
          _color.copy(baseColor).lerp(WHITE_COLOR, isIncident ? 0.24 : 0.12);
          this.pulseInstanced.setColorAt(pulseIndex, _color);
        } else {
          _scale.set(0, 0, 0);
          _mat.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
          this.pulseInstanced.setMatrixAt(pulseIndex, _mat);
        }
        pulseIndex++;
      }

      const showArrows = isIncident || flux >= 0.24;
      for (let a = 0; a < ARROWS_PER_TRACT; a++) {
        if (showArrows) {
          const u = a === 0 ? 0.42 : 0.72;
          rig.curve.getPointAt(u, _pos);
          rig.curve.getTangentAt(u, _tan).normalize();
          _quat.setFromUnitVectors(UP_AXIS, _tan);
          const arrowScale = (isIncident ? 0.92 : 0.66) + flux * 0.24;
          _scale.setScalar(arrowScale);
          _mat.compose(_pos, _quat, _scale);
          this.arrowInstanced.setMatrixAt(arrowIndex, _mat);
          _color.copy(baseColor).lerp(WHITE_COLOR, 0.16);
          this.arrowInstanced.setColorAt(arrowIndex, _color);
        } else {
          _scale.set(0, 0, 0);
          _mat.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
          this.arrowInstanced.setMatrixAt(arrowIndex, _mat);
        }
        arrowIndex++;
      }
    }

    this.pulseInstanced.instanceMatrix.needsUpdate = true;
    if (this.pulseInstanced.instanceColor) {
      this.pulseInstanced.instanceColor.needsUpdate = true;
    }
    this.arrowInstanced.instanceMatrix.needsUpdate = true;
    if (this.arrowInstanced.instanceColor) {
      this.arrowInstanced.instanceColor.needsUpdate = true;
    }
  }

  private updateLabelProjections() {
    const els = this.labelElementsRef.current;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    for (const spec of BRAIN_NODES) {
      const el = els[spec.id];
      if (!el) continue;
      if (!this.showLabels) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }
      _proj.set(spec.position[0], spec.position[1], spec.position[2]);
      _proj.project(this.camera);

      const inFront = _proj.z >= -1 && _proj.z <= 1;
      const sx = (_proj.x * 0.5 + 0.5) * w;
      const sy = (-_proj.y * 0.5 + 0.5) * h;

      if (!inFront || sx < 12 || sx > w - 12 || sy < 12 || sy > h - 12) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const [ox, oy] = LABEL_OFFSETS_PX[spec.id];
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${Math.round(sx + ox)}px, ${Math.round(sy + oy)}px, 0) translate(-50%, -100%)`;
    }
  }

  private advanceCameraTransition(dt: number) {
    if (!this.transitionActive) return;
    const lambda = 7.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, lambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, lambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, lambda, dt);

    this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLookAt.x, lambda, dt);
    this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLookAt.y, lambda, dt);
    this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLookAt.z, lambda, dt);

    if (
      this.camera.position.distanceToSquared(_targetCamPos) < 0.0008 &&
      this.controls.target.distanceToSquared(_targetLookAt) < 0.0008
    ) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetLookAt);
      this.transitionActive = false;
    }
  }

  private renderOnce(dt: number) {
    if (this.disposed || this.contextLost) return;
    this.advanceCameraTransition(dt);
    this.controls.update();
    this.updatePulses(dt);
    this.renderer.render(this.scene, this.camera);
    this.updateLabelProjections();
  }

  private gpuTick = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;
    this.renderOnce(dt);
    this.frameId = requestAnimationFrame(this.gpuTick);
  };

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 90);
    }
  }

  private requestRender() {
    if (this.disposed || this.contextLost) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame((now) => {
      if (this.disposed) return;
      this.renderDirty = false;
      const dt = this.isPlaying ? Math.min(0.28, Math.max(0.06, (now - this.lastTickMs) / 1000)) : 0.03;
      this.lastTickMs = now;
      this.renderOnce(dt);
      this.afterDraw(() => {
        this.renderBusy = false;
        if (!this.disposed && (this.renderDirty || this.isPlaying)) {
          this.requestRender();
        }
      });
    });
  }

  private raycastNode(clientX: number, clientY: number): NodeId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    _mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.nodeId as NodeId | undefined) ?? null;
  }

  private handlePointerDown = (event: PointerEvent) => {
    this.pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent) => {
    if (!this.pointerDownPos) return;
    const dist = Math.hypot(event.clientX - this.pointerDownPos.x, event.clientY - this.pointerDownPos.y);
    this.pointerDownPos = null;
    if (dist > 6) return; // User was orbiting/panning
    const hitId = this.raycastNode(event.clientX, event.clientY);
    if (hitId) {
      this.onSelectNode(hitId);
    }
  };

  private handlePointerMove = (event: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastHoverCheckMs < 48) return;
    this.lastHoverCheckMs = now;
    const hitId = this.raycastNode(event.clientX, event.clientY);
    if (hitId !== this.hoveredNodeId) {
      this.hoveredNodeId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this.syncVisualState();
      this.onHoverNode(hitId);
      if (this.isSoftwareGl && !this.isPlaying) {
        this.requestRender();
      }
    }
  };

  private handlePointerLeave = () => {
    if (this.hoveredNodeId !== null) {
      this.hoveredNodeId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.syncVisualState();
      this.onHoverNode(null);
      if (this.isSoftwareGl && !this.isPlaying) {
        this.requestRender();
      }
    }
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.updateLabelProjections();
    if (this.isSoftwareGl) {
      this.requestRender();
    }
  };

  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.onContextLostCb?.();
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.onContextRestoredCb?.();
    if (this.isSoftwareGl) {
      this.requestRender();
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.dispose();
    this.envRT.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
