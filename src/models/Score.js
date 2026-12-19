import mongoose from 'mongoose';
import { LEGACY_CRITERIA_KEYS } from '../config/defaults.js';

const scoreSchema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
  judgeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Judge', required: true },
  round: { type: Number, default: 1, min: 1 },
  problemSolving: { type: Number, min: 0, default: 0 },
  technicalImplementation: { type: Number, min: 0, default: 0 },
  innovation: { type: Number, min: 0, default: 0 },
  uiux: { type: Number, min: 0, default: 0 },
  presentation: { type: Number, min: 0, default: 0 },
  scalability: { type: Number, min: 0, default: 0 },
  documentation: { type: Number, min: 0, default: 0 },
  criteriaScores: { type: mongoose.Schema.Types.Mixed, default: {} },
  notes: { type: String, default: '' },
  totalScore: { type: Number, default: 0 },
  isDraft: { type: Boolean, default: false },
  submittedAt: { type: Date, default: Date.now }
});

scoreSchema.pre('save', function () {
  if (this.criteriaScores && Object.keys(this.criteriaScores).length > 0) {
    const sum = Object.values(this.criteriaScores).reduce((acc, v) => acc + Number(v || 0), 0);
    this.totalScore = Math.round(sum * 100) / 100;
    return;
  }
  let sum = 0;
  for (const key of LEGACY_CRITERIA_KEYS) {
    sum += Number(this[key] || 0);
  }
  this.totalScore = Math.round(sum * 100) / 100;
});

export default mongoose.model('Score', scoreSchema);
