const CONFIG = require('../config')

const API_URL = 'https://api.groq.com/openai/v1/chat/completions'

async function chat(messages, options = {}) {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: options.model || CONFIG.MODEL,
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1024,
      }),
    })

    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Groq API error ${res.status}: ${errText}`)
    }

    const data = await res.json()
    return data.choices?.[0]?.message?.content || ''
  } catch (err) {
    console.error('Groq chat error:', err.message)
    return null
  }
}

async function generateResponse(phoneNumber, userMessage, history) {
  const now = new Date()
  const tanggal = now.toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const jam = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  const systemPrompt = `Kamu adalah asisten AI yang membantu dan ramah.
Gunakan bahasa Indonesia yang santun dan natural.
Sekarang ${tanggal}, pukul ${jam} WIB.
Jika perlu informasi terbaru, kamu bisa mencari di web.
Jawab dengan singkat, padat, dan jelas (maks 200 kata).`

  const contextMessages = [
    { role: 'system', content: systemPrompt },
    ...(history || []).map(m => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: userMessage },
  ]

  return chat(contextMessages)
}

module.exports = { chat, generateResponse }
