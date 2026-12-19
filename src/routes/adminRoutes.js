import express from 'express';
import {
  createJudge, getJudges, deleteJudge, toggleJudge, assignJudgeTeams,
  getResults, lockScoring, toggleLeaderboardPublish, toggleRegistration,
  getSettings, updateScoringCriteria, updateAwardCategories, resolveAwardWinner, updateRoundSettings, assignGroups, promoteRoundQualifiers, getAnalytics, setupAdmin
} from '../controllers/adminController.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

router.post('/setup', setupAdmin);
router.get('/settings', protect, adminOnly, getSettings);
router.put('/settings/scoring', protect, adminOnly, updateScoringCriteria);
router.put('/settings/awards', protect, adminOnly, updateAwardCategories);
router.post('/awards/resolve', protect, adminOnly, resolveAwardWinner);
router.put('/settings/rounds', protect, adminOnly, updateRoundSettings);
router.post('/assign-groups', protect, adminOnly, assignGroups);
router.post('/promote-round', protect, adminOnly, promoteRoundQualifiers);
router.get('/analytics', protect, adminOnly, getAnalytics);
router.get('/results', protect, adminOnly, getResults);
router.post('/lock-scoring', protect, adminOnly, lockScoring);
router.post('/publish-leaderboard', protect, adminOnly, toggleLeaderboardPublish);
router.post('/toggle-registration', protect, adminOnly, toggleRegistration);
router.post('/judges', protect, adminOnly, createJudge);
router.get('/judges', protect, adminOnly, getJudges);
router.delete('/judges/:id', protect, adminOnly, deleteJudge);
router.patch('/judges/:id/toggle', protect, adminOnly, toggleJudge);
router.put('/judges/:id/teams', protect, adminOnly, assignJudgeTeams);

export default router;
