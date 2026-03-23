// graph.js — Chart.js graph rendering with direct/indirect differentiation

let chart1, chart2;

function buildGraphData(matKey, T) {
    const wls = [];
    const energies = [];
    const alphas = [];

    const mat = MATERIALS[matKey];
    const Eg = calcBandgap(mat, T);

    for (let wl = 300; wl <= 1000; wl += 5) {
        const E = calcPhotonEnergy(wl);
        const a = calcAbsorptionCoeff(E, Eg, mat.type);
        wls.push(wl);
        energies.push(+E.toFixed(4));
        alphas.push(+a.toFixed(1));
    }

    return { wls, energies, alphas, Eg, mat };
}

function initGraphs(matKey, T, currentWl) {
    const { wls, energies, alphas, Eg, mat } = buildGraphData(matKey, T);
    const isDirect = mat.type === 'direct';

    const gridColor = 'rgba(255,255,255,0.05)';
    const tickColor = '#444';

    const axisStyle = {
        grid: { color: gridColor },
        ticks: {
            color: tickColor,
            font: { family: 'Share Tech Mono', size: 8 },
            maxTicksLimit: 6          /* fewer ticks = less crowding */
        },
        border: { color: '#1a1a1a' }
    };

    const markerColor = wlToColor(currentWl);
    const curEnergy = calcPhotonEnergy(currentWl);
    const curAlpha = calcAbsorptionCoeff(curEnergy, Eg, mat.type);

    const datasetDefaults = {
        borderWidth: 1.5,
        pointRadius: 0,
        tension: 0.4,
        backgroundColor: 'transparent'
    };

    // Destroy old charts
    if (chart1) chart1.destroy();
    if (chart2) chart2.destroy();

    // Update panel labels
    const typeLabel = isDirect ? 'Direct Bandgap' : 'Indirect Bandgap';
    const graphLabels = document.querySelectorAll('.graph-label');
    if (graphLabels[0]) {
        graphLabels[0].textContent =
            'Graph 1 — Energy vs Wavelength  [' + mat.name + ' / ' + typeLabel + ']';
    }
    if (graphLabels[1]) {
        graphLabels[1].textContent =
            'Graph 2 — Absorption Coefficient vs Wavelength  [' + typeLabel + ']';
    }

    // ── Explicit canvas sizing before chart creation ──
    const canvas1 = document.getElementById('graph1');
    canvas1.style.height = '180px';
    canvas1.style.width = '100%';

    // ── Graph 1: Energy vs Wavelength ──
    chart1 = new Chart(canvas1, {
        type: 'line',
        data: {
            labels: wls,
            datasets: [
                {
                    ...datasetDefaults,
                    label: 'Photon Energy E(\u03BB)',
                    data: energies,
                    borderColor: '#555',
                    fill: { target: 'origin', above: 'rgba(80,80,80,0.04)' }
                },
                {
                    ...datasetDefaults,
                    label: 'Eg(T) — ' + (isDirect ? 'Direct' : 'Indirect'),
                    data: wls.map(() => +Eg.toFixed(4)),
                    borderColor: '#2a2a2a',
                    borderDash: [4, 4]
                },
                {
                    type: 'scatter',
                    label: 'Current \u03BB',
                    data: [{ x: currentWl, y: +curEnergy.toFixed(4) }],
                    pointRadius: 5,
                    pointBackgroundColor: markerColor,
                    pointBorderColor: '#000',
                    pointBorderWidth: 2,
                    showLine: false
                }
            ]
        },
        options: {
            animation: { duration: 800 },
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: { top: 4, bottom: 4, left: 0, right: 8 }
            },
            plugins: {
                legend: {
                    labels: {
                        color: '#333',
                        font: { family: 'Share Tech Mono', size: 8 },
                        boxWidth: 12,
                        padding: 8
                    }
                },
                tooltip: {
                    callbacks: {
                        afterBody: () => [
                            isDirect
                                ? 'Direct: photon absorbed directly'
                                : 'Indirect: phonon required'
                        ]
                    }
                }
            },
            scales: {
                x: {
                    ...axisStyle,
                    title: {
                        display: true,
                        text: 'Wavelength (nm)',
                        color: '#444',
                        font: { family: 'Share Tech Mono', size: 8 }
                    }
                },
                y: {
                    ...axisStyle,
                    title: {
                        display: true,
                        text: 'Energy (eV)',
                        color: '#444',
                        font: { family: 'Share Tech Mono', size: 8 }
                    }
                }
            }
        }
    });

    // ── Explicit canvas sizing before chart creation ──
    const canvas2 = document.getElementById('graph2');
    canvas2.style.height = '180px';
    canvas2.style.width = '100%';

    // ── Graph 2: Absorption Coefficient vs Wavelength ──
    chart2 = new Chart(canvas2, {
        type: 'line',
        data: {
            labels: wls,
            datasets: [
                {
                    ...datasetDefaults,
                    label: isDirect
                        ? '\u03B1 — Direct (sharp \u221AE\u2212Eg onset)'
                        : '\u03B1 — Indirect (gradual (E\u2212Eg)\u00B2 onset)',
                    data: alphas,
                    borderColor: '#555',
                    fill: { target: 'origin', above: 'rgba(80,80,80,0.04)' }
                },
                {
                    ...datasetDefaults,
                    label: 'Eg onset \u2248 ' + (1240 / Eg).toFixed(0) + ' nm',
                    data: wls.map(wl => {
                        const onsetWl = 1240 / Eg;
                        return Math.abs(wl - onsetWl) < 6
                            ? Math.max(...alphas) * 0.6
                            : null;
                    }),
                    borderColor: '#2a2a2a',
                    borderDash: [3, 3],
                    spanGaps: false,
                    pointRadius: 0
                },
                {
                    type: 'scatter',
                    label: 'Current \u03BB',
                    data: [{ x: currentWl, y: +curAlpha.toFixed(1) }],
                    pointRadius: 5,
                    pointBackgroundColor: markerColor,
                    pointBorderColor: '#000',
                    pointBorderWidth: 2,
                    showLine: false
                }
            ]
        },
        options: {
            animation: { duration: 800 },
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: { top: 4, bottom: 4, left: 0, right: 8 }
            },
            plugins: {
                legend: {
                    labels: {
                        color: '#333',
                        font: { family: 'Share Tech Mono', size: 8 },
                        boxWidth: 12,
                        padding: 8
                    }
                },
                tooltip: {
                    callbacks: {
                        afterBody: () => [
                            isDirect
                                ? 'Direct: \u03B1 \u221D \u221A(E\u2212Eg) — sharp strong onset'
                                : 'Indirect: \u03B1 \u221D (E\u2212Eg)\u00B2 — slow phonon-assisted onset'
                        ]
                    }
                }
            },
            scales: {
                x: {
                    ...axisStyle,
                    title: {
                        display: true,
                        text: 'Wavelength (nm)',
                        color: '#444',
                        font: { family: 'Share Tech Mono', size: 8 }
                    }
                },
                y: {
                    ...axisStyle,
                    title: {
                        display: true,
                        text: '\u03B1 (cm\u207B\u00B9)',
                        color: '#444',
                        font: { family: 'Share Tech Mono', size: 8 }
                    }
                }
            }
        }
    });
}