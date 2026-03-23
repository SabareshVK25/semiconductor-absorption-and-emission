// main.js — Application controller

let currentParams = {};

// ── Screen management ──
const screens = {
    input: document.getElementById('screen-input'),
    anim: document.getElementById('screen-anim'),
    output: document.getElementById('screen-output')
};

function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
}

function setStatus(text, active) {
    document.getElementById('status-text').textContent = text;
    document.getElementById('status-dot').classList.toggle('active', !!active);
}

// ── Loading overlay ──
function showLoading(cb) {
    const overlay = document.getElementById('loading-overlay');
    const bar = document.getElementById('loading-bar');

    overlay.classList.add('show');

    // Reset and re-trigger the bar animation
    bar.style.animation = 'none';
    void bar.offsetWidth; // force reflow
    bar.style.animation = 'loadFill 1.0s ease-in-out forwards';

    setTimeout(() => {
        overlay.classList.remove('show');
        cb();
    }, 1100);
}

// ── Live input preview ──
function updateInputPreview() {
    const wl = parseInt(document.getElementById('wl-slider').value);
    const T = parseInt(document.getElementById('temp-slider').value);
    const matKey = document.getElementById('material-select').value;

    // Update displayed values
    document.getElementById('wl-val').textContent = wl;
    document.getElementById('temp-val').textContent = T;
    document.getElementById('int-val').textContent = document.getElementById('int-slider').value;

    // Wavelength marker position on color bar
    const pct = ((wl - 300) / 700) * 100;
    document.getElementById('wl-marker').style.left = pct + '%';

    // Live physics
    const phys = runPhysics(wl, matKey, T);

    document.getElementById('prev-energy').textContent = phys.E.toFixed(3) + ' eV';
    document.getElementById('prev-bandgap').textContent = phys.Eg.toFixed(3) + ' eV';

    const absEl = document.getElementById('prev-absorb');
    absEl.textContent = phys.absorbed ? 'YES' : 'NO';
    absEl.className = 'metric-val ' + (phys.absorbed ? 'absorb' : 'no-absorb');

    document.getElementById('prev-freq').textContent = (phys.freq / 1e14).toFixed(2) + ' \u00D710\u00B9\u2074 Hz';
    document.getElementById('preview-material-name').textContent = MATERIALS[matKey].name.toUpperCase();

    // Photon orb color
    const c = wlToColor(wl);
    const orb = document.getElementById('photon-orb');
    orb.style.background = 'radial-gradient(circle, #fff 0%, ' + c + '66 60%, transparent 100%)';
    orb.style.boxShadow = '0 0 30px ' + c + '88';
}

// Attach input listeners
['wl-slider', 'temp-slider', 'int-slider'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateInputPreview);
});
document.getElementById('material-select').addEventListener('change', updateInputPreview);

// Initial preview render
updateInputPreview();

// ── Start experiment ──
function startExperiment(skipAnim) {
    const wl = parseInt(document.getElementById('wl-slider').value);
    const T = parseInt(document.getElementById('temp-slider').value);
    const matKey = document.getElementById('material-select').value;
    const intensity = parseInt(document.getElementById('int-slider').value);
    const physics = runPhysics(wl, matKey, T);

    currentParams = { wl, T, matKey, intensity, physics };

    if (skipAnim) {
        showLoading(() => {
            populateOutput(currentParams);
            showScreen('output');
            initGraphs(matKey, T, wl);
        });
        return;
    }

    resetScene();
    showScreen('anim');
    setStatus('SIMULATING', true);

    runAnimation(currentParams, () => {
        setTimeout(() => {
            showLoading(() => {
                populateOutput(currentParams);
                showScreen('output');
                initGraphs(matKey, T, wl);
                setStatus('COMPLETE', false);
            });
        }, 200);
    });
}

// ── Populate output screen ──
function populateOutput({ wl, T, matKey, physics }) {
    const { E, Eg, absorbed, excess, freq, eff, alpha,
        emWl, emitsLight, recombType, phononInfo, mat } = physics;
    const isDirect = mat.type === 'direct';

    // Material title with bandgap type
    document.getElementById('out-material-title').textContent =
        mat.name + ' — ' + (isDirect ? 'Direct Bandgap' : 'Indirect Bandgap');

    // Verdict banner — 3 distinct states
    const banner = document.getElementById('verdict-banner');
    const vText = document.getElementById('verdict-text');
    const vSub = document.getElementById('verdict-sub');

    if (!absorbed) {
        banner.classList.remove('absorbed');
        vText.textContent = 'No Absorption';
        vText.style.color = '#444';
        vSub.textContent = 'E = ' + E.toFixed(3) + ' eV < Eg = ' + Eg.toFixed(3) + ' eV';

    } else if (isDirect) {
        banner.classList.add('absorbed');
        vText.textContent = 'Absorbed + Photon Emitted';
        vText.style.color = '#ddd';
        vSub.textContent = 'Direct gap — radiative recombination — light emitted';

    } else {
        banner.classList.add('absorbed');
        vText.textContent = 'Absorbed — Heat Released';
        vText.style.color = '#888';
        vSub.textContent = 'Indirect gap — phonon-assisted — non-radiative recombination';
    }

    // Core values
    document.getElementById('out-energy').textContent = E.toFixed(4) + ' eV';
    document.getElementById('out-bandgap').textContent = Eg.toFixed(4) + ' eV';

    // Absorption — shows mechanism
    const absEl = document.getElementById('out-absorb');
    if (!absorbed) {
        absEl.textContent = 'NO';
        absEl.className = 'result-val no';
    } else if (isDirect) {
        absEl.textContent = 'YES — Direct';
        absEl.className = 'result-val yes';
    } else {
        absEl.textContent = 'YES — Phonon-Assisted';
        absEl.className = 'result-val yes';
    }

    // Emission — radiative vs non-radiative
    const emEl = document.getElementById('out-emission');
    if (!absorbed) {
        emEl.textContent = 'NO';
        emEl.className = 'result-val no';
    } else if (emitsLight) {
        emEl.textContent = 'YES — Radiative';
        emEl.className = 'result-val yes';
    } else {
        emEl.textContent = 'NO — Non-Radiative (Heat)';
        emEl.className = 'result-val no';
    }

    // Emission wavelength — heat only for indirect
    document.getElementById('out-emwl').textContent =
        emWl ? emWl.toFixed(1) + ' nm' : '\u2014 (heat only)';

    // Advanced values
    document.getElementById('out-excess').textContent =
        excess.toFixed(4) + ' eV';

    document.getElementById('out-freq').textContent =
        (freq / 1e14).toFixed(3) + ' \u00D710\u00B9\u2074 Hz';

    // Efficiency — direct shows full %, indirect shows near-zero with note
    if (!absorbed) {
        document.getElementById('out-eff').textContent = '0%';
    } else if (isDirect) {
        document.getElementById('out-eff').textContent = eff.toFixed(1) + '%';
    } else {
        document.getElementById('out-eff').textContent =
            eff.toFixed(3) + '% (non-radiative loss)';
    }

    // Absorption coefficient
    document.getElementById('out-alpha').textContent =
        absorbed ? alpha.toFixed(0) + ' cm\u207B\u00B9' : '0 cm\u207B\u00B9';

    // Phonon info — new row
    const phononEl = document.getElementById('out-phonon');
    if (phononEl) {
        if (!absorbed) {
            phononEl.textContent = '\u2014';
        } else if (phononInfo.required) {
            phononEl.textContent =
                '~' + phononInfo.count + ' phonon(s) @ ' +
                (phononInfo.energy * 1000).toFixed(0) + ' meV';
        } else {
            phononEl.textContent = 'Not required (direct gap)';
        }
    }
}
// ── Button listeners ──
document.getElementById('btn-start').addEventListener('click', () => startExperiment(false));
document.getElementById('btn-skip-input').addEventListener('click', () => startExperiment(true));

document.getElementById('btn-skip-anim').addEventListener('click', () => {
    skipAnimation(() => {
        setTimeout(() => {
            showLoading(() => {
                populateOutput(currentParams);
                showScreen('output');
                initGraphs(currentParams.matKey, currentParams.T, currentParams.wl);
                setStatus('COMPLETE', false);
            });
        }, 100);
    });
});

document.getElementById('btn-restart').addEventListener('click', () => {
    showScreen('input');
    setStatus('STANDBY', false);
    updateInputPreview();
});

// ── Init Three.js canvas ──
const canvas = document.getElementById('three-canvas');

function resizeCanvas() {
    const wrap = document.getElementById('anim-canvas-wrap');
    canvas.style.width = wrap.clientWidth + 'px';
    canvas.style.height = wrap.clientHeight + 'px';
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);
initThree(canvas);