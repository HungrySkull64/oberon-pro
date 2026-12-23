'use strict';
// Writing a look as a .cube file, which every serious video program reads. No page
// elements here (test/grade.test.js).

// Every mix of red, green and blue in `n` steps each, red moving fastest, as a picture
// of n * n by n pixels: four numbers of 0 to 1 for each.
function everyColor(n) {
  const data = new Float32Array(n ** 3 * 4);
  for (let i = 0; i < n ** 3; i++)
    data.set([i % n, Math.floor(i / n) % n, Math.floor(i / n / n)].map((v) => v / (n - 1)).concat(1), i * 4);
  return data;
}

// `colors`: what became of everyColor(n).
function cubeText(name, n, colors) {
  const lines = [
    `TITLE "${name.replace(/["\r\n]/g, ' ')}"`,
    `LUT_3D_SIZE ${n}`,
    'DOMAIN_MIN 0 0 0',
    'DOMAIN_MAX 1 1 1',
  ];
  for (let i = 0; i < n ** 3; i++) {
    const rgb = colors.subarray(i * 4, i * 4 + 3);
    lines.push([...rgb].map((v) => Math.max(0, Math.min(1, v)).toFixed(6)).join(' '));
  }
  return `${lines.join('\n')}\n`;
}
