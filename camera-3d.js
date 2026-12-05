import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const host = document.getElementById("camera-3d");
const frame = host?.closest(".camera-image-wrap");

if (host && frame && !host.dataset.started) {
    host.dataset.started = "true";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 2, 0.05, 100);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    let animationStart = null;
    const modelGroup = new THREE.Group();

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffe7ca, 0x29180d, 2.2));

    const keyLight = new THREE.DirectionalLight(0xffe5c2, 3.1);
    keyLight.position.set(3.5, 4.5, 6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xff9e48, 3.8, 12);
    rimLight.position.set(-3, 1, -1);
    scene.add(rimLight);

    const lensLight = new THREE.PointLight(0xffc26f, 2.8, 8);
    lensLight.position.set(1.4, .4, 4.2);
    scene.add(lensLight);

    const smooth = (value) => {
        const t = THREE.MathUtils.clamp(value, 0, 1);
        return t * t * (3 - 2 * t);
    };

    function resize() {
        const width = Math.max(host.clientWidth, 1);
        const height = Math.max(host.clientHeight, 1);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
    }

    const resizeObserver = "ResizeObserver" in window ? new ResizeObserver(resize) : null;
    if (resizeObserver) resizeObserver.observe(host);
    else window.addEventListener("resize", resize, { passive: true });

    function fitCamera(model) {
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const largest = Math.max(size.x, size.y, size.z);

        model.position.sub(center);
        modelGroup.add(model);
        scene.add(modelGroup);
        modelGroup.scale.setScalar(1.08);

        const viewDirection = new THREE.Vector3(.78, .34, .68).normalize();
        const viewUp = new THREE.Vector3(0, 1, 0);
        const viewRight = new THREE.Vector3().crossVectors(viewDirection, viewUp).normalize();
        const projectedUp = new THREE.Vector3().crossVectors(viewRight, viewDirection).normalize();
        const projectedHeight = Math.abs(projectedUp.x) * size.x + Math.abs(projectedUp.y) * size.y + Math.abs(projectedUp.z) * size.z;
        const projectedWidth = Math.abs(viewRight.x) * size.x + Math.abs(viewRight.y) * size.y + Math.abs(viewRight.z) * size.z;
        const verticalDistance = projectedHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
        const horizontalDistance = projectedWidth / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
        const distance = Math.max(verticalDistance, horizontalDistance, largest * .9) * .9;

        camera.position.copy(viewDirection.multiplyScalar(distance));
        camera.lookAt(0, 0, 0);
        camera.near = Math.max(.01, distance / 150);
        camera.far = distance * 30;
        camera.updateProjectionMatrix();
        resize();
        return model;
    }

    function prepareLed(node, index) {
        if (!node.material) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        const ledMaterials = materials.map((material) => {
            const copy = material.clone();
            if (copy.emissive) {
                copy.emissive.set("#ff9d3e");
                copy.emissiveIntensity = .55;
            }
            return copy;
        });
        node.material = Array.isArray(node.material) ? ledMaterials : ledMaterials[0];
        node.userData.ledIndex = index;
    }

    const loader = new GLTFLoader();

    loader.load(
        "models/sss_camera.glb",
        (gltf) => {
            const model = gltf.scene;
            const parts = [];
            const ledNodes = [];
            const shell = model.getObjectByName("Outer_sunshield");
            const shellBasePosition = shell?.position.clone();
            const shellBaseRotation = shell?.rotation.clone();

            model.traverse((node) => {
                if (!node.isMesh || !node.name) return;
                node.castShadow = true;
                node.receiveShadow = true;
                node.userData.basePosition = node.position.clone();
                node.userData.baseRotation = node.rotation.clone();

                if (/^LED_\d+/.test(node.name)) {
                    prepareLed(node, ledNodes.length);
                    ledNodes.push(node);
                }

                const isLed = /^LED_\d+/.test(node.name);
                const isCircuit = /^Circuit_/.test(node.name);
                const isCore = /^(Processor_board|AI_chip)$/.test(node.name);
                const isOptics = /^(LED_ring|Lens_barrel|Front_bezel|Optical_glass)$/.test(node.name);

                if (isCircuit || isCore || isOptics || isLed) {
                    const basePosition = node.position.clone();
                    const startPosition = basePosition.clone();

                    if (isCircuit) {
                        startPosition.x *= .78;
                        startPosition.y *= .78;
                        startPosition.z = -.11;
                    } else if (node.name === "Processor_board") {
                        startPosition.z = -.31;
                    } else if (node.name === "AI_chip") {
                        startPosition.z = -.2;
                    } else if (node.name === "LED_ring") {
                        startPosition.z = -.13;
                    } else if (isLed) {
                        startPosition.x *= .76;
                        startPosition.y *= .76;
                        startPosition.z = -.04;
                    } else if (node.name === "Lens_barrel") {
                        startPosition.z = .18;
                    } else if (node.name === "Front_bezel") {
                        startPosition.z = .25;
                    } else if (node.name === "Optical_glass") {
                        startPosition.z = .3;
                    }

                    node.position.copy(startPosition);
                    parts.push({
                        node,
                        name: node.name,
                        startPosition,
                        basePosition,
                        baseRotation: node.rotation.clone(),
                        delay: isCircuit ? .22 : isCore ? (node.name === "AI_chip" ? .36 : .12) : isLed ? .56 + node.userData.ledIndex * .012 : isOptics ? ({ LED_ring: .48, Lens_barrel: .72, Front_bezel: .88, Optical_glass: 1.02 }[node.name] ?? .5) : 0,
                        duration: isCircuit ? .68 : isLed ? .72 : .88,
                    });
                }
            });

            fitCamera(model);
            frame.classList.add("is-ready");

            const hero = host.closest(".hero");
            if (hero && !reducedMotion) {
                hero.addEventListener("pointermove", (event) => {
                    const rect = hero.getBoundingClientRect();
                    pointer.targetX = ((event.clientX - rect.left) / rect.width - .5) * .1;
                    pointer.targetY = ((event.clientY - rect.top) / rect.height - .5) * .06;
                }, { passive: true });
                hero.addEventListener("pointerleave", () => {
                    pointer.targetX = 0;
                    pointer.targetY = 0;
                }, { passive: true });
            }

            if (reducedMotion) {
                for (const part of parts) part.node.position.copy(part.basePosition);
            }

            function render(now) {
                if (!host.isConnected) {
                    resizeObserver?.disconnect();
                    if (!resizeObserver) window.removeEventListener("resize", resize);
                    renderer.dispose();
                    return;
                }

                if (animationStart === null) animationStart = now;
                const elapsed = reducedMotion ? 3.5 : (now - animationStart) / 1000;

                for (const part of parts) {
                    const progress = reducedMotion ? 1 : smooth((elapsed - part.delay) / part.duration);
                    part.node.position.lerpVectors(part.startPosition, part.basePosition, progress);

                    const turnStart = part.delay + part.duration;
                    const turn = reducedMotion ? 0 : THREE.MathUtils.clamp((elapsed - turnStart) / 1.05, 0, 1);
                    const spinAxis = /^LED_\d+/.test(part.name) ? "y" : "z";
                    const spin = turn * Math.PI * 2;
                    const idle = reducedMotion ? 0 : Math.sin(elapsed * .72 + part.delay * 2) * .035;
                    part.node.rotation.copy(part.baseRotation);
                    part.node.rotation[spinAxis] += spin + idle;
                }

                if (shell && shellBasePosition && shellBaseRotation) {
                    const shellLift = reducedMotion ? 0 : smooth((elapsed - .08) / .9);
                    shell.position.copy(shellBasePosition);
                    shell.position.y += shellLift * .2;
                    shell.rotation.copy(shellBaseRotation);
                    shell.rotation.x -= shellLift * .045;
                }

                for (const led of ledNodes) {
                    const phase = (elapsed * 1.8 + led.userData.ledIndex * .12) % (Math.PI * 2);
                    const glow = .35 + (Math.sin(phase) + 1) * .45;
                    const mats = Array.isArray(led.material) ? led.material : [led.material];
                    for (const material of mats) {
                        if (material.emissiveIntensity !== undefined) material.emissiveIntensity = glow;
                    }
                }

                pointer.x += (pointer.targetX - pointer.x) * .035;
                pointer.y += (pointer.targetY - pointer.y) * .035;
                modelGroup.rotation.y = Math.sin(elapsed * .36) * .035 + pointer.x;
                modelGroup.rotation.x = pointer.y;
                lensLight.intensity = 2.2 + (Math.sin(elapsed * 2.2) + 1) * .45;

                renderer.render(scene, camera);
                requestAnimationFrame(render);
            }

            requestAnimationFrame(render);
        },
        undefined,
        (error) => {
            console.warn("3D camera model could not be loaded. Showing the static fallback image.", error);
        }
    );
}
