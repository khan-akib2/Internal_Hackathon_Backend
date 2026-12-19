import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const judgeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, default: 'judge' },
  isActive: { type: Boolean, default: true },
  assignedTeams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Team' }],
  roundAssignments: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now }
});

judgeSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

judgeSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

export default mongoose.model('Judge', judgeSchema);
