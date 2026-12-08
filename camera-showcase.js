import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

(() => {
    const host = document.querySelector("#camera-stage");
    const frame = document.querySelector("#camera-sequence");
    if (!host || !frame) return;

    const isAndroid = /Android/i.test(navigator.userAgent || "");
    const lowMemory = typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4;
    const fewCores = typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 4;
    const lowEndDevice = lowMemory || fewCores;
    const touchDevice = window.matchMedia("(pointer: coarse)").matches;
    const maxPixelRatio = isAndroid
        ? (lowEndDevice ? 1.3 : 1.6)
        : 2.25;
    const frameInterval = 1000 / (isAndroid || lowEndDevice || touchDevice ? 30 : 60);

    let renderer;

    try {
        renderer = new THREE.WebGLRenderer({
            alpha: true,
            antialias: true,
            powerPreference: "high-performance"
        });
        // Android uses a smaller drawing buffer; model geometry and materials stay unchanged.
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.18;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        host.appendChild(renderer.domElement);
    } catch (error) {
        frame.classList.add("is-fallback");
        console.warn("3D camera renderer unavailable; showing the high-resolution camera render.", error);
        return;
    }

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = new RoomEnvironment();

    function addStudioPanel(color, intensity, position, width, height) {
        const material = new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(intensity),
            side: THREE.DoubleSide
        });
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
        panel.position.set(position[0], position[1], position[2]);
        panel.lookAt(0, 0, 0);
        studio.add(panel);
    }

    addStudioPanel(0xffe5cc, 5, [-3, 4, 3], 3, 5);
    addStudioPanel(0xff8c25, 6, [3, 1, -4], 2, 5);
    addStudioPanel(0xdcecff, 3, [-4, 0, -2], 1, 4);
    scene.environment = pmrem.fromScene(studio, 0.025).texture;
    studio.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const cameraTarget = new THREE.Vector3(0.55, 0, 0);

    function light(color, intensity, position) {
        const lamp = new THREE.DirectionalLight(color, intensity);
        lamp.position.set(position[0], position[1], position[2]);
        scene.add(lamp);
        return lamp;
    }

    light(0xfff0df, 2.8, [-3, 5, 4]);
    const warmRim = light(0xff992b, 4.8, [2, 0, -4]);
    light(0xd6eaff, 1.6, [-5, 1, 2]);
    light(0xffcb8e, 1.2, [2, -3, 3]);
    scene.add(new THREE.AmbientLight(0xffdfb9, 0.2));

    const glowMaterials = [];
    const localLights = [];
    const emissiveMaterials = new Map();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let mixer = null;
    let previousFrame = performance.now();
    let lastRenderedFrame = 0;
    let elapsed = 0;
    let heroIsVisible = !("IntersectionObserver" in window);
    let modelIsReady = false;
    let animationLoopIsActive = false;

    function makeGlowTexture() {
        const glowCanvas = document.createElement("canvas");
        glowCanvas.width = 128;
        glowCanvas.height = 128;
        const context = glowCanvas.getContext("2d");
        const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
        gradient.addColorStop(0, "rgba(255,230,175,1)");
        gradient.addColorStop(0.13, "rgba(255,170,65,.7)");
        gradient.addColorStop(0.4, "rgba(255,104,10,.16)");
        gradient.addColorStop(1, "rgba(255,90,0,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(glowCanvas);
    }

    const glowTexture = makeGlowTexture();

    function addGlow(parent, x, y, z, size, opacity) {
        const material = new THREE.SpriteMaterial({
            map: glowTexture,
            color: 0xffbd6a,
            transparent: true,
            opacity,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false
        });
        const sprite = new THREE.Sprite(material);
        sprite.position.set(x, y, z);
        sprite.scale.set(size, size, 1);
        parent.add(sprite);
        glowMaterials.push({ material, opacity });
    }

    function resizeRenderer() {
        const width = host.clientWidth;
        const height = host.clientHeight;
        if (!width || !height) return;

        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.fov = camera.aspect < 1.08 ? 37 : 32;
        camera.position.set(-2.45, 1.72, 6.8);
        camera.lookAt(cameraTarget);
        camera.updateProjectionMatrix();
    }

    const resizeObserver = new ResizeObserver(resizeRenderer);
    resizeObserver.observe(host);
    resizeRenderer();

    function animate(now) {
        if (!heroIsVisible || document.hidden) return;
        if (now - lastRenderedFrame < frameInterval) return;

        const delta = Math.min((now - previousFrame) / 1000, 0.05);
        previousFrame = now;
        lastRenderedFrame = now;
        elapsed += delta;

        if (mixer && !reduceMotion) mixer.update(delta);

        const pulse = reduceMotion ? 1 : 0.91 + Math.sin(elapsed * 2.5) * 0.09;
        warmRim.intensity = 4.8 * pulse;
        for (const item of glowMaterials) {
            item.material.opacity = item.opacity * pulse;
        }
        for (const item of localLights) {
            item.light.intensity = item.intensity * pulse;
        }
        for (const [material, intensity] of emissiveMaterials) {
            material.emissiveIntensity = intensity * pulse;
        }
        renderer.render(scene, camera);
    }

    function syncAnimationLoop() {
        const shouldRun = modelIsReady && heroIsVisible && !document.hidden;
        if (shouldRun === animationLoopIsActive) return;

        animationLoopIsActive = shouldRun;
        if (shouldRun) {
            // Reset timing after a pause so the animation never jumps forward.
            previousFrame = performance.now();
            lastRenderedFrame = 0;
            renderer.setAnimationLoop(animate);
        } else {
            renderer.setAnimationLoop(null);
        }
    }

    if ("IntersectionObserver" in window) {
        const visibilityObserver = new IntersectionObserver((entries) => {
            heroIsVisible = entries.some((entry) => entry.isIntersecting);
            syncAnimationLoop();
        }, { threshold: 0.01 });
        visibilityObserver.observe(frame);
    }

    document.addEventListener("visibilitychange", syncAnimationLoop);

    const loader = new GLTFLoader();
    loader.load(
        "models/sss-camera-v2.glb",
        (gltf) => {
            scene.add(gltf.scene);

            const ledRing = gltf.scene.getObjectByName("03_IR_LED_Ring");
            const processor = gltf.scene.getObjectByName("05_AI_Processor");

            if (ledRing) {
                for (let index = 0; index < 20; index += 1) {
                    const angle = index * Math.PI / 10;
                    addGlow(ledRing, -0.216, 0.535 * Math.cos(angle), 0.535 * Math.sin(angle), 0.24, 0.62);
                }
                const ledLight = new THREE.PointLight(0xffa43d, 3.2, 3, 2);
                ledLight.position.set(-0.3, 0, 0);
                ledRing.add(ledLight);
                localLights.push({ light: ledLight, intensity: 3.2 });
            }

            if (processor) {
                addGlow(processor, -0.2, 0, 0, 0.65, 0.48);
                const processorLight = new THREE.PointLight(0xffa43d, 2.3, 3, 2);
                processorLight.position.set(-0.3, 0, 0);
                processor.add(processorLight);
                localLights.push({ light: processorLight, intensity: 2.3 });
            }

            gltf.scene.traverse((object) => {
                if (!object.isMesh) return;
                const materials = Array.isArray(object.material) ? object.material : [object.material];
                for (const material of materials) {
                    if (material?.emissive && material.emissiveIntensity > 0 && material.emissive.getHex() !== 0) {
                        emissiveMaterials.set(material, material.emissiveIntensity);
                    }
                }
            });

            if (gltf.animations.length) {
                mixer = new THREE.AnimationMixer(gltf.scene);
                const action = mixer.clipAction(gltf.animations[0]);
                action.setLoop(THREE.LoopRepeat, Infinity);
                action.play();
                if (reduceMotion) action.paused = true;
            }

            resizeRenderer();
            frame.classList.add("is-ready");
            modelIsReady = true;
            syncAnimationLoop();
        },
        undefined,
        (error) => {
            frame.classList.add("is-fallback");
            console.warn("Could not load the 3D security camera; showing the high-resolution camera render.", error);
        }
    );
})();
