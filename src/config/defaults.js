export const DEFAULT_SCORING_CRITERIA = [
  { key: 'marketFit',    label: 'Market Fit',            max: 10 },
  { key: 'scalability',  label: 'Scalability',           max: 10 },
  { key: 'presentation', label: 'Presentation',          max: 10 },
  { key: 'uiux',         label: 'UI (User Interface)', max: 10 }
];

export const DEFAULT_AWARD_CATEGORIES = [
  {
    key: 'bestUiux',
    label: 'Best UI',
    description: 'Excellence in User Interface design',
    criterionKey: 'uiux',
    winnerTeamId: null
  },
  {
    key: 'bestPresentation',
    label: 'Best Presentation',
    description: 'Clarity, storytelling, and pitch delivery',
    criterionKey: 'presentation',
    winnerTeamId: null
  },
  {
    key: 'bestMarketFit',
    label: 'Best Market Fit',
    description: 'Strongest real-world problem and market alignment',
    criterionKey: 'marketFit',
    winnerTeamId: null
  },
  {
    key: 'bestScalability',
    label: 'Best Scalability',
    description: 'Architecture and growth readiness',
    criterionKey: 'scalability',
    winnerTeamId: null
  }
];

export const DEFAULT_ROUNDS = [
  {
    roundNumber: 1,
    name: 'Round 1',
    groupNames: ['Group A', 'Group B'],
    qualifyPerGroup: 3
  },
  {
    roundNumber: 2,
    name: 'Round 2 (Finals)',
    groupNames: [],
    qualifyPerGroup: 0
  }
];

export const LEGACY_CRITERIA_KEYS = new Set([
  'problemSolving',
  'technicalImplementation',
  'innovation',
  'uiux',
  'presentation',
  'scalability',
  'documentation'
]);

export function getActiveCriteria(settings) {
  if (Array.isArray(settings?.scoringCriteria) && settings.scoringCriteria.length > 0) {
    return settings.scoringCriteria;
  }
  return DEFAULT_SCORING_CRITERIA;
}

export function getActiveAwards(settings) {
  if (Array.isArray(settings?.awardCategories) && settings.awardCategories.length > 0) {
    return settings.awardCategories;
  }
  return DEFAULT_AWARD_CATEGORIES;
}

export function getActiveRounds(settings) {
  if (Array.isArray(settings?.rounds) && settings.rounds.length > 0) {
    return [...settings.rounds].sort((a, b) => a.roundNumber - b.roundNumber);
  }
  return DEFAULT_ROUNDS;
}

export function getCurrentRound(settings) {
  const rounds = getActiveRounds(settings);
  const num = Number(settings?.currentRound || 1);
  return rounds.some((r) => r.roundNumber === num) ? num : rounds[0].roundNumber;
}

export function getMaxScore(criteria) {
  return criteria.reduce((sum, c) => sum + Number(c.max || 0), 0);
}

export function getCriterionValue(score, key) {
  if (score?.criteriaScores && score.criteriaScores[key] !== undefined) {
    return Number(score.criteriaScores[key] || 0);
  }
  return Number(score?.[key] || 0);
}

/**
 * Extracts a numeric criterion score only when explicitly present and valid (>= 0).
 * Returns null for missing, NaN, non-finite, or negative values so incomplete
 * score sheets do not skew special award averages.
 */
export function getValidCriterionValue(score, key) {
  if (!score || !key) return null;
  const hasCriteriaMap =
    score.criteriaScores &&
    typeof score.criteriaScores === 'object' &&
    Object.keys(score.criteriaScores).length > 0;

  let raw;
  if (hasCriteriaMap) {
    if (!Object.prototype.hasOwnProperty.call(score.criteriaScores, key)) {
      return null;
    }
    raw = score.criteriaScores[key];
  } else if (LEGACY_CRITERIA_KEYS.has(key) && score[key] !== undefined && score[key] !== null) {
    raw = score[key];
  } else {
    return null;
  }

  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function getJudgeAssignedTeamIds(judge, roundNumber = 1) {
  const key = String(roundNumber);
  const ra = judge?.roundAssignments;
  if (ra && Array.isArray(ra[key])) {
    return ra[key].map((id) => (id?._id || id).toString());
  }
  if (Number(roundNumber) === 1) {
    return (judge?.assignedTeams || []).map((id) => (id?._id || id).toString());
  }
  return [];
}

export function getTeamRounds(team) {
  return Array.isArray(team?.rounds) ? team.rounds : [1];
}

export async function pruneTeamIdsFromJudges(JudgeModel, teamIds, onlyRound = null) {
  const removeSet = new Set((teamIds || []).map((id) => id.toString()));
  if (removeSet.size === 0) return;

  const judges = await JudgeModel.find();
  await Promise.all(
    judges.map((judge) => {
      let changed = false;

      if (!onlyRound || Number(onlyRound) === 1) {
        const prev = judge.assignedTeams || [];
        const next = prev.filter((id) => !removeSet.has(id.toString()));
        if (next.length !== prev.length) {
          judge.assignedTeams = next;
          changed = true;
        }
      }

      if (judge.roundAssignments && typeof judge.roundAssignments === 'object') {
        const nextMap = { ...judge.roundAssignments };
        const keys = onlyRound ? [String(onlyRound)] : Object.keys(nextMap);
        for (const k of keys) {
          if (Array.isArray(nextMap[k])) {
            const nextArr = nextMap[k].filter((id) => !removeSet.has(id.toString()));
            if (nextArr.length !== nextMap[k].length) {
              nextMap[k] = nextArr;
              changed = true;
            }
          }
        }
        if (changed) {
          judge.roundAssignments = nextMap;
          judge.markModified('roundAssignments');
        }
      }

      return changed ? judge.save() : Promise.resolve();
    })
  );
}
