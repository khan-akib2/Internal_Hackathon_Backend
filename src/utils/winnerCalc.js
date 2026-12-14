import { getActiveCriteria, getActiveAwards, getCriterionValue } from '../config/defaults.js';

export const calculateWinners = (scores, settings = null, teamsMap = null) => {
  const criteria = getActiveCriteria(settings);
  const awardDefs = getActiveAwards(settings);
  const teamMap = {};

  scores.forEach((score) => {
    if (!score.teamId) return;
    const id = score.teamId._id?.toString() || score.teamId.toString();
    if (!teamMap[id]) {
      teamMap[id] = {
        team: score.teamId,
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

    teamMap[id].totalScores.push(Number(score.totalScore || 0));
    criteria.forEach((c) => {
      teamMap[id].criteriaBuckets[c.key].push(getCriterionValue(score, c.key));
    });
    Object.keys(teamMap[id].legacy).forEach((key) => {
      teamMap[id].legacy[key].push(getCriterionValue(score, key));
    });
  });

  const avg = (arr) => (arr?.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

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

  const awards = awardDefs.map((def) => {
    const winnerId = def.winnerTeamId?._id?.toString() || def.winnerTeamId?.toString() || '';
    if (winnerId) {
      const ranked = rankingById.get(winnerId);
      const teamObj = ranked?.team || teamsMap?.get(winnerId) || null;
      return {
        key: def.key,
        label: def.label,
        description: def.description || '',
        criterionKey: def.criterionKey || '',
        winnerTeamId: winnerId,
        team: teamObj,
        score: ranked
          ? def.criterionKey
            ? ranked.avgByCriterion[def.criterionKey] ?? ranked.avgTotal
            : ranked.avgTotal
          : null
      };
    }

    if (def.criterionKey && rankings.length > 0) {
      const top = [...rankings].sort(
        (a, b) => (b.avgByCriterion[def.criterionKey] || 0) - (a.avgByCriterion[def.criterionKey] || 0)
      )[0];
      return {
        key: def.key,
        label: def.label,
        description: def.description || '',
        criterionKey: def.criterionKey,
        winnerTeamId: null,
        team: top?.team || null,
        score: top ? (top.avgByCriterion[def.criterionKey] ?? 0) : null
      };
    }

    return {
      key: def.key,
      label: def.label,
      description: def.description || '',
      criterionKey: def.criterionKey || '',
      winnerTeamId: null,
      team: null,
      score: null
    };
  });

  const specialAwards = {
    bestUiux: [...rankings].sort((a, b) => b.avgUiux - a.avgUiux)[0],
    bestTechnical: [...rankings].sort((a, b) => b.avgTechnical - a.avgTechnical)[0],
    mostInnovative: [...rankings].sort((a, b) => b.avgInnovation - a.avgInnovation)[0],
    bestDocumentation: [...rankings].sort((a, b) => b.avgDocumentation - a.avgDocumentation)[0]
  };

  return { rankings, specialAwards, awards };
};
