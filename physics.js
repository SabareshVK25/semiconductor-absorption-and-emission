// physics.js — Physics engine with direct/indirect bandgap differentiation

function calcPhotonEnergy(wl) {
    return 1240 / wl; // eV
}

function calcBandgap(mat, T) {
    // Varshni equation: Eg(T) = Eg0 - (alpha * T^2) / (T + beta)
    const { Eg0, alpha, beta } = mat;
    return Eg0 - (alpha * T * T) / (T + beta);
}

function calcFrequency(wl) {
    const c = 3e8;
    return c / (wl * 1e-9); // Hz
}

function calcAbsorptionCoeff(E, Eg, matType) {
    if (E < Eg) return 0;

    const deltaE = E - Eg;

    if (matType === 'direct') {
        // Direct: alpha ∝ sqrt(E - Eg) — sharp onset, high coefficient
        return Math.sqrt(deltaE) * 2e5; // cm^-1
    } else {
        // Indirect: alpha ∝ (E - Eg)^2 — gradual onset (phonon-assisted)
        // Much weaker absorption than direct at same excess energy
        return Math.pow(deltaE, 2) * 5e5; // cm^-1
    }
}

function calcEfficiency(E, Eg, matType) {
    if (E < Eg) return 0;

    const rawEff = (Eg / E) * 100;

    if (matType === 'direct') {
        // Direct: high radiative efficiency (ideal for LEDs/lasers)
        return rawEff;
    } else {
        // Indirect: most energy lost as heat via phonons, not light
        // Radiative efficiency is a small fraction (~1%) of theoretical
        return rawEff * 0.01;
    }
}

function calcEmissionWavelength(Eg) {
    return 1240 / Eg; // nm
}

function getRecombinationType(matType) {
    if (matType === 'direct') {
        return 'radiative';    // emits photon
    } else {
        return 'non-radiative'; // emits heat via phonons
    }
}

function calcPhononInfo(matType, excess) {
    // Indirect gap materials require phonon assistance for momentum conservation
    if (matType === 'indirect') {
        // Typical Si phonon energy ~63 meV (transverse optical phonon)
        const phononEnergy = 0.063; // eV
        const phononsRequired = Math.ceil(excess / phononEnergy);
        return { required: true, energy: phononEnergy, count: phononsRequired };
    }
    return { required: false, energy: 0, count: 0 };
}

function runPhysics(wl, matKey, T) {
    const mat = MATERIALS[matKey];
    const E = calcPhotonEnergy(wl);
    const Eg = calcBandgap(mat, T);
    const absorbed = E >= Eg;
    const excess = Math.max(0, E - Eg);
    const freq = calcFrequency(wl);
    const alpha = calcAbsorptionCoeff(E, Eg, mat.type);
    const eff = calcEfficiency(E, Eg, mat.type);
    const recombType = getRecombinationType(mat.type);
    const phononInfo = calcPhononInfo(mat.type, excess);

    // Only direct bandgap materials emit light
    const emitsLight = absorbed && mat.type === 'direct';
    const emWl = emitsLight ? calcEmissionWavelength(Eg) : null;

    return {
        E, Eg, absorbed,
        excess, freq, eff,
        alpha, emWl,
        emitsLight,
        recombType,
        phononInfo,
        mat
    };
}
// animation.js — Three.js scene + GSAP animation with direct/indirect differentiation

let renderer, scene, camera, animTimeline;
let objects = {};

function initThree(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    renderer.shadowMap.enabled = true;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.fog = new THREE.Fog(0x000000, 20, 60);

    camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
    camera.position.set(0, 2, 12);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0x111111, 1));

    // Semiconductor block
    const blockGeo = new THREE.BoxGeometry(4, 2, 1.5);
    const blockMat = new THREE.MeshStandardMaterial({
        color: 0x444444, roughness: 0.8, metalness: 0.3,
        transparent: true, opacity: 0
    });
    const block = new THREE.Mesh(blockGeo, blockMat);
    block.position.set(2, 0, 0);
    scene.add(block);
    objects.block = block;

    const edgeMat = new THREE.LineBasicMaterial({ color: 0x333333, transparent: true, opacity: 0 });
    const wireframe = new THREE.LineSegments(new THREE.EdgesGeometry(blockGeo), edgeMat);
    wireframe.position.copy(block.position);
    scene.add(wireframe);
    objects.wireframe = wireframe;

    // Incoming photon sphere
    const photonMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffffff,
        emissiveIntensity: 1, transparent: true, opacity: 0
    });
    const photon = new THREE.Mesh(new THREE.SphereGeometry(0.25, 32, 32), photonMat);
    photon.position.set(-8, 0, 0);
    scene.add(photon);
    objects.photon = photon;

    const photonLight = new THREE.PointLight(0xffffff, 0, 8);
    photonLight.position.set(-8, 0, 0);
    scene.add(photonLight);
    objects.photonLight = photonLight;

    // Band structure group
    const bandGroup = new THREE.Group();
    bandGroup.visible = false;
    scene.add(bandGroup);
    objects.bandGroup = bandGroup;

    // Valence band
    const vbMat = new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide, transparent: true, opacity: 0 });
    const vb = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.3), vbMat);
    vb.position.set(0, -1, 0);
    vb.rotation.x = -Math.PI / 2;
    bandGroup.add(vb);
    objects.vb = vb;

    // Conduction band
    const cbMat = new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide, transparent: true, opacity: 0 });
    const cb = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.3), cbMat);
    cb.position.set(0, 1, 0);
    cb.rotation.x = -Math.PI / 2;
    bandGroup.add(cb);
    objects.cb = cb;

    // ── INDIRECT: offset conduction band minimum ──
    // In indirect gap, the CBM is at a different k-point than VBM
    // We represent this by a shifted secondary band marker
    const cbIndirectMat = new THREE.MeshBasicMaterial({
        color: 0x222222, side: THREE.DoubleSide, transparent: true, opacity: 0
    });
    const cbIndirect = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.15), cbIndirectMat);
    cbIndirect.position.set(1.2, 0.6, 0); // offset = different k-point
    cbIndirect.rotation.x = -Math.PI / 2;
    bandGroup.add(cbIndirect);
    objects.cbIndirect = cbIndirect;

    // Phonon arrow representation (for indirect)
    // Small sphere that represents phonon momentum transfer
    const phononMat = new THREE.MeshStandardMaterial({
        color: 0x555555, emissive: 0x333333,
        emissiveIntensity: 1, transparent: true, opacity: 0
    });
    const phononSphere = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), phononMat);
    phononSphere.position.set(0.6, -0.2, 0);
    bandGroup.add(phononSphere);
    objects.phononSphere = phononSphere;

    // Electron
    const eMat = new THREE.MeshStandardMaterial({
        color: 0x888888, emissive: 0x888888,
        emissiveIntensity: 0.5, transparent: true, opacity: 0
    });
    const electron = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), eMat);
    electron.position.set(0, -1, 0);
    bandGroup.add(electron);
    objects.electron = electron;

    // Emitted photon (direct only)
    const emMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffffff,
        emissiveIntensity: 2, transparent: true, opacity: 0
    });
    const emPhoton = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), emMat);
    emPhoton.position.set(0, 1, 0);
    bandGroup.add(emPhoton);
    objects.emPhoton = emPhoton;

    const emLight = new THREE.PointLight(0xffffff, 0, 5);
    emLight.position.set(0, 1, 0);
    bandGroup.add(emLight);
    objects.emLight = emLight;

    // Heat glow (indirect non-radiative, orange-ish)
    const heatMat = new THREE.MeshStandardMaterial({
        color: 0x442200, emissive: 0x331100,
        emissiveIntensity: 2, transparent: true, opacity: 0
    });
    const heatGlow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), heatMat);
    heatGlow.position.set(0, -1, 0);
    bandGroup.add(heatGlow);
    objects.heatGlow = heatGlow;

    const heatLight = new THREE.PointLight(0x331100, 0, 4);
    heatLight.position.set(0, -1, 0);
    bandGroup.add(heatLight);
    objects.heatLight = heatLight;

    // Grid floor
    const grid = new THREE.GridHelper(30, 30, 0x111111, 0x0a0a0a);
    grid.position.y = -3;
    scene.add(grid);

    (function render() {
        requestAnimationFrame(render);
        renderer.render(scene, camera);
    })();

    window.addEventListener('resize', () => {
        renderer.setSize(canvas.clientWidth, canvas.clientHeight);
        camera.aspect = canvas.clientWidth / canvas.clientHeight;
        camera.updateProjectionMatrix();
    });
}

function setSceneLabel(text, color) {
    const el = document.getElementById('scene-label');
    if (color) el.style.color = color;
    gsap.to(el, {
        opacity: 0, duration: 0.3, onComplete: () => {
            el.textContent = text;
            gsap.to(el, { opacity: 1, duration: 0.4 });
        }
    });
}

function setHudPhase(text) {
    document.getElementById('hud-phase').textContent = text;
}

function setProgress(pct) {
    document.getElementById('anim-progress-bar').style.width = pct + '%';
}

function runAnimation(params, onComplete) {
    const { wl, physics } = params;
    const { absorbed, emitsLight, mat } = physics;
    const isDirect = mat.type === 'direct';

    // Set incoming photon color
    const pColor = wlToThreeColor(wl);
    objects.photon.material.color.set(pColor);
    objects.photon.material.emissive.set(pColor);
    objects.photonLight.color.set(pColor);

    // Set emitted photon color (direct only)
    if (emitsLight && physics.emWl) {
        const emColor = wlToThreeColor(physics.emWl);
        objects.emPhoton.material.color.set(emColor);
        objects.emPhoton.material.emissive.set(emColor);
        objects.emLight.color.set(emColor);
    }

    const tl = gsap.timeline({ onComplete: () => onComplete() });
    animTimeline = tl;

    // ── Scene 1: Setup ──
    tl.add(() => {
        setHudPhase('Scene Setup');
        setProgress(5);
        setSceneLabel(
            isDirect
                ? 'Direct Bandgap Semiconductor'
                : 'Indirect Bandgap Semiconductor',
            '#fff'
        );
    })
        .to(objects.block.material, { opacity: 0.9, duration: 1.2, ease: 'power2.out' })
        .to(objects.wireframe.material, { opacity: 0.5, duration: 1 }, '<')
        .to(camera.position, { x: 0, y: 2, z: 10, duration: 1.5, ease: 'power2.inOut' }, '<');

    // ── Scene 2: Photon incoming ──
    tl.add(() => { setHudPhase('Photon Incoming'); setProgress(25); setSceneLabel('Photon Approaching \u2192', '#fff'); })
        .to(objects.photon.material, { opacity: 1, duration: 0.5 })
        .to(objects.photonLight, { intensity: 3, duration: 0.5 }, '<')
        .to(objects.photon.position, { x: 0, duration: 2.5, ease: 'power1.inOut' }, '<0.3')
        .to(objects.photonLight.position, { x: 0, duration: 2.5, ease: 'power1.inOut' }, '<');

    // ── Scene 3: Zoom inside ──
    tl.add(() => {
        setHudPhase('Band Structure');
        setProgress(50);
        setSceneLabel(
            isDirect
                ? 'Direct Gap: VBM \u2261 CBM (same k-point)'
                : 'Indirect Gap: VBM \u2260 CBM (different k-points)',
            '#fff'
        );
    })
        .to(objects.block.material, { opacity: 0.15, duration: 0.8 })
        .to(objects.wireframe.material, { opacity: 0.1, duration: 0.8 }, '<')
        .to(objects.photon.material, { opacity: 0, duration: 0.5 }, '<')
        .to(objects.photonLight, { intensity: 0, duration: 0.5 }, '<')
        .to(camera.position, { x: 2, y: 0, z: 4, duration: 1.5, ease: 'power2.inOut' }, '<')
        .add(() => { objects.bandGroup.visible = true; })
        .to([objects.vb.material, objects.cb.material], { opacity: 0.7, duration: 0.8 });

    if (!isDirect) {
        // Show offset CBM for indirect
        tl.to(objects.cbIndirect.material, { opacity: 0.5, duration: 0.6 }, '<0.3');
    }

    tl.to(objects.electron.material, { opacity: 1, duration: 0.6 }, '<0.2')
        .add(() => { setProgress(65); })
        .to({}, { duration: 1 });

    // ── Scene 4: No absorption ──
    if (!absorbed) {
        tl.add(() => {
            setHudPhase('No Absorption');
            setProgress(75);
            setSceneLabel('\u2717 No Absorption \u2014 Photon Passes Through', '#fff');
        })
            .to(objects.photon.material, { opacity: 0.7, duration: 0.3 })
            .to(objects.photonLight, { intensity: 1, duration: 0.3 }, '<')
            .to(objects.photon.position, { x: 8, duration: 1.8, ease: 'power1.in' })
            .to(objects.photonLight.position, { x: 8, duration: 1.8, ease: 'power1.in' }, '<')
            .to(objects.photon.material, { opacity: 0, duration: 0.5 }, '<0.8');

    } else if (isDirect) {
        // ── Scene 4A: DIRECT absorption ──
        tl.add(() => {
            setHudPhase('Direct Absorption');
            setProgress(75);
            setSceneLabel('\u26A1 Direct Absorption — No Phonon Needed', '#fff');
        })
            // Electron jumps straight up — same k-point
            .to(objects.electron.position, { y: 1, duration: 0.5, ease: 'back.out(1.5)' })
            .to(objects.electron.material, { emissiveIntensity: 2, duration: 0.3 }, '<')
            // Camera flash
            .to(camera, { fov: 48, duration: 0.15, ease: 'power2.out', onUpdate: () => camera.updateProjectionMatrix() })
            .to(camera, { fov: 50, duration: 0.3, ease: 'power2.in', onUpdate: () => camera.updateProjectionMatrix() })

            // ── Scene 5A: DIRECT radiative emission ──
            .add(() => {
                setHudPhase('Radiative Emission');
                setProgress(88);
                setSceneLabel('\u2726 Direct Emission — Photon Released', '#fff');
            })
            .to({}, { duration: 0.5 })
            // Electron falls back
            .to(objects.electron.position, { y: -1, duration: 0.8, ease: 'power2.in' })
            .to(objects.electron.material, { emissiveIntensity: 0.5, duration: 0.3 }, '<0.5')
            // Photon emitted
            .to(objects.emPhoton.material, { opacity: 1, duration: 0.3 })
            .to(objects.emLight, { intensity: 2, duration: 0.3 }, '<')
            .to(objects.emPhoton.position, { x: 3, y: 0, duration: 1.2, ease: 'power2.in' })
            .to(objects.emLight.position, { x: 3, duration: 1.2, ease: 'power2.in' }, '<')
            .to(objects.emPhoton.material, { opacity: 0, duration: 0.4 }, '<0.8')
            .to(objects.emLight, { intensity: 0, duration: 0.4 }, '<');

    } else {
        // ── Scene 4B: INDIRECT absorption (phonon-assisted) ──
        tl.add(() => {
            setHudPhase('Phonon-Assisted Absorption');
            setProgress(75);
            setSceneLabel('\u29D7 Indirect Absorption — Phonon Assists', '#fff');
        })
            // Phonon appears to provide momentum
            .to(objects.phononSphere.material, { opacity: 1, duration: 0.4 })
            // Electron moves diagonally — changes both energy AND momentum (k-vector)
            // x shifts toward CBM offset position (1.2), y rises to CB level (0.6)
            .to(objects.electron.position, { x: 1.2, y: 0.6, duration: 0.9, ease: 'power1.inOut' })
            .to(objects.electron.material, { emissiveIntensity: 1.5, duration: 0.4 }, '<')
            .to(objects.phononSphere.material, { opacity: 0, duration: 0.3 }, '<0.6')
            .add(() => {
                setSceneLabel('\u29D7 Electron at Indirect CBM (shifted k-point)', '#fff');
            })
            .to({}, { duration: 0.8 })

            // ── Scene 5B: INDIRECT non-radiative recombination ──
            .add(() => {
                setHudPhase('Non-Radiative Recombination');
                setProgress(88);
                setSceneLabel('\u2601 Non-Radiative — Heat Released via Phonons', '#fff');
            })
            .to({}, { duration: 0.5 })
            // Electron falls back to VBM (also diagonal — back to k=0)
            .to(objects.electron.position, { x: 0, y: -1, duration: 1.0, ease: 'power2.in' })
            .to(objects.electron.material, { emissiveIntensity: 0.5, duration: 0.4 }, '<0.5')
            // Heat glow instead of photon
            .to(objects.heatGlow.material, { opacity: 0.9, duration: 0.4 })
            .to(objects.heatLight, { intensity: 1.5, duration: 0.4 }, '<')
            .to(objects.heatGlow.material, { opacity: 0, duration: 0.8 })
            .to(objects.heatLight, { intensity: 0, duration: 0.8 }, '<');
    }

    tl.add(() => { setProgress(100); setSceneLabel('Simulation Complete', '#fff'); setHudPhase('Done'); });
    tl.to({}, { duration: 0.8 });
}

function skipAnimation(onComplete) {
    if (animTimeline) animTimeline.kill();
    if (camera) {
        camera.position.set(0, 2, 12);
        camera.fov = 50;
        camera.updateProjectionMatrix();
    }
    setProgress(100);
    setHudPhase('Skipped');
    onComplete();
}

function resetScene() {
    if (objects.block) objects.block.material.opacity = 0;
    if (objects.wireframe) objects.wireframe.material.opacity = 0;
    if (objects.photon) {
        objects.photon.material.opacity = 0;
        objects.photon.position.set(-8, 0, 0);
    }
    if (objects.photonLight) {
        objects.photonLight.intensity = 0;
        objects.photonLight.position.set(-8, 0, 0);
    }
    if (objects.bandGroup) objects.bandGroup.visible = false;
    if (objects.vb) objects.vb.material.opacity = 0;
    if (objects.cb) objects.cb.material.opacity = 0;
    if (objects.cbIndirect) objects.cbIndirect.material.opacity = 0;
    if (objects.phononSphere) objects.phononSphere.material.opacity = 0;
    if (objects.electron) {
        objects.electron.position.set(0, -1, 0);
        objects.electron.material.opacity = 0;
        objects.electron.material.emissiveIntensity = 0.5;
    }
    if (objects.emPhoton) {
        objects.emPhoton.material.opacity = 0;
        objects.emPhoton.position.set(0, 1, 0);
    }
    if (objects.emLight) {
        objects.emLight.intensity = 0;
        objects.emLight.position.set(0, 1, 0);
    }
    if (objects.heatGlow) objects.heatGlow.material.opacity = 0;
    if (objects.heatLight) objects.heatLight.intensity = 0;
    if (camera) {
        camera.position.set(0, 2, 12);
        camera.fov = 50;
        camera.updateProjectionMatrix();
    }
    document.getElementById('anim-progress-bar').style.width = '0%';
    document.getElementById('scene-label').style.opacity = '0';
    document.getElementById('hud-phase').textContent = 'Initializing';
}