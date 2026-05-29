process.env.TZ = 'Asia/Jakarta'
require('dotenv').config()

module.exports = {
  MONGODB_URI: process.env.MONGODB_URI,
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  TAVILY_API_KEY: process.env.TAVILY_API_KEY,
  MODEL: process.env.MODEL || 'llama-3.1-8b-instant',
  PORT: process.env.PORT || 8000,
}
