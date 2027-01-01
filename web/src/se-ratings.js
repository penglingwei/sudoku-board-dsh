// 自动生成：node web/scripts/gen-se-ratings.mjs（续三十一 SE 风格参考分 + 续四十三 体验参考分；勿手改）。
// SE 风格参考分（score，技巧共识）= 由简到难逻辑求解中「最难技巧权重 + 0.1×(最难技巧多用次数−1)」，夹在 1.0–11.9，保留 1 位小数。
// 体验参考分（uxScore）= 技巧共识 + 体验负担 uxAdd（连招步数/硬技巧卡点/深链/AIC/扫描/找牌成本；见 SE_UX）；简单题（base<4）不加成。
// 权重表见 web/src/se-rating.js SE_WEIGHTS / SE_UX；自算参考分（非官方），不是 Sudoku Explainer 官方逐字实现。
// 只覆盖内置 70 题（Nx25–Nx34、Nx36–Nx95；Nx35 不在网页内置里）；自选题/导入题在界面上现场估算。
export const SE_RATINGS = {
  "Nx25": {
    "score": 6.5,
    "uxScore": 7.7,
    "uxAdd": 1.2,
    "maxTechnique": "xy-chain",
    "steps": 32,
    "forced": false
  },
  "Nx26": {
    "score": 6.4,
    "uxScore": 8.2,
    "uxAdd": 1.8,
    "maxTechnique": "wxyz-wing",
    "steps": 39,
    "forced": false
  },
  "Nx27": {
    "score": 4.5,
    "uxScore": 5.4,
    "uxAdd": 0.9,
    "maxTechnique": "w-wing",
    "steps": 40,
    "forced": false
  },
  "Nx28": {
    "score": 6.5,
    "uxScore": 8.7,
    "uxAdd": 2.2,
    "maxTechnique": "xy-chain",
    "steps": 41,
    "forced": false
  },
  "Nx29": {
    "score": 6.5,
    "uxScore": 8.1,
    "uxAdd": 1.6,
    "maxTechnique": "xy-chain",
    "steps": 38,
    "forced": false
  },
  "Nx30": {
    "score": 6,
    "uxScore": 7.1,
    "uxAdd": 1.1,
    "maxTechnique": "x-chain",
    "steps": 47,
    "forced": false
  },
  "Nx33": {
    "score": 6.5,
    "uxScore": 8.3,
    "uxAdd": 1.8,
    "maxTechnique": "xy-chain",
    "steps": 46,
    "forced": false
  },
  "Nx34": {
    "score": 6.4,
    "uxScore": 8,
    "uxAdd": 1.6,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx31": {
    "score": 6.5,
    "uxScore": 7.9,
    "uxAdd": 1.4,
    "maxTechnique": "xy-chain",
    "steps": 36,
    "forced": false
  },
  "Nx32": {
    "score": 6.4,
    "uxScore": 8,
    "uxAdd": 1.6,
    "maxTechnique": "wxyz-wing",
    "steps": 35,
    "forced": false
  },
  "Nx36": {
    "score": 5.4,
    "uxScore": 6.3,
    "uxAdd": 0.9,
    "maxTechnique": "finned-swordfish",
    "steps": 38,
    "forced": false
  },
  "Nx37": {
    "score": 6.4,
    "uxScore": 8.2,
    "uxAdd": 1.8,
    "maxTechnique": "wxyz-wing",
    "steps": 42,
    "forced": false
  },
  "Nx38": {
    "score": 6,
    "uxScore": 6.9,
    "uxAdd": 0.9,
    "maxTechnique": "x-chain",
    "steps": 40,
    "forced": false
  },
  "Nx39": {
    "score": 4.6,
    "uxScore": 5.5,
    "uxAdd": 0.9,
    "maxTechnique": "crane",
    "steps": 41,
    "forced": false
  },
  "Nx40": {
    "score": 5.4,
    "uxScore": 6.5,
    "uxAdd": 1.1,
    "maxTechnique": "finned-swordfish",
    "steps": 35,
    "forced": false
  },
  "Nx41": {
    "score": 4.8,
    "uxScore": 5.7,
    "uxAdd": 0.9,
    "maxTechnique": "unique-rectangle",
    "steps": 35,
    "forced": false
  },
  "Nx42": {
    "score": 5.6,
    "uxScore": 6.7,
    "uxAdd": 1.1,
    "maxTechnique": "bug-plus-one",
    "steps": 37,
    "forced": false
  },
  "Nx43": {
    "score": 6.5,
    "uxScore": 7.9,
    "uxAdd": 1.4,
    "maxTechnique": "xy-chain",
    "steps": 45,
    "forced": false
  },
  "Nx44": {
    "score": 5,
    "uxScore": 5.9,
    "uxAdd": 0.9,
    "maxTechnique": "finned-x-wing",
    "steps": 41,
    "forced": false
  },
  "Nx45": {
    "score": 6.4,
    "uxScore": 8,
    "uxAdd": 1.6,
    "maxTechnique": "wxyz-wing",
    "steps": 43,
    "forced": false
  },
  "Nx46": {
    "score": 6.5,
    "uxScore": 8.5,
    "uxAdd": 2,
    "maxTechnique": "wxyz-wing",
    "steps": 48,
    "forced": false
  },
  "Nx47": {
    "score": 6,
    "uxScore": 6.9,
    "uxAdd": 0.9,
    "maxTechnique": "x-chain",
    "steps": 53,
    "forced": false
  },
  "Nx48": {
    "score": 6.5,
    "uxScore": 8.1,
    "uxAdd": 1.6,
    "maxTechnique": "xy-chain",
    "steps": 44,
    "forced": false
  },
  "Nx49": {
    "score": 6.6,
    "uxScore": 8.9,
    "uxAdd": 2.3,
    "maxTechnique": "xy-chain",
    "steps": 53,
    "forced": false
  },
  "Nx50": {
    "score": 6.4,
    "uxScore": 8,
    "uxAdd": 1.6,
    "maxTechnique": "wxyz-wing",
    "steps": 40,
    "forced": false
  },
  "Nx51": {
    "score": 6.4,
    "uxScore": 8,
    "uxAdd": 1.6,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx52": {
    "score": 6.5,
    "uxScore": 8.1,
    "uxAdd": 1.6,
    "maxTechnique": "xy-chain",
    "steps": 45,
    "forced": false
  },
  "Nx53": {
    "score": 5.4,
    "uxScore": 6.3,
    "uxAdd": 0.9,
    "maxTechnique": "finned-swordfish",
    "steps": 50,
    "forced": false
  },
  "Nx54": {
    "score": 6.5,
    "uxScore": 8.5,
    "uxAdd": 2,
    "maxTechnique": "xy-chain",
    "steps": 48,
    "forced": false
  },
  "Nx55": {
    "score": 6.7,
    "uxScore": 9.1,
    "uxAdd": 2.4,
    "maxTechnique": "xy-chain",
    "steps": 55,
    "forced": false
  },
  "Nx56": {
    "score": 6.5,
    "uxScore": 7.7,
    "uxAdd": 1.2,
    "maxTechnique": "xy-chain",
    "steps": 44,
    "forced": false
  },
  "Nx57": {
    "score": 6.4,
    "uxScore": 8.2,
    "uxAdd": 1.8,
    "maxTechnique": "wxyz-wing",
    "steps": 47,
    "forced": false
  },
  "Nx58": {
    "score": 6.6,
    "uxScore": 8.7,
    "uxAdd": 2.1,
    "maxTechnique": "xy-chain",
    "steps": 40,
    "forced": false
  },
  "Nx59": {
    "score": 6.4,
    "uxScore": 8.6,
    "uxAdd": 2.2,
    "maxTechnique": "wxyz-wing",
    "steps": 46,
    "forced": false
  },
  "Nx60": {
    "score": 6.6,
    "uxScore": 8.9,
    "uxAdd": 2.3,
    "maxTechnique": "xy-chain",
    "steps": 42,
    "forced": false
  },
  "Nx61": {
    "score": 6.4,
    "uxScore": 8.6,
    "uxAdd": 2.2,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx62": {
    "score": 6.4,
    "uxScore": 8.4,
    "uxAdd": 2,
    "maxTechnique": "wxyz-wing",
    "steps": 45,
    "forced": false
  },
  "Nx63": {
    "score": 6.5,
    "uxScore": 8.3,
    "uxAdd": 1.8,
    "maxTechnique": "wxyz-wing",
    "steps": 46,
    "forced": false
  },
  "Nx64": {
    "score": 6.5,
    "uxScore": 8.5,
    "uxAdd": 2,
    "maxTechnique": "xy-chain",
    "steps": 49,
    "forced": false
  },
  "Nx65": {
    "score": 6.5,
    "uxScore": 8.5,
    "uxAdd": 2,
    "maxTechnique": "xy-chain",
    "steps": 47,
    "forced": false
  },
  "Nx66": {
    "score": 6.5,
    "uxScore": 8.7,
    "uxAdd": 2.2,
    "maxTechnique": "wxyz-wing",
    "steps": 56,
    "forced": false
  },
  "Nx67": {
    "score": 6.5,
    "uxScore": 8.7,
    "uxAdd": 2.2,
    "maxTechnique": "wxyz-wing",
    "steps": 37,
    "forced": false
  },
  "Nx68": {
    "score": 6.5,
    "uxScore": 8.3,
    "uxAdd": 1.8,
    "maxTechnique": "wxyz-wing",
    "steps": 40,
    "forced": false
  },
  "Nx69": {
    "score": 6.4,
    "uxScore": 8.2,
    "uxAdd": 1.8,
    "maxTechnique": "wxyz-wing",
    "steps": 42,
    "forced": false
  },
  "Nx70": {
    "score": 6.6,
    "uxScore": 8.5,
    "uxAdd": 1.9,
    "maxTechnique": "xy-chain",
    "steps": 56,
    "forced": false
  },
  "Nx71": {
    "score": 6.7,
    "uxScore": 9.1,
    "uxAdd": 2.4,
    "maxTechnique": "xy-chain",
    "steps": 45,
    "forced": false
  },
  "Nx72": {
    "score": 6.8,
    "uxScore": 9.2,
    "uxAdd": 2.4,
    "maxTechnique": "strong-ring",
    "steps": 47,
    "forced": false
  },
  "Nx73": {
    "score": 8.5,
    "uxScore": 10.7,
    "uxAdd": 2.2,
    "maxTechnique": "forcing",
    "steps": 52,
    "forced": true
  },
  "Nx74": {
    "score": 8.5,
    "uxScore": 10.6,
    "uxAdd": 2.1,
    "maxTechnique": "forcing",
    "steps": 51,
    "forced": true
  },
  "Nx75": {
    "score": 9.9,
    "uxScore": 11.9,
    "uxAdd": 2.5,
    "maxTechnique": "guess",
    "steps": 16,
    "forced": true
  },
  "Nx76": {
    "score": 5.4,
    "uxScore": 6.5,
    "uxAdd": 1.1,
    "maxTechnique": "finned-swordfish",
    "steps": 50,
    "forced": false
  },
  "Nx77": {
    "score": 5.4,
    "uxScore": 6.7,
    "uxAdd": 1.3,
    "maxTechnique": "finned-swordfish",
    "steps": 49,
    "forced": false
  },
  "Nx78": {
    "score": 6.1,
    "uxScore": 7.2,
    "uxAdd": 1.1,
    "maxTechnique": "x-chain",
    "steps": 41,
    "forced": false
  },
  "Nx79": {
    "score": 6.4,
    "uxScore": 7.8,
    "uxAdd": 1.4,
    "maxTechnique": "wxyz-wing",
    "steps": 57,
    "forced": false
  },
  "Nx80": {
    "score": 6.5,
    "uxScore": 8.1,
    "uxAdd": 1.6,
    "maxTechnique": "xy-chain",
    "steps": 39,
    "forced": false
  },
  "Nx81": {
    "score": 6.5,
    "uxScore": 8.7,
    "uxAdd": 2.2,
    "maxTechnique": "wxyz-wing",
    "steps": 52,
    "forced": false
  },
  "Nx82": {
    "score": 6.6,
    "uxScore": 8.7,
    "uxAdd": 2.1,
    "maxTechnique": "xy-chain",
    "steps": 40,
    "forced": false
  },
  "Nx83": {
    "score": 6.8,
    "uxScore": 9.1,
    "uxAdd": 2.3,
    "maxTechnique": "strong-ring",
    "steps": 51,
    "forced": false
  },
  "Nx84": {
    "score": 6.8,
    "uxScore": 9.1,
    "uxAdd": 2.3,
    "maxTechnique": "strong-ring",
    "steps": 50,
    "forced": false
  },
  "Nx85": {
    "score": 6.8,
    "uxScore": 9.2,
    "uxAdd": 2.4,
    "maxTechnique": "strong-ring",
    "steps": 52,
    "forced": false
  },
  "Nx86": {
    "score": 6.8,
    "uxScore": 8.4,
    "uxAdd": 1.6,
    "maxTechnique": "strong-ring",
    "steps": 55,
    "forced": false
  },
  "Nx87": {
    "score": 6.8,
    "uxScore": 8.6,
    "uxAdd": 1.8,
    "maxTechnique": "strong-ring",
    "steps": 42,
    "forced": false
  },
  "Nx88": {
    "score": 6.8,
    "uxScore": 8.9,
    "uxAdd": 2.1,
    "maxTechnique": "strong-ring",
    "steps": 42,
    "forced": false
  },
  "Nx89": {
    "score": 6.8,
    "uxScore": 9.2,
    "uxAdd": 2.4,
    "maxTechnique": "strong-ring",
    "steps": 51,
    "forced": false
  },
  "Nx90": {
    "score": 6.8,
    "uxScore": 9.2,
    "uxAdd": 2.4,
    "maxTechnique": "strong-ring",
    "steps": 51,
    "forced": false
  },
  "Nx91": {
    "score": 6.8,
    "uxScore": 9.2,
    "uxAdd": 2.4,
    "maxTechnique": "strong-ring",
    "steps": 49,
    "forced": false
  },
  "Nx92": {
    "score": 6.9,
    "uxScore": 9.4,
    "uxAdd": 2.5,
    "maxTechnique": "strong-ring",
    "steps": 39,
    "forced": false
  },
  "Nx93": {
    "score": 7,
    "uxScore": 9.4,
    "uxAdd": 2.4,
    "maxTechnique": "strong-ring",
    "steps": 42,
    "forced": false
  },
  "Nx94": {
    "score": 7.1,
    "uxScore": 9.4,
    "uxAdd": 2.3,
    "maxTechnique": "strong-ring",
    "steps": 50,
    "forced": false
  },
  "Nx95": {
    "score": 7,
    "uxScore": 9.5,
    "uxAdd": 2.5,
    "maxTechnique": "strong-ring",
    "steps": 41,
    "forced": false
  }
}

export const SE_RATINGS_NOTE = 'SE 参考分（自算，非官方 Sudoku Explainer）= 最难技巧权重 + 0.1×(多用次数−1)；体验参考分 = 技巧共识分 + 体验负担（卡点/工作量/扫描/找牌成本）；均 1.0–11.9，与关卡标签不一一对应'

export function seRatingFor(id) {
  return SE_RATINGS[String(id || '')] || null
}

export default SE_RATINGS
