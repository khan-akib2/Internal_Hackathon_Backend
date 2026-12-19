import {
  getActiveCriteria,
  getActiveAwards,
  getActiveRounds,
  getCriterionValue,
  getValidCriterionValue,
  getTeamRounds
} from '../config/defaults.js';

const SCORE_EPSILON = 1e-6;

const avg = (arr) => (arr?.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

function roundScoreVal(val) {
  return Math.round(val * 1e6) / 1e6;
}

function resolveTeamMeta(scoreTeam, teamsMap) {
  if (!scoreTeam) return null;
  const id = scoreTeam._id?.toString() || scoreTeam.toString();
  const mapped = teamsMap?.get(id);
  if (teamsMap && !mapped) return null;
  return { id, team: mapped || scoreTeam };
}

/**
 * Evaluates each team's best finalized round-average score for a single criterion
 * across all rounds in which the team participated. Never sums scores across rounds.
 */
function evaluateCriterionAcrossRounds(allScores, criterionKey, teamsMap, roundNameMap) {
  if (!criterionKey || !Array.isArray(allScores) || allScores.length === 0) {
    return [];
  }

  // Group finalized valid scores by team -> round
  const byTeam = new Map();

  for (const score of allScores) {
    if (!score || score.isDraft) continue;
    const meta = resolveTeamMeta(score.teamId, teamsMap);
    if (!meta) continue;

    const scoreRound = Number(score.round || 1);
    if (!Number.isFinite(scoreRound) || scoreRound < 1) continue;

    // Only consider rounds in which the team actually participated
    const teamRounds = getTeamRounds(meta.team);
    if (teamRounds.length === 0 || !teamRounds.includes(scoreRound)) continue;

    const val = getValidCriterionValue(score, criterionKey);
    if (val === null) continue;

    let entry = byTeam.get(meta.id);
    if (!entry) {
      entry = { teamId: meta.id, team: meta.team, rounds: new Map() };
      byTeam.set(meta.id, entry);
    }
    const bucket = entry.rounds.get(scoreRound) || [];
    bucket.push(val);
    entry.rounds.set(scoreRound, bucket);
  }

  const candidates = [];

  for (const entry of byTeam.values()) {
    let bestScore = -1;
    let bestRound = null;
    let bestJudgeCount = 0;

    // Process rounds in ascending order so ties within the same team keep earliest round achieved
    const roundNums = Array.from(entry.rounds.keys()).sort((a, b) => a - b);
    for (const rNum of roundNums) {
      const vals = entry.rounds.get(rNum);
      if (!vals || vals.length === 0) continue;
      const rAvg = roundScoreVal(avg(vals));
      if (rAvg > bestScore + SCORE_EPSILON) {
        bestScore = rAvg;
        bestRound = rNum;
        bestJudgeCount = vals.length;
      }
    }

    if (bestRound !== null && bestScore >= 0) {
      candidates.push({
        teamId: entry.teamId,
        team: entry.team,
        score: bestScore,
        round: bestRound,
        roundName: roundNameMap.get(bestRound) || `Round ${bestRound}`,
        judgeCount: bestJudgeCount
      });
    }
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > SCORE_EPSILON) return b.score - a.score;
    return (a.round || 0) - (b.round || 0);
  });

  return candidates;
}

function buildAwardResult(def, allScores, teamsMap, roundNameMap, rankingsById) {
  const winnerId = def.winnerTeamId?._id?.toString() || def.winnerTeamId?.toString() || '';
  const candidates = def.criterionKey
    ? evaluateCriterionAcrossRounds(allScores, def.criterionKey, teamsMap, roundNameMap)
    : [];

  const topScore = candidates.length > 0 ? candidates[0].score : null;
  const tiedCandidates =
    topScore !== null
      ? candidates.filter((c) => Math.abs(c.score - topScore) <= SCORE_EPSILON)
      : [];

  const mapTiedEntry = (c) => ({
    teamId: c.teamId,
    team: c.team,
    score: c.score,
    round: c.round,
    roundName: c.roundName
  });

  if (winnerId) {
    const matchedCandidate = candidates.find((c) => c.teamId === winnerId);
    const rankedFallback = rankingsById.get(winnerId);
    const teamObj = matchedCandidate?.team || rankedFallback?.team || teamsMap?.get(winnerId) || null;
    const score = matchedCandidate
      ? matchedCandidate.score
      : rankedFallback
        ? (def.criterionKey ? rankedFallback.avgByCriterion?.[def.criterionKey] ?? null : rankedFallback.avgTotal)
        : null;

    return {
      key: def.key,
      label: def.label,
      description: def.description || '',
      criterionKey: def.criterionKey || '',
      winnerTeamId: winnerId,
      team: teamObj,
      score,
      round: matchedCandidate?.round ?? null,
      roundName: matchedCandidate?.roundName ?? null,
      isTie: false,
      isManualOverride: true,
      hasTiedCandidates: tiedCandidates.length > 1,
      tiedTeams: tiedCandidates.length > 1 ? tiedCandidates.map(mapTiedEntry) : []
    };
  }

  if (def.criterionKey && tiedCandidates.length > 1) {
    return {
      key: def.key,
      label: def.label,
      description: def.description || '',
      criterionKey: def.criterionKey,
      winnerTeamId: null,
      team: null,
      score: topScore,
      round: null,
      roundName: null,
      isTie: true,
      isManualOverride: false,
      hasTiedCandidates: true,
      tiedTeams: tiedCandidates.map(mapTiedEntry)
    };
  }

  if (def.criterionKey && tiedCandidates.length === 1) {
    const winner = tiedCandidates[0];
    return {
      key: def.key,
      label: def.label,
      description: def.description || '',
      criterionKey: def.criterionKey,
      winnerTeamId: null,
      team: winner.team,
      score: winner.score,
      round: winner.round,
      roundName: winner.roundName,
      isTie: false,
      isManualOverride: false,
      hasTiedCandidates: false,
      tiedTeams: []
    };
  }

  return {
    key: def.key,
    label: def.label,
    description: def.description || '',
    criterionKey: def.criterionKey || '',
    winnerTeamId: null,
    team: null,
    score: null,
    round: null,
    roundName: null,
    isTie: false,
    isManualOverride: false,
    hasTiedCandidates: false,
    tiedTeams: []
  };
}

export const calculateWinners = (scores, settings = null, teamsMap = null, allRoundScores = null) => {
  const criteria = getActiveCriteria(settings);
  const awardDefs = getActiveAwards(settings);
  const roundNameMap = new Map(
    getActiveRounds(settings).map((r) => [Number(r.roundNumber), r.name || `Round ${r.roundNumber}`])
  );

  // Overall rankings & Round 2 qualification continue using the selected round's finalized scores
  const teamMap = {};

  (scores || []).forEach((score) => {
    if (!score || score.isDraft) return;
    const meta = resolveTeamMeta(score.teamId, teamsMap);
    if (!meta) return;

    const id = meta.id;
    if (!teamMap[id]) {
      teamMap[id] = {
        team: meta.team,
        totalScores: [],
        criteriaBuckets: Object.fromEntries(criteria.map((c) => [c.key, []])),
        legacy: {
          problemSolving: [],
          technicalImplementation: [],
          innovation: [],
          uiux: [],
          documentation: []
        }
      };
    }

    const total = Number(score.totalScore);
    teamMap[id].totalScores.push(Number.isFinite(total) && total >= 0 ? total : 0);
    criteria.forEach((c) => {
      const val = getValidCriterionValue(score, c.key);
      teamMap[id].criteriaBuckets[c.key].push(val !== null ? val : getCriterionValue(score, c.key));
    });
    Object.keys(teamMap[id].legacy).forEach((key) => {
      teamMap[id].legacy[key].push(getCriterionValue(score, key));
    });
  });

  const rankings = Object.values(teamMap).map((entry) => {
    const avgByCriterion = {};
    criteria.forEach((c) => {
      avgByCriterion[c.key] = avg(entry.criteriaBuckets[c.key]);
    });

    return {
      team: entry.team,
      avgTotal: avg(entry.totalScores),
      avgByCriterion,
      avgInnovation: avg(entry.legacy.innovation),
      avgTechnical: avg(entry.legacy.technicalImplementation),
      avgProblemSolving: avg(entry.legacy.problemSolving),
      avgUiux: avg(entry.legacy.uiux),
      avgDocumentation: avg(entry.legacy.documentation),
      judgeCount: entry.totalScores.length
    };
  });

  rankings.sort((a, b) => {
    if (b.avgTotal !== a.avgTotal) return b.avgTotal - a.avgTotal;
    for (const c of criteria) {
      const diff = (b.avgByCriterion[c.key] || 0) - (a.avgByCriterion[c.key] || 0);
      if (diff !== 0) return diff;
    }
    if (b.avgInnovation !== a.avgInnovation) return b.avgInnovation - a.avgInnovation;
    if (b.avgTechnical !== a.avgTechnical) return b.avgTechnical - a.avgTechnical;
    return b.avgProblemSolving - a.avgProblemSolving;
  });

  const rankingById = new Map(
    rankings.map((r) => [r.team?._id?.toString() || r.team?.toString(), r])
  );

  // Special awards evaluate ALL teams across ALL rounds independently of qualification
  const awardPool = Array.isArray(allRoundScores) ? allRoundScores : (scores || []);
  const awards = awardDefs.map((def) =>
    buildAwardResult(def, awardPool, teamsMap, roundNameMap, rankingById)
  );

  const pickBestLegacy = (criterionKey) => {
    const cands = evaluateCriterionAcrossRounds(awardPool, criterionKey, teamsMap, roundNameMap);
    return cands[0] || undefined;
  };

  const specialAwards = {
    bestUiux: pickBestLegacy('uiux'),
    bestPresentation: pickBestLegacy('presentation'),
    bestMarketFit: pickBestLegacy('marketFit'),
    bestScalability: pickBestLegacy('scalability'),
    bestTechnical: pickBestLegacy('technicalImplementation'),
    mostInnovative: pickBestLegacy('innovation'),
    bestDocumentation: pickBestLegacy('documentation')
  };

  return { rankings, specialAwards, awards };
};
