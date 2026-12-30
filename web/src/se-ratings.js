// 自动生成：node web/scripts/gen-se-ratings.mjs（续三十一 SE 风格参考分；勿手改）。
// SE 风格参考分 = 由简到难逻辑求解中「最难技巧权重 + 0.1×(最难技巧多用次数−1)」，夹在 1.0–11.9，保留 1 位小数。
// 权重表见 web/src/se-rating.js SE_WEIGHTS；这是自算的参考分（SE 风格），不是 Sudoku Explainer 官方逐字实现。
// 只覆盖内置 50 题（Nx25–Nx75；Nx35 不在网页内置里）；自选题/导入题在界面上不显示 SE 参考分。
export const SE_RATINGS = {
  "Nx25": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 32,
    "forced": false
  },
  "Nx26": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 39,
    "forced": false
  },
  "Nx27": {
    "score": 4.5,
    "maxTechnique": "w-wing",
    "steps": 40,
    "forced": false
  },
  "Nx28": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 41,
    "forced": false
  },
  "Nx29": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 38,
    "forced": false
  },
  "Nx30": {
    "score": 6,
    "maxTechnique": "x-chain",
    "steps": 47,
    "forced": false
  },
  "Nx33": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 46,
    "forced": false
  },
  "Nx34": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx31": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 36,
    "forced": false
  },
  "Nx32": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 35,
    "forced": false
  },
  "Nx36": {
    "score": 5.4,
    "maxTechnique": "finned-swordfish",
    "steps": 38,
    "forced": false
  },
  "Nx37": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 42,
    "forced": false
  },
  "Nx38": {
    "score": 6,
    "maxTechnique": "x-chain",
    "steps": 40,
    "forced": false
  },
  "Nx39": {
    "score": 4.6,
    "maxTechnique": "crane",
    "steps": 41,
    "forced": false
  },
  "Nx40": {
    "score": 5.4,
    "maxTechnique": "finned-swordfish",
    "steps": 35,
    "forced": false
  },
  "Nx41": {
    "score": 4.8,
    "maxTechnique": "unique-rectangle",
    "steps": 35,
    "forced": false
  },
  "Nx42": {
    "score": 5.6,
    "maxTechnique": "bug-plus-one",
    "steps": 37,
    "forced": false
  },
  "Nx43": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 45,
    "forced": false
  },
  "Nx44": {
    "score": 5,
    "maxTechnique": "finned-x-wing",
    "steps": 41,
    "forced": false
  },
  "Nx45": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 43,
    "forced": false
  },
  "Nx46": {
    "score": 6.5,
    "maxTechnique": "wxyz-wing",
    "steps": 48,
    "forced": false
  },
  "Nx47": {
    "score": 6,
    "maxTechnique": "x-chain",
    "steps": 53,
    "forced": false
  },
  "Nx48": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 44,
    "forced": false
  },
  "Nx49": {
    "score": 6.6,
    "maxTechnique": "xy-chain",
    "steps": 53,
    "forced": false
  },
  "Nx50": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 40,
    "forced": false
  },
  "Nx51": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx52": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 45,
    "forced": false
  },
  "Nx53": {
    "score": 5.4,
    "maxTechnique": "finned-swordfish",
    "steps": 50,
    "forced": false
  },
  "Nx54": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 48,
    "forced": false
  },
  "Nx55": {
    "score": 6.7,
    "maxTechnique": "xy-chain",
    "steps": 55,
    "forced": false
  },
  "Nx56": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 44,
    "forced": false
  },
  "Nx57": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 47,
    "forced": false
  },
  "Nx58": {
    "score": 6.6,
    "maxTechnique": "xy-chain",
    "steps": 40,
    "forced": false
  },
  "Nx59": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 46,
    "forced": false
  },
  "Nx60": {
    "score": 6.6,
    "maxTechnique": "xy-chain",
    "steps": 42,
    "forced": false
  },
  "Nx61": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx62": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx63": {
    "score": 6.5,
    "maxTechnique": "wxyz-wing",
    "steps": 46,
    "forced": false
  },
  "Nx64": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 49,
    "forced": false
  },
  "Nx65": {
    "score": 6.5,
    "maxTechnique": "xy-chain",
    "steps": 47,
    "forced": false
  },
  "Nx66": {
    "score": 6.5,
    "maxTechnique": "wxyz-wing",
    "steps": 56,
    "forced": false
  },
  "Nx67": {
    "score": 6.5,
    "maxTechnique": "wxyz-wing",
    "steps": 37,
    "forced": false
  },
  "Nx68": {
    "score": 6.5,
    "maxTechnique": "wxyz-wing",
    "steps": 40,
    "forced": false
  },
  "Nx69": {
    "score": 6.4,
    "maxTechnique": "wxyz-wing",
    "steps": 42,
    "forced": false
  },
  "Nx70": {
    "score": 6.6,
    "maxTechnique": "xy-chain",
    "steps": 56,
    "forced": false
  },
  "Nx71": {
    "score": 6.7,
    "maxTechnique": "xy-chain",
    "steps": 45,
    "forced": false
  },
  "Nx72": {
    "score": 6.8,
    "maxTechnique": "strong-ring",
    "steps": 47,
    "forced": false
  },
  "Nx73": {
    "score": 8.5,
    "maxTechnique": "forcing",
    "steps": 52,
    "forced": true
  },
  "Nx74": {
    "score": 8.5,
    "maxTechnique": "forcing",
    "steps": 51,
    "forced": true
  },
  "Nx75": {
    "score": 9.9,
    "maxTechnique": "guess",
    "steps": 16,
    "forced": true
  }
}

export const SE_RATINGS_NOTE = 'SE 参考分（自算，非官方 Sudoku Explainer）：按最难技巧权重 + 0.1×(多用次数−1)，1.0–11.9；与关卡标签不一一对应'

export function seRatingFor(id) {
  return SE_RATINGS[String(id || '')] || null
}

export default SE_RATINGS
