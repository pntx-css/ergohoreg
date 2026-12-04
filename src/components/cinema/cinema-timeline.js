export const CINEMA_ENDING_TIMELINE = Object.freeze({
  triggerDelayMs: 700,
  totalDurationMs: 45000,
  grainJitterMs: 180,
  theEnd: {startMs: 0, fadeMs: 700, holdMs: 1700},
  opening: {startMs: 3100, fadeMs: 250, cardDurationsMs: [5700, 5700, 5800]},
  rolling: {startMs: 20300, durationMs: 18500, fadeMs: 400},
  postRollingDelayMs: 300,
  final: {
  fadeMs: 500,
  cardDurationsMs: [2000, 2000]
    },
    finalBlack: {
      durationMs: 1400
    }
});
