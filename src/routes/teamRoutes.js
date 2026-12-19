import express from 'express';
import { registerTeam, getRegistrationStatus, getTeams, getTeam, updateTeam, deleteTeam, bulkDeleteTeams, clearTeamScores } from '../controllers/teamController.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

router.get('/registration-status', getRegistrationStatus);
router.post('/register', registerTeam);
router.post('/bulk-delete', protect, adminOnly, bulkDeleteTeams);
router.get('/', protect, getTeams);
router.get('/:id', protect, getTeam);
router.put('/:id', protect, adminOnly, updateTeam);
router.delete('/:id/scores', protect, adminOnly, clearTeamScores);
router.delete('/:id', protect, adminOnly, deleteTeam);

export default router;
