export const DEFAULT_SCORING_CRITERIA = [
  { key: 'problemSolving',          label: 'Problem Solving',          max: 20 },
  { key: 'technicalImplementation', label: 'Technical Implementation', max: 20 },
  { key: 'innovation',              label: 'Innovation',               max: 20 },
  { key: 'uiux',                    label: 'UI / UX Design',           max: 15 },
  { key: 'presentation',            label: 'Presentation',             max: 10 },
  { key: 'scalability',             label: 'Scalability',              max: 10 },
  { key: 'documentation',           label: 'Documentation',            max: 5  }
];

export const DEFAULT_AWARD_CATEGORIES = [
  {
    key: 'bestUiux',
    label: 'Best UI/UX Design',
    description: 'Outstanding visual design and user experience',
    criterionKey: 'uiux',
    winnerTeamId: null
  },
  {
    key: 'bestTechnical',
    label: 'Best Technical Build',
    description: 'Engineering excellence and code quality',
    criterionKey: 'technicalImplementation',
    winnerTeamId: null
  },
  {
    key: 'mostInnovative',
    label: 'Most Innovative',
    description: 'Creative and novel problem-solving approach',
    criterionKey: 'innovation',
    winnerTeamId: null
  },
  {
    key: 'bestDocumentation',
    label: 'Best Documentation',
    description: 'Comprehensive PRD & TRD quality',
    criterionKey: 'documentation',
    winnerTeamId: null
  }
];

export const LEGACY_CRITERIA_KEYS = new Set(DEFAULT_SCORING_CRITERIA.map((c) => c.key));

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

export function getMaxScore(criteria) {
  return criteria.reduce((sum, c) => sum + Number(c.max || 0), 0);
}

export function getCriterionValue(score, key) {
  if (score?.criteriaScores && score.criteriaScores[key] !== undefined) {
    return Number(score.criteriaScores[key] || 0);
  }
  return Number(score?.[key] || 0);
}
