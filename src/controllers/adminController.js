import Judge from '../models/Judge.js';
import Admin from '../models/Admin.js';
import Score from '../models/Score.js';
import Team from '../models/Team.js';
import Settings from '../models/Settings.js';
import { calculateWinners } from '../utils/winnerCalc.js';
import { getActiveCriteria, getActiveAwards, getActiveRounds, getCurrentRound, getMaxScore, getTeamRounds, pruneTeamIdsFromJudges } from '../config/defaults.js';
import { roundQuery } from './scoreController.js';

export const createJudge = async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const existing = await Judge.findOne({ email });
    if (existing) return res.status(400).json({ message: 'Judge already exists' });
    const judge = await Judge.create({ name, email, password });
    res.status(201).json({ message: 'Judge created', judge: { id: judge._id, name: judge.name, email: judge.email } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getJudges = async (req, res) => {
  try {
    const judges = await Judge.find()
      .select('-password')
      .populate('assignedTeams', 'teamId teamName group rounds')
      .sort({ createdAt: -1 });
    res.json(judges);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const assignJudgeTeams = async (req, res) => {
  try {
    const { teamIds, roundNumber } = req.body;
    if (!Array.isArray(teamIds)) {
      return res.status(400).json({ message: 'teamIds must be an array' });
    }
    const [judge, settings] = await Promise.all([
      Judge.findById(req.params.id),
      Settings.findOne()
    ]);
    if (!judge) return res.status(404).json({ message: 'Judge not found' });

    const targetRound = Number(roundNumber) || getCurrentRound(settings);
    const validTeams = await Team.find({ _id: { $in: teamIds } }).select('_id');
    const validIds = validTeams.map((t) => t._id.toString());

    const nextMap = { ...(judge.roundAssignments || {}) };
    nextMap[String(targetRound)] = validIds;
    judge.roundAssignments = nextMap;
    judge.markModified('roundAssignments');
    if (targetRound === 1) {
      judge.assignedTeams = validTeams.map((t) => t._id);
    }
    await judge.save();

    const updated = await Judge.findById(judge._id)
      .select('-password')
      .populate('assignedTeams', 'teamId teamName group rounds');
    res.json({
      message: `Assigned ${validIds.length} teams to ${updated.name} for Round ${targetRound}`,
      judge: updated
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const deleteJudge = async (req, res) => {
  try {
    await Judge.findByIdAndDelete(req.params.id);
    res.json({ message: 'Judge deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const toggleJudge = async (req, res) => {
  try {
    const judge = await Judge.findById(req.params.id);
    if (!judge) return res.status(404).json({ message: 'Judge not found' });
    judge.isActive = !judge.isActive;
    await judge.save();
    res.json({ message: `Judge ${judge.isActive ? 'activated' : 'deactivated'}`, isActive: judge.isActive });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getResults = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const rounds = getActiveRounds(settings);
    const currentRound = getCurrentRound(settings);
    const requestedRound = Number(req.query.round);
    const selectedRound = rounds.some((r) => r.roundNumber === requestedRound) ? requestedRound : currentRound;
    const roundConfig = rounds.find((r) => r.roundNumber === selectedRound) || rounds[0];

    const [allFinalizedScores, teams] = await Promise.all([
      Score.find({ isDraft: false })
        .populate('teamId', 'teamName projectTitle teamId institute leaderName group rounds')
        .populate('judgeId', 'name email'),
      Team.find().select('teamName projectTitle teamId institute leaderName group rounds')
    ]);
    const scores = allFinalizedScores.filter((s) => Number(s.round || 1) === selectedRound);
    const teamsMap = new Map(teams.map((t) => [t._id.toString(), t]));
    const criteria = getActiveCriteria(settings);
    const { rankings, specialAwards, awards } = calculateWinners(scores, settings, teamsMap, allFinalizedScores);
    res.json({
      rankings,
      specialAwards,
      awards,
      criteria,
      maxScore: getMaxScore(criteria),
      scores,
      rounds,
      currentRound,
      selectedRound,
      roundConfig
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const lockScoring = async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.scoringLocked = !settings.scoringLocked;
    settings.updatedAt = new Date();
    await settings.save();
    res.json({ locked: settings.scoringLocked });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const toggleLeaderboardPublish = async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.leaderboardPublished = !settings.leaderboardPublished;
    settings.updatedAt = new Date();
    await settings.save();
    res.json({ published: settings.leaderboardPublished });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const toggleRegistration = async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.registrationOpen = !settings.registrationOpen;
    settings.updatedAt = new Date();
    await settings.save();
    res.json({ registrationOpen: settings.registrationOpen });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getSettings = async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = await Settings.create({});
    const criteria = getActiveCriteria(settings);
    const awards = getActiveAwards(settings);
    const rounds = getActiveRounds(settings);
    const currentRound = getCurrentRound(settings);
    res.json({
      ...settings.toObject(),
      scoringCriteria: criteria,
      awardCategories: awards,
      rounds,
      currentRound,
      maxScore: getMaxScore(criteria)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

function toSlug(label, existingKeys) {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)/g, (_, c) => c.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '') || 'custom';
  let key = base;
  let i = 2;
  while (existingKeys.has(key)) key = `${base}${i++}`;
  existingKeys.add(key);
  return key;
}

export const updateScoringCriteria = async (req, res) => {
  try {
    const { criteria } = req.body;
    if (!Array.isArray(criteria) || criteria.length === 0) {
      return res.status(400).json({ message: 'At least one scoring criterion is required' });
    }

    const usedKeys = new Set();
    const cleaned = [];
    for (const item of criteria) {
      const label = String(item?.label || '').trim();
      const max = Number(item?.max);
      if (!label) return res.status(400).json({ message: 'Every criterion must have a label' });
      if (!Number.isFinite(max) || max < 1 || max > 1000) {
        return res.status(400).json({ message: `Invalid max marks for "${label}"` });
      }
      const rawKey = String(item?.key || '').trim();
      const key = rawKey && !usedKeys.has(rawKey)
        ? (usedKeys.add(rawKey), rawKey)
        : toSlug(label, usedKeys);
      cleaned.push({ key, label, max: Math.round(max) });
    }

    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.scoringCriteria = cleaned;
    settings.updatedAt = new Date();
    await settings.save();

    res.json({ scoringCriteria: settings.scoringCriteria, maxScore: getMaxScore(cleaned) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateAwardCategories = async (req, res) => {
  try {
    const { categories } = req.body;
    if (!Array.isArray(categories)) {
      return res.status(400).json({ message: 'Categories must be an array' });
    }

    const usedKeys = new Set();
    const cleaned = [];
    for (const item of categories) {
      const label = String(item?.label || '').trim();
      if (!label) return res.status(400).json({ message: 'Every award category must have a title' });
      const rawKey = String(item?.key || '').trim();
      const key = rawKey && !usedKeys.has(rawKey)
        ? (usedKeys.add(rawKey), rawKey)
        : toSlug(label, usedKeys);
      cleaned.push({
        key,
        label,
        description: String(item?.description || '').trim(),
        criterionKey: String(item?.criterionKey || '').trim(),
        winnerTeamId: item?.winnerTeamId || null
      });
    }

    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.awardCategories = cleaned;
    settings.updatedAt = new Date();
    await settings.save();

    res.json({ awardCategories: settings.awardCategories });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const resolveAwardWinner = async (req, res) => {
  try {
    const { awardKey, winnerTeamId } = req.body || {};
    const key = String(awardKey || '').trim();
    if (!key) {
      return res.status(400).json({ message: 'Award category key is required' });
    }

    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();

    const currentCategories = getActiveAwards(settings).map((a) =>
      typeof a.toObject === 'function' ? a.toObject() : { ...a }
    );
    const idx = currentCategories.findIndex((a) => a.key === key);
    if (idx === -1) {
      return res.status(404).json({ message: 'Award category not found' });
    }

    if (winnerTeamId) {
      const team = await Team.findById(winnerTeamId).select('_id teamName');
      if (!team) {
        return res.status(404).json({ message: 'Selected team not found' });
      }
      currentCategories[idx].winnerTeamId = team._id;
    } else {
      currentCategories[idx].winnerTeamId = null;
    }

    settings.awardCategories = currentCategories;
    settings.updatedAt = new Date();
    await settings.save();

    res.json({
      message: winnerTeamId ? 'Award tie resolved' : 'Award resolution cleared',
      awardCategories: settings.awardCategories
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateRoundSettings = async (req, res) => {
  try {
    const { rounds, currentRound } = req.body;
    if (!Array.isArray(rounds) || rounds.length === 0) {
      return res.status(400).json({ message: 'At least one round is required' });
    }

    const cleaned = rounds.map((r, idx) => {
      const name = String(r?.name || '').trim() || `Round ${idx + 1}`;
      const rawGroups = Array.isArray(r?.groupNames)
        ? r.groupNames
        : String(r?.groupNames || '').split(',');
      const groupNames = rawGroups.map((g) => String(g).trim()).filter(Boolean);
      const qualifyPerGroup = Math.max(0, Math.round(Number(r?.qualifyPerGroup || 0)));
      return {
        roundNumber: idx + 1,
        name,
        groupNames,
        qualifyPerGroup
      };
    });

    const targetRound = Number(currentRound);
    const validCurrent = cleaned.some((r) => r.roundNumber === targetRound)
      ? targetRound
      : cleaned[0].roundNumber;

    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.rounds = cleaned;
    settings.currentRound = validCurrent;
    settings.updatedAt = new Date();
    await settings.save();

    res.json({ rounds: settings.rounds, currentRound: settings.currentRound });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const assignGroups = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const rounds = getActiveRounds(settings);
    const roundNumber = Number(req.body?.roundNumber || getCurrentRound(settings));
    const roundCfg = rounds.find((r) => r.roundNumber === roundNumber);
    const groupNames = roundCfg?.groupNames || [];
    if (groupNames.length === 0) {
      return res.status(400).json({ message: `Round ${roundNumber} has no groups configured` });
    }

    const teams = await Team.find().sort({ createdAt: 1 });
    const eligible = teams.filter((t) => getTeamRounds(t).includes(roundNumber));

    await Promise.all(
      eligible.map((team, idx) => {
        team.group = groupNames[idx % groupNames.length];
        return team.save();
      })
    );

    res.json({ message: `Assigned ${eligible.length} teams across ${groupNames.length} groups`, count: eligible.length });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const promoteRoundQualifiers = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const rounds = getActiveRounds(settings);
    const fromRound = Number(req.body?.fromRound || getCurrentRound(settings));
    const toRound = Number(req.body?.toRound || fromRound + 1);

    const fromCfg = rounds.find((r) => r.roundNumber === fromRound);
    const toCfg = rounds.find((r) => r.roundNumber === toRound);
    if (!fromCfg || !toCfg) {
      return res.status(400).json({ message: 'Invalid source or target round' });
    }
    const qualifyCount = Number(fromCfg.qualifyPerGroup || 0);
    if (qualifyCount < 1) {
      return res.status(400).json({ message: `Set "Qualifiers per group" (>= 1) for ${fromCfg.name} first` });
    }

    const [scores, teams] = await Promise.all([
      Score.find({ isDraft: false, ...roundQuery(fromRound) })
        .populate('teamId', 'teamName projectTitle teamId institute leaderName group rounds'),
      Team.find()
    ]);
    const teamsMap = new Map(teams.map((t) => [t._id.toString(), t]));
    const { rankings } = calculateWinners(scores, settings, teamsMap);

    const qualifiedIds = new Set();
    if (fromCfg.groupNames && fromCfg.groupNames.length > 0) {
      for (const gName of fromCfg.groupNames) {
        const groupRanked = rankings.filter((r) => r.team?.group === gName);
        groupRanked.slice(0, qualifyCount).forEach((r) => {
          if (r.team?._id) qualifiedIds.add(r.team._id.toString());
        });
      }
    } else {
      rankings.slice(0, qualifyCount).forEach((r) => {
        if (r.team?._id) qualifiedIds.add(r.team._id.toString());
      });
    }

    if (qualifiedIds.size === 0) {
      return res.status(400).json({ message: 'No scored teams found to promote from this round' });
    }

    const demotedIds = teams
      .filter((t) => !qualifiedIds.has(t._id.toString()))
      .map((t) => t._id.toString());

    await Promise.all([
      ...teams.map((team) => {
        const existingRounds = getTeamRounds(team);
        const nextRounds = existingRounds.filter((r) => r !== toRound);
        if (qualifiedIds.has(team._id.toString())) nextRounds.push(toRound);
        team.rounds = Array.from(new Set(nextRounds)).sort((a, b) => a - b);
        return team.save();
      }),
      pruneTeamIdsFromJudges(Judge, demotedIds, toRound)
    ]);

    if (settings) {
      settings.currentRound = toRound;
      settings.updatedAt = new Date();
      await settings.save();
    }

    res.json({
      message: `Promoted ${qualifiedIds.size} teams to ${toCfg.name} and switched active round to ${toCfg.name}`,
      promotedCount: qualifiedIds.size,
      currentRound: toRound
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getAnalytics = async (req, res) => {
  try {
    const [teamIds, judges, settings] = await Promise.all([
      Team.distinct('_id'),
      Judge.countDocuments(),
      Settings.findOne()
    ]);
    const allScores = await Score.find({ isDraft: false, teamId: { $in: teamIds } });
    const avgScore = allScores.length
      ? (allScores.reduce((a, b) => a + b.totalScore, 0) / allScores.length).toFixed(1)
      : 0;
    const maxScore = getMaxScore(getActiveCriteria(settings));
    res.json({ teams: teamIds.length, judges, scores: allScores.length, avgScore, maxScore });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const setupAdmin = async (req, res) => {
  try {
    const { name, email, password, secretKey } = req.body;
    if (secretKey !== process.env.ADMIN_SECRET_KEY)
      return res.status(403).json({ message: 'Invalid secret key' });
    const existing = await Admin.findOne({ email });
    if (existing) return res.status(400).json({ message: 'Admin already exists' });
    const admin = await Admin.create({ name, email, password });
    res.status(201).json({ message: 'Admin created', id: admin._id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
