color.js
// color.js — Wavelength to color mapping

function wlToColor(wl) {
    if (wl < 400) return '#8B00FF'; // UV / deep violet
    if (wl < 450) return '#7B00EE'; // violet
    if (wl < 495) return '#3344FF'; // blue
    if (wl < 570) return '#00CC44'; // green
    if (wl < 590) return '#DDDD00'; // yellow
    if (wl < 620) return '#FF8800'; // orange
    return '#DD2200';                 // red / infrared
}

function wlToThreeColor(wl) {
    const hex = wlToColor(wl).replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16) / 255;
    const g = parseInt(hex.substring(2, 4), 16) / 255;
    const b = parseInt(hex.substring(4, 6), 16) / 255;
    return new THREE.Color(r, g, b);
}