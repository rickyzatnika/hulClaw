const mongoose = require('mongoose')
const CONFIG = require('../config')

const chatSchema = new mongoose.Schema({
  phoneNumber: { type: String, required: true, index: true },
  messages: [{
    role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
    content: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  }],
  context: {
    name: String,
    lastIntent: String,
    metadata: mongoose.Schema.Types.Mixed,
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
})

chatSchema.index({ phoneNumber: 1, updatedAt: -1 })

const Chat = mongoose.model('Chat', chatSchema)

const MAX_HISTORY = 20

let cachedConnection = null

async function connect() {
  if (cachedConnection) return cachedConnection
  try {
    const conn = await mongoose.connect(CONFIG.MONGODB_URI)
    cachedConnection = conn
    console.log('✅ MongoDB connected')
    return conn
  } catch (err) {
    console.error('❌ MongoDB connection error:', err.message)
    throw err
  }
}

async function getChatHistory(phoneNumber) {
  try {
    let chat = await Chat.findOne({ phoneNumber })
    if (!chat) {
      chat = await Chat.create({ phoneNumber, messages: [] })
    }
    return chat.messages.slice(-MAX_HISTORY)
  } catch (err) {
    console.error('getChatHistory error:', err.message)
    return []
  }
}

async function addMessage(phoneNumber, role, content) {
  try {
    const chat = await Chat.findOneAndUpdate(
      { phoneNumber },
      {
        $push: { messages: { role, content, timestamp: new Date() } },
        $set: { updatedAt: new Date() },
      },
      { upsert: true, new: true }
    )
    const excess = chat.messages.length - MAX_HISTORY * 2
    if (excess > 0) {
      await Chat.updateOne(
        { phoneNumber },
        { $pop: { messages: -excess } }
      )
    }
    return true
  } catch (err) {
    console.error('addMessage error:', err.message)
    return false
  }
}

async function resetChat(phoneNumber) {
  try {
    await Chat.deleteOne({ phoneNumber })
    return true
  } catch (err) {
    console.error('resetChat error:', err.message)
    return false
  }
}

module.exports = { connect, getChatHistory, addMessage, resetChat }
