import Judge from '../models/Judge.js';
import Admin from '../models/Admin.js';
import Score from '../models/Score.js';
import Team from '../models/Team.js';
import Settings from '../models/Settings.js';
import { calculateWinners } from '../utils/winnerCalc.js';
import { getActiveCriteria, getActiveAwards, getMaxScore } from '../config/defaults.js';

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
    const judges = await Judge.find().select('-password').sort({ createdAt: -1 });
    res.json(judges);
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
    const [scores, settings, teams] = await Promise.all([
      Score.find({ isDraft: false })
        .populate('teamId', 'teamName projectTitle teamId institute leaderName')
        .populate('judgeId', 'name email'),
      Settings.findOne(),
      Team.find().select('teamName projectTitle teamId institute leaderName')
    ]);
    const teamsMap = new Map(teams.map((t) => [t._id.toString(), t]));
    const criteria = getActiveCriteria(settings);
    const { rankings, specialAwards, awards } = calculateWinners(scores, settings, teamsMap);
    res.json({ rankings, specialAwards, awards, criteria, maxScore: getMaxScore(criteria), scores });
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
    res.json({
      ...settings.toObject(),
      scoringCriteria: criteria,
      awardCategories: awards,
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
