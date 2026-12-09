import mongoose from 'mongoose';

const settingsSchema = new mongoose.Schema({
  scoringLocked: { type: Boolean, default: false },
  leaderboardPublished: { type: Boolean, default: false },
  registrationOpen: { type: Boolean, default: true },
  hackathonName: { type: String, default: 'NexHack2.0 Hackathon 2026' },
  updatedAt: { type: Date, default: Date.now }
});

export default mongoose.model('Settings', settingsSchema);
