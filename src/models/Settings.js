import mongoose from 'mongoose';
import { DEFAULT_SCORING_CRITERIA, DEFAULT_AWARD_CATEGORIES, DEFAULT_ROUNDS } from '../config/defaults.js';

const criterionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    max: { type: Number, required: true, min: 1 }
  },
  { _id: false }
);

const awardCategorySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    criterionKey: { type: String, default: '', trim: true },
    winnerTeamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null }
  },
  { _id: false }
);

const roundConfigSchema = new mongoose.Schema(
  {
    roundNumber: { type: Number, required: true, min: 1 },
    name: { type: String, required: true, trim: true },
    groupNames: { type: [String], default: [] },
    qualifyPerGroup: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const settingsSchema = new mongoose.Schema({
  scoringLocked: { type: Boolean, default: false },
  leaderboardPublished: { type: Boolean, default: false },
  registrationOpen: { type: Boolean, default: true },
  hackathonName: { type: String, default: 'NexHack2.0 Hackathon 2026' },
  scoringCriteria: { type: [criterionSchema], default: () => DEFAULT_SCORING_CRITERIA },
  awardCategories: { type: [awardCategorySchema], default: () => DEFAULT_AWARD_CATEGORIES },
  rounds: { type: [roundConfigSchema], default: () => DEFAULT_ROUNDS },
  currentRound: { type: Number, default: 1, min: 1 },
  updatedAt: { type: Date, default: Date.now }
});

export default mongoose.model('Settings', settingsSchema);
