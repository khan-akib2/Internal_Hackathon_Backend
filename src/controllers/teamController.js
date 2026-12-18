import multer from 'multer';
import Team from '../models/Team.js';
import Score from '../models/Score.js';
import Judge from '../models/Judge.js';
import Settings from '../models/Settings.js';
import { runUpload } from '../middleware/upload.js';
import { roundQuery } from './scoreController.js';
import { getCurrentRound, getJudgeAssignedTeamIds, getTeamRounds, pruneTeamIdsFromJudges } from '../config/defaults.js';

export const getRegistrationStatus = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    res.json({ registrationOpen: settings ? settings.registrationOpen !== false : true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const registerTeam = async (req, res) => {
  try {
    const settings = await Settings.findOne();
    if (settings && settings.registrationOpen === false) {
      return res.status(403).json({ message: 'Registration is currently closed' });
    }
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }

  try {
    await runUpload(req, res);
  } catch (err) {
    if (err instanceof multer.MulterError || err.message?.includes('Only PDF') || err.message?.includes('40 MB')) {
      return res.status(400).json({ message: err.message });
    }
    return res.status(500).json({ message: 'File upload failed' });
  }

  try {
    if (!req.files?.prd?.[0] || !req.files?.trd?.[0] || !req.files?.pdf?.[0]) {
      return res.status(400).json({ message: 'Please upload all required documents (PRD, TRD, and Project PDF)' });
    }

    const { teamName, leaderName, email, members, institute, projectTitle, problemStatement, techStack } = req.body;

    const existing = await Team.findOne({ $or: [{ email }, { teamName }] });
    if (existing) {
      const field = existing.email === email ? 'Email' : 'Team name';
      return res.status(400).json({ message: `${field} already registered` });
    }

    const prdUrl = req.files?.prd?.[0] ? `/uploads/${req.files.prd[0].filename}` : '';
    const trdUrl = req.files?.trd?.[0] ? `/uploads/${req.files.trd[0].filename}` : '';
    const pdfUrl = req.files?.pdf?.[0] ? `/uploads/${req.files.pdf[0].filename}` : '';

    const membersArr = typeof members === 'string' ? members.split(',').map(m => m.trim()).filter(Boolean) : members || [];

    const team = await Team.create({
      teamName, leaderName, email, members: membersArr,
      institute, projectTitle, problemStatement, techStack, prdUrl, trdUrl, pdfUrl
    });

    res.status(201).json({
      message: 'Team registered successfully',
      team: { id: team._id, teamId: team.teamId, teamName: team.teamName }
    });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ message: err.message });
  }
};

export const getTeams = async (req, res) => {
  try {
    const filter = {};
    let activeRound = null;
    if (req.userRole === 'judge') {
      const settings = await Settings.findOne();
      activeRound = getCurrentRound(settings);
      const assigned = getJudgeAssignedTeamIds(req.user, activeRound);
      filter._id = { $in: assigned };
    }
    const teams = await Team.find(filter).sort({ createdAt: -1 });
    const result = activeRound
      ? teams.filter((t) => getTeamRounds(t).includes(activeRound))
      : teams;
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getTeam = async (req, res) => {
  try {
    if (req.userRole === 'judge') {
      const settings = await Settings.findOne();
      const activeRound = getCurrentRound(settings);
      const assigned = getJudgeAssignedTeamIds(req.user, activeRound);
      if (!assigned.includes(req.params.id)) {
        return res.status(403).json({ message: 'Team not assigned to you' });
      }
    }
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found' });
    res.json(team);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateTeam = async (req, res) => {
  if (req.is('multipart/form-data')) {
    try {
      await runUpload(req, res);
    } catch (err) {
      if (err instanceof multer.MulterError || err.message?.includes('Only PDF') || err.message?.includes('40 MB')) {
        return res.status(400).json({ message: err.message });
      }
      return res.status(500).json({ message: 'File upload failed' });
    }
  }

  try {
    const { teamName, leaderName, email, members, institute, projectTitle, problemStatement, techStack, prdUrl, trdUrl, pdfUrl, group, rounds } = req.body;

    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found' });

    if (teamName && teamName !== team.teamName) {
      const dup = await Team.findOne({ teamName, _id: { $ne: team._id } });
      if (dup) return res.status(400).json({ message: 'Team name already taken' });
    }
    if (email && email !== team.email) {
      const dup = await Team.findOne({ email, _id: { $ne: team._id } });
      if (dup) return res.status(400).json({ message: 'Email already registered' });
    }

    if (teamName !== undefined) team.teamName = teamName;
    if (leaderName !== undefined) team.leaderName = leaderName;
    if (email !== undefined) team.email = email;
    if (institute !== undefined) team.institute = institute;
    if (projectTitle !== undefined) team.projectTitle = projectTitle;
    if (problemStatement !== undefined) team.problemStatement = problemStatement;
    if (techStack !== undefined) team.techStack = techStack;
    if (group !== undefined) team.group = String(group).trim();
    let removedRounds = [];
    if (rounds !== undefined) {
      const prevRounds = getTeamRounds(team);
      const parsedRounds = Array.isArray(rounds)
        ? rounds.map(Number).filter((n) => Number.isFinite(n) && n >= 1)
        : String(rounds).split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 1);
      team.rounds = Array.from(new Set(parsedRounds));
      removedRounds = prevRounds.filter((r) => !team.rounds.includes(r));
    }
    if (req.files?.prd?.[0]) team.prdUrl = `/uploads/${req.files.prd[0].filename}`;
    else if (prdUrl !== undefined) team.prdUrl = prdUrl;
    if (req.files?.trd?.[0]) team.trdUrl = `/uploads/${req.files.trd[0].filename}`;
    else if (trdUrl !== undefined) team.trdUrl = trdUrl;
    if (req.files?.pdf?.[0]) team.pdfUrl = `/uploads/${req.files.pdf[0].filename}`;
    else if (pdfUrl !== undefined) team.pdfUrl = pdfUrl;
    if (members !== undefined) {
      team.members = typeof members === 'string' ? members.split(',').map(m => m.trim()).filter(Boolean) : members;
    }

    await team.save();
    for (const r of removedRounds) {
      await pruneTeamIdsFromJudges(Judge, [team._id.toString()], r);
    }
    res.json(team);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const deleteTeam = async (req, res) => {
  try {
    await Promise.all([
      Team.findByIdAndDelete(req.params.id),
      Score.deleteMany({ teamId: req.params.id }),
      pruneTeamIdsFromJudges(Judge, [req.params.id])
    ]);
    res.json({ message: 'Team deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const clearTeamScores = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found' });

    const roundNum = Number(req.query.round);
    const filter = Number.isFinite(roundNum) && roundNum >= 1
      ? { teamId: req.params.id, ...roundQuery(roundNum) }
      : { teamId: req.params.id };

    const [result] = await Promise.all([
      Score.deleteMany(filter),
      (() => {
        team.rounds = [];
        return team.save();
      })(),
      pruneTeamIdsFromJudges(Judge, [req.params.id])
    ]);

    res.json({
      message: result.deletedCount
        ? `Cleared ${result.deletedCount} score(s) and removed ${team.teamName} from all rounds`
        : `Removed ${team.teamName} from all rounds`,
      deletedCount: result.deletedCount,
      team
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const bulkDeleteTeams = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'No teams selected' });
    }
    const [teamRes] = await Promise.all([
      Team.deleteMany({ _id: { $in: ids } }),
      Score.deleteMany({ teamId: { $in: ids } }),
      pruneTeamIdsFromJudges(Judge, ids)
    ]);
    res.json({ message: `${teamRes.deletedCount} team(s) deleted`, deletedCount: teamRes.deletedCount });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
