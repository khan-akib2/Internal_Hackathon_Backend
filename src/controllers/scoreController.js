import jwt from 'jsonwebtoken';
import Score from '../models/Score.js';
import Team from '../models/Team.js';
import { calculateWinners } from '../utils/winnerCalc.js';
import Settings from '../models/Settings.js';
import {
  getActiveCriteria,
  getActiveAwards,
  getActiveRounds,
  getCurrentRound,
  getMaxScore,
  getCriterionValue,
  LEGACY_CRITERIA_KEYS
} from '../config/defaults.js';

export const roundQuery = (roundNum) =>
  roundNum === 1
    ? { $or: [{ round: 1 }, { round: { $exists: false } }] }
    : { round: roundNum };

export const getScoringConfig = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const criteria = getActiveCriteria(settings);
    const awards = getActiveAwards(settings);
    const rounds = getActiveRounds(settings);
    const currentRound = getCurrentRound(settings);
    res.json({ criteria, maxScore: getMaxScore(criteria), awards, rounds, currentRound });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const submitScore = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    if (settings?.scoringLocked) return res.status(403).json({ message: 'Scoring is locked' });

    if (req.userRole === 'judge') {
      const assigned = (req.user?.assignedTeams || []).map((id) => id.toString());
      if (!assigned.includes(req.params.teamId)) {
        return res.status(403).json({ message: 'This team is not assigned to you' });
      }
    }

    const activeRound = getCurrentRound(settings);
    const { teamId, criteriaScores: incomingMap, notes, isDraft } = req.body;

    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: 'Team not found' });

    if (req.userRole === 'judge') {
      const assigned = (req.user?.assignedTeams || []).map((id) => id.toString());
      if (!assigned.includes(team._id.toString())) {
        return res.status(403).json({ message: 'This team is not assigned to you' });
      }
    }

    const teamRounds = Array.isArray(team.rounds) && team.rounds.length > 0 ? team.rounds : [1];
    if (!teamRounds.includes(activeRound)) {
      return res.status(403).json({ message: `Team is not in Round ${activeRound}` });
    }

    const rFilter = roundQuery(activeRound);
    const existing = await Score.findOne({ teamId, judgeId: req.user._id, isDraft: false, ...rFilter });
    if (existing && !isDraft) return res.status(400).json({ message: `Score already submitted for this team in Round ${activeRound}` });

    const criteria = getActiveCriteria(settings);
    const criteriaScores = {};
    const legacyFields = {};
    let totalScore = 0;

    for (const c of criteria) {
      const raw = incomingMap?.[c.key] ?? req.body?.[c.key] ?? 0;
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0 || val > c.max) {
        return res.status(400).json({ message: `Score for ${c.label} must be between 0 and ${c.max}` });
      }
      criteriaScores[c.key] = val;
      if (LEGACY_CRITERIA_KEYS.has(c.key)) legacyFields[c.key] = val;
      totalScore += val;
    }

    let score;
    const draft = await Score.findOne({ teamId, judgeId: req.user._id, isDraft: true, ...rFilter });

    const scoreData = {
      teamId,
      judgeId: req.user._id,
      round: activeRound,
      ...legacyFields,
      criteriaScores,
      totalScore,
      notes: notes || '',
      isDraft: Boolean(isDraft)
    };

    if (draft) {
      Object.assign(draft, scoreData);
      score = await draft.save();
    } else {
      score = await Score.create(scoreData);
    }

    res.status(201).json({ message: isDraft ? 'Draft saved' : 'Score submitted', score });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getScores = async (req, res) => {
  try {
    const scores = await Score.find({ isDraft: false })
      .populate('teamId', 'teamName projectTitle teamId')
      .populate('judgeId', 'name email');
    res.json(scores.filter(s => s.teamId));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

function isPrivilegedViewer(req) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return false;
  try {
    const decoded = jwt.verify(auth.split(' ')[1], process.env.JWT_SECRET);
    return decoded.role === 'admin' || decoded.role === 'judge';
  } catch {
    return false;
  }
}

export const getLeaderboard = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const published = Boolean(settings?.leaderboardPublished);
    const privileged = isPrivilegedViewer(req);
    const rounds = getActiveRounds(settings);
    const currentRound = getCurrentRound(settings);
    const requestedRound = Number(req.query.round);
    const selectedRound = rounds.some((r) => r.roundNumber === requestedRound) ? requestedRound : currentRound;
    const roundConfig = rounds.find((r) => r.roundNumber === selectedRound) || rounds[0];

    // Keep team results private to admins and judges. Publishing controls the
    // public announcement state, but must not expose scores on the audience page.
    if (!privileged) {
      return res.json({
        published: false,
        preview: false,
        rankings: [],
        specialAwards: {},
        awards: [],
        maxScore: getMaxScore(getActiveCriteria(settings)),
        rounds,
        currentRound,
        selectedRound,
        roundConfig
      });
    }

    const [scores, teams] = await Promise.all([
      Score.find({ isDraft: false, ...roundQuery(selectedRound) })
        .populate('teamId', 'teamName projectTitle teamId institute group rounds'),
      Team.find().select('teamName projectTitle teamId institute group rounds')
    ]);
    const teamsMap = new Map(teams.map((t) => [t._id.toString(), t]));
    const criteria = getActiveCriteria(settings);
    const { rankings, specialAwards, awards } = calculateWinners(scores, settings, teamsMap);
    res.json({
      published,
      preview: !published && privileged,
      rankings,
      specialAwards,
      awards,
      criteria,
      maxScore: getMaxScore(criteria),
      rounds,
      currentRound,
      selectedRound,
      roundConfig
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getJudgeScores = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const activeRound = getCurrentRound(settings);
    const scores = await Score.find({ judgeId: req.user._id, ...roundQuery(activeRound) })
      .populate('teamId', 'teamName projectTitle teamId group rounds');
    res.json(scores.filter(s => s.teamId));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getDraftScore = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const activeRound = getCurrentRound(settings);
    const draft = await Score.findOne({
      teamId: req.params.teamId,
      judgeId: req.user._id,
      isDraft: true,
      ...roundQuery(activeRound)
    });
    if (!draft) return res.json(null);
    const criteria = getActiveCriteria(settings);
    const criteriaScores = {};
    for (const c of criteria) criteriaScores[c.key] = getCriterionValue(draft, c.key);
    res.json({ ...draft.toObject(), criteriaScores });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const undoScore = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    if (settings?.scoringLocked) return res.status(403).json({ message: 'Scoring is locked' });

    if (req.userRole === 'judge') {
      const assigned = (req.user?.assignedTeams || []).map((id) => id.toString());
      if (!assigned.includes(req.params.teamId)) {
        return res.status(403).json({ message: 'This team is not assigned to you' });
      }
    }

    const activeRound = getCurrentRound(settings);
    const rFilter = roundQuery(activeRound);
    const submitted = await Score.findOne({
      teamId: req.params.teamId,
      judgeId: req.user._id,
      isDraft: false,
      ...rFilter
    });
    if (!submitted) {
      return res.status(404).json({ message: 'No submitted evaluation found for this team' });
    }

    await Score.deleteMany({
      teamId: req.params.teamId,
      judgeId: req.user._id,
      isDraft: true,
      ...rFilter
    });

    submitted.isDraft = true;
    await submitted.save();

    res.json({ message: 'Evaluation undone. You can now re-evaluate this team.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
