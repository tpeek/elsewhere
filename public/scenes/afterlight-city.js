const original = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const monochrome = ['Black and White', original]
const palettes = [
  ['Afterlight — Original', original],
  ['Neon Noir', [1.15, 0.02, 0.28, 0.08, 0.68, 0.08, 0.2, 0.1, 1.1]],
  ['Amber Dusk', [1.1, 0.18, 0.03, 0.22, 0.85, 0.12, 0.35, 0.22, 0.42]],
  ['Arctic Blue', [0.48, 0.2, 0.05, 0.12, 0.92, 0.23, 0.15, 0.25, 1.2]],
  ['Jade City', [0.52, 0.18, 0.08, 0.15, 1.1, 0.2, 0.08, 0.3, 0.64]],
  ['Violet Hour', [0.92, 0.12, 0.24, 0.12, 0.6, 0.16, 0.3, 0.15, 1.15]],
  ['Crimson District', [1.18, 0.04, 0.04, 0.35, 0.65, 0.1, 0.2, 0.08, 0.68]],
  monochrome,
]
const campaigns = [
  ['NOVA', 'ORBITAL TRANSIT', 'THE SKY IS YOURS', '#63dfff', '#092747'],
  ['SYNAPSE', 'NEURAL SYSTEMS', 'THINK BEYOND', '#ff77bc', '#38152f'],
  ['KŌRI', '冬  /  WINTER EDITION', 'PURE BY DESIGN', '#b6edff', '#183d59'],
  ['AUREL', 'LUXURY ABOVE THE CLOUDS', 'EST. 2089', '#ffd18b', '#37241b'],
  ['VOID', 'AFTER HOURS', 'ENTER THE NIGHT', '#a59bff', '#211a49'],
  ['MIRAI', '未来都市', 'A BETTER TOMORROW', '#79ffce', '#103c36'],
  ['VECTOR', 'ELECTRIC MOBILITY', 'MOVE WITHOUT LIMITS', '#ff865c', '#47201d'],
  ['LUMEN', 'CITY NETWORK', 'STAY CONNECTED', '#e3f5ff', '#12334b'],
  ['AXIOM', 'ARTIFICIAL INTELLIGENCE', 'BEYOND HUMAN POTENTIAL', '#65e9ff', '#071e29'],
  ['ECHO', 'DIGITAL CONSCIOUSNESS', 'NEVER BE FORGOTTEN', '#65e9ff', '#071e29'],
  ['CORTEX', 'NEURAL AUGMENTATION', 'UPGRADE YOURSELF', '#65e9ff', '#071e29'],
  ['NEXUS', 'QUANTUM COMPUTING', 'IMPOSSIBLE IS OBSOLETE', '#65e9ff', '#071e29'],
  ['SENTIENT', 'PERSONAL ROBOTICS', 'SOMEONE WHO UNDERSTANDS', '#65e9ff', '#071e29'],
  ['OMNI', 'AUGMENTED REALITY', 'REALITY IS OPTIONAL', '#65e9ff', '#071e29'],
  ['MIDNIGHT RAMEN', 'OPEN 24 HOURS', 'FUEL FOR THE SLEEPLESS', '#ffb66b', '#30100c'],
  ['NEON BEAN', 'SYNTHETIC COFFEE', 'SLEEP IS OVERRATED', '#ffb66b', '#30100c'],
  ['UMAMI', 'MOLECULAR CUISINE', 'TASTE THE IMPOSSIBLE', '#ffb66b', '#30100c'],
  ['AFTERGLOW', 'ENERGY DRINK', 'OUTLAST THE NIGHT', '#ffb66b', '#30100c'],
  ['SAKURA', 'BOTANICAL TEA HOUSE', 'A MOMENT OF STILLNESS', '#ffb66b', '#30100c'],
  ['CULTURE', 'CELLULAR AGRICULTURE', 'REAL FOOD. REIMAGINED.', '#ffb66b', '#30100c'],
  ['DREAMSTATE', 'IMMERSIVE ENTERTAINMENT', 'WAKE UP SOMEWHERE ELSE', '#f0a3ff', '#28113f'],
  ['PULSE', 'UNDERGROUND NIGHTCLUB', 'FEEL EVERYTHING', '#f0a3ff', '#28113f'],
  ['PARALLAX', 'HOLOGRAPHIC CINEMA', 'BEYOND THE SCREEN', '#f0a3ff', '#28113f'],
  ['REVERIE', 'ARTIFICIAL DREAMS', 'CHOOSE WHAT YOU DREAM', '#f0a3ff', '#28113f'],
  ['STATIC', 'INDEPENDENT MUSIC', 'NOISE IS FREEDOM', '#f0a3ff', '#28113f'],
  ['EDEN', 'VIRTUAL WORLDS', 'LEAVE THIS WORLD BEHIND', '#f0a3ff', '#28113f'],
  ['ZENITH', 'INTERPLANETARY TRAVEL', 'EARTH IS ONLY THE BEGINNING', '#e5e8f4', '#101a32'],
  ['STRATOS', 'ATMOSPHERIC RESORTS', 'ABOVE IT ALL', '#e5e8f4', '#101a32'],
  ['HORIZON', 'MAGLEV EXPRESS', 'TOMORROW, TODAY', '#e5e8f4', '#101a32'],
  ['DRIFT', 'AUTONOMOUS AIR TAXIS', 'RISE ABOVE TRAFFIC', '#e5e8f4', '#101a32'],
  ['LAGRANGE', 'ORBITAL RESIDENCES', 'A HOME AMONG THE STARS', '#e5e8f4', '#101a32'],
  ['SELENE', 'LUNAR TOURISM', 'DISCOVER THE OTHER SIDE', '#e5e8f4', '#101a32'],
  ['CHROMA', 'ADAPTIVE FASHION', 'NEVER WEAR THE SAME COLOR TWICE', '#d6b778', '#151513'],
  ['OBSIDIAN', 'LUXURY TIMEPIECES', 'OWN EVERY SECOND', '#d6b778', '#151513'],
  ['HALO', 'BIOLUMINESCENT COSMETICS', 'BECOME THE LIGHT', '#d6b778', '#151513'],
  ['MONOLITH', 'ARCHITECTURAL RESIDENCES', 'LIVE ABOVE THE ORDINARY', '#d6b778', '#151513'],
  ['ELYSIUM', 'LONGEVITY CLINICS', 'TIME IS A CHOICE', '#d6b778', '#151513'],
  ['VESPER', 'FINE FRAGRANCES', 'LEAVE AN IMPRESSION', '#d6b778', '#151513'],
  ['PROVIDENCE', 'PREDICTIVE SECURITY', 'SAFE BEFORE YOU KNOW IT', '#ffdfd5', '#320e19'],
  ['CONSENSUS', 'INFORMATION SERVICES', 'ONE WORLD. ONE TRUTH.', '#ffdfd5', '#320e19'],
  ['CONTINUUM', 'MEMORY PRESERVATION', 'NOTHING HAS TO END', '#ffdfd5', '#320e19'],
  ['EQUITY', 'LIFETIME FINANCING', 'YOUR FUTURE IS OUR ASSET', '#ffdfd5', '#320e19'],
  ['HARMONY', 'EMOTIONAL REGULATION', 'HAPPINESS, GUARANTEED', '#ffdfd5', '#320e19'],
  [
    'OBLIVION',
    'SELECTIVE MEMORY REMOVAL',
    'SOME THINGS ARE BETTER FORGOTTEN',
    '#ffdfd5',
    '#320e19',
  ],
  [
    'CITY AUTHORITY',
    'PUBLIC SAFETY NOTICE',
    'YOUR COOPERATION KEEPS US SAFE',
    '#b8e9a3',
    '#102d24',
  ],
  ['ATMOS', 'MUNICIPAL AIR SERVICES', 'BREATHE WITH CONFIDENCE', '#b8e9a3', '#102d24'],
  ['VERDANT', 'URBAN REFORESTATION', 'MAKE ROOM FOR NATURE', '#b8e9a3', '#102d24'],
  ['SANCTUARY', 'UNCONNECTED SPACES', 'NO SIGNALS. NO SURVEILLANCE.', '#b8e9a3', '#102d24'],
  ['LOST SIGNAL', 'INDEPENDENT BROADCASTING', 'QUESTION THE FREQUENCY', '#b8e9a3', '#102d24'],
  [
    'AFTERLIGHT',
    'METROPOLITAN TOURISM BOARD',
    'THE CITY THAT NEVER SEES DAWN',
    '#b8e9a3',
    '#102d24',
  ],
]
function pickAd(r) {
  return r < 0.88
    ? Math.floor((r / 0.88) * 38)
    : r < 0.97
      ? 38 + Math.min(8, Math.floor(((r - 0.88) / 0.09) * 9))
      : r < 0.99
        ? 49
        : r < 0.995
          ? 47
          : 48
}
function box(a, x, y, z, sx, sy, sz, r, g, b, k = 0) {
  a.push(x, y, z, sx, sy, sz, r, g, b, k)
}
function rng(x, z) {
  let s = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ 82913) >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}
const S = 240
function cityBlock(cx, cz) {
  let a = [],
    R = rng(cx, cz),
    X = cx * S,
    Z = cz * S
  let district = (Math.sin(cx * 0.7) + Math.cos(cz * 0.38) + 2) / 4
  box(a, X + 120, -0.8, Z + 120, 240, 1, 240, 0.025, 0.037, 0.052, 2)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let x = X + i * 80 + 40,
        z = Z + j * 80 + 40
      box(a, x, 0.15, z, 61, 0.6, 61, 0.05, 0.065, 0.08, 4)
      for (let b = 0; b < 4; b++) {
        let xx = x + (b % 2 ? 13 : -13),
          zz = z + (b > 1 ? 15 : -15),
          w = 15 + R() * 5,
          d = 17 + R() * 10,
          h = 18 + Math.pow(R(), 1.5) * (65 + district * 125)
        if (R() < 0.09) h += 70
        let c = 0.035 + R() * 0.045
        let color = [c * 0.8, c, c * 1.3]
        const facadeMaterial = a.length + 9
        box(a, xx, h / 2, zz, w, h, d, ...color)
        if (R() < 0.78) {
          let side = b % 2 ? 1 : -1,
            front = b > 1 ? 1 : -1,
            ay = Math.min(h - 6, Math.max(10, h * (0.45 + R() * 0.35))),
            aw = d * 0.86,
            ah = Math.min(aw * 0.5, h * 0.35),
            ad = 100 + pickAd(R())
          box(
            a,
            xx + side * (w / 2 + 0.18),
            ay,
            zz,
            0.42,
            ah + 0.8,
            aw + 0.8,
            0.045,
            0.055,
            0.07,
            4,
          )
          box(a, xx + side * (w / 2 + 0.43), ay, zz, 0.12, ah, aw, 1, 1, 1, ad)
          if (R() < 0.65) {
            let bw = w * 0.88,
              bh = bw * 0.5
            box(
              a,
              xx,
              ay,
              zz + front * (d / 2 + 0.18),
              bw + 0.8,
              bh + 0.8,
              0.42,
              0.04,
              0.05,
              0.07,
              4,
            )
            box(a, xx, ay, zz + front * (d / 2 + 0.43), bw, bh, 0.12, 1, 1, 1, 100 + pickAd(R()))
          }
        } // Architectural accents and roof terraces.
        // Rare original neon corner strips, independently selected without changing the city RNG.
        const originalCorners = rng(Math.round(xx * 13) + 7129, Math.round(zz * 17) - 3911)() < 0.05
        if (R() < 0.55 && !originalCorners) {
          a[facadeMaterial] = district > 0.55 ? 19 : 20
        }
        if (originalCorners) {
          let accent = district > 0.55 ? [0.09, 0.48, 0.68] : [0.65, 0.31, 0.12]
          for (let side of [-1, 1])
            box(
              a,
              xx + side * (w / 2 + 0.08),
              h * 0.5,
              zz + d / 2 - 0.6,
              0.14,
              h * 0.87,
              0.18,
              ...accent,
              1,
            )
        }
        if (R() < 0.24) {
          box(a, xx, h + 0.35, zz, w * 0.82, 0.7, d * 0.82, 0.12, 0.19, 0.12, 4)
          for (let k = 0; k < 5; k++) {
            let gx = xx + (k - 2) * w * 0.14
            box(a, gx, h + 1, zz + d * 0.29, 2.2, 1.2, 2.2, 0.13, 0.17, 0.12, 4)
            box(a, gx, h + 2.4, zz + d * 0.29, 2.6, 2.4, 2.6, 0.09, 0.24, 0.14, 16)
            box(a, gx, h + 1.2, zz - d * 0.29, 0.25, 2, 0.25, 0.8, 0.55, 0.24, 1)
          }
        }
        if (R() < 0.65) {
          let top = 5 + R() * 20
          box(a, xx, h + top / 2, zz, w * 0.68, top, d * 0.7, ...color)
          h += top
        }
        box(a, xx, h + 0.5, zz, w * 0.7, 1, d * 0.7, 0.075, 0.09, 0.11, 4)
        for (let k = 0; k < 3; k++)
          box(
            a,
            xx + (R() - 0.5) * w * 0.45,
            h + 1.5,
            zz + (R() - 0.5) * d * 0.45,
            2 + R() * 3,
            2,
            2 + R() * 3,
            0.09,
            0.11,
            0.13,
            4,
          )
        if (R() < 0.16) {
          for (let k = 0; k < 3; k++) {
            box(a, xx + (k - 1) * 2, h + 5, zz, 0.22, 10, 0.22, 0.18, 0.23, 0.28, 4)
            for (let q = 0; q < 3; q++)
              box(a, xx + (k - 1) * 2, h + 3 + q * 2.4, zz, 1.7, 0.18, 0.45, 0.19, 0.24, 0.3, 4)
          }
          box(a, xx, h + 10.3, zz, 0.5, 0.5, 0.5, 1, 0.1, 0.05, 14)
        }
        if (R() < 0.13) {
          for (let k = 0; k < 5; k++) {
            box(a, xx, h + 5 + k * 1.4, zz, 7 - k * 0.8, 0.22, 7 - k * 0.8, 0.12, 0.65, 0.85, 18)
          }
          box(a, xx, h + 4, zz, 8, 0.35, 8, 0.06, 0.15, 0.2, 4)
        }
        if (R() < 0.4) {
          box(a, xx, h + 6, zz, 0.35, 12, 0.35, 0.16, 0.18, 0.2, 4)
          box(a, xx, h + 12, zz, 0.65, 0.65, 0.65, 1, 0.08, 0.04, 14)
        }
        if (R() < 0.38) {
          let neon =
            R() < 0.25 ? [0.75, 0.08, 0.35] : R() < 0.5 ? [0.08, 0.55, 0.85] : [0.85, 0.43, 0.09]
          box(
            a,
            xx + w / 2 + 0.15,
            h * 0.67,
            zz,
            0.28,
            8,
            d * 0.65,
            ...neon,
            3,
          ) /* thin horizontal facade strip disabled */
        }
        if (R() < 0.4) {
          /* thin vertical facade strip disabled */
        }
      }
      if (R() < 0.65) {
        let by = 12 + R() * 3
        box(a, x, by, z - 15, 8, 3.2, 4.8, 0.12, 0.25, 0.32, 3)
        box(a, x, by - 1.8, z - 15, 9, 0.5, 5.1, 0.1, 0.13, 0.17, 4)
        box(a, x, by + 1.8, z - 15, 9, 0.5, 5.1, 0.1, 0.13, 0.17, 4)
      }
      // Twin curbside guideways leave the central car lanes uncovered.
      for (const side of [-1, 1]) {
        let rx = X + i * 80 + side * 11.5
        box(a, rx, 19, z, 3.65, 0.8, 80, 0.12, 0.15, 0.19, 4)
        box(a, rx, 19.5, z, 1.3, 0.25, 80, 0.25, 0.31, 0.38, 4)
        for (const edge of [-1, 1])
          box(a, rx + edge * 1.7, 19.12, z, 0.12, 0.12, 79.98, 0.1, 0.36, 0.49, 1)
      }
      for (const side of [-1, 1]) {
        box(a, X + i * 80 + side * 11.5, 9.3, z, 0.75, 18.6, 0.75, 0.12, 0.15, 0.19, 4)
        box(a, X + i * 80 + side * 11.5, 18.25, z, 3.65, 0.7, 1.2, 0.12, 0.15, 0.19, 4)
      }
      for (let k = 0; k < 4; k++) {
        let sx = x - 23 + k * 15
        box(a, sx, 2, z - 30.8, 10, 3.6, 1.8, 0.18, 0.12, 0.075, 3)
        box(a, sx, 4.1, z - 31.4, 10, 0.35, 1.5, 0.65, 0.34, 0.12, 1)
        box(a, sx, 2, z + 30.8, 10, 3.6, 1.8, 0.08, 0.21, 0.29, 3)
      }
      for (let k = 0; k < 4; k++) {
        let xx = x - 34 + (k % 2) * 68,
          zz = z - 34 + (k > 1) * 68
        box(a, xx, 3, zz, 0.24, 6, 0.24, 0.12, 0.14, 0.16, 4)
        box(a, xx, 6, zz, 1.3, 0.24, 0.7, 0.8, 0.57, 0.28, 1)
      }
    }
  return a
}
export { campaigns, palettes, monochrome, cityBlock, box, S, rng }

export const wrap = (v, n) => ((v % n) + n) % n
export function airTaxis(a, t, z, emit = box) {
  // Air taxis use the open street corridors, above the ground traffic.
  for (let i = 0; i < 42; i++) {
    let dir = i % 2 ? 1 : -1,
      xx = ((i % 7) - 3) * 80 + dir * 4,
      zz = z - 300 + wrap(i * 113 + t * dir * (18 + (i % 8)) - z, 1800),
      yy = 36 + (i % 4) * 14 + Math.sin(t * 0.4 + i) * 0.7
    emit(a, xx, yy, zz, 3.1, 1.2, 6.4, 0.09, 0.13, 0.19, 4)
    emit(a, xx, yy + 0.8, zz + dir * 0.7, 2.1, 0.65, 2.8, 0.12, 0.28, 0.39, 4)
    emit(a, xx, yy - 0.35, zz, 5.2, 0.25, 2.1, 0.08, 0.11, 0.15, 4)
    emit(a, xx - 2.45, yy - 0.3, zz, 0.32, 0.22, 0.6, 1, 0.08, 0.05, 14)
    emit(a, xx + 2.45, yy - 0.3, zz, 0.32, 0.22, 0.6, 0.08, 1, 0.55, 14)
    emit(a, xx, yy - 0.65, zz - dir * 2.7, 1.7, 0.16, 0.3, 0.18, 0.65, 1, 1)
  }
}
