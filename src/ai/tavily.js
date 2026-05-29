const CONFIG = require('../config')

const API_URL = 'https://api.tavily.com/search'

async function search(query) {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        api_key: CONFIG.TAVILY_API_KEY,
        query,
        search_depth: 'basic',
        max_results: 5,
        include_answer: true,
      }),
    })

    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Tavily API error ${res.status}: ${errText}`)
    }

    const data = await res.json()
    return {
      answer: data.answer || '',
      results: (data.results || []).map(r => ({
        title: r.title,
        url: r.url,
        content: r.content,
      })),
    }
  } catch (err) {
    console.error('Tavily search error:', err.message)
    return null
  }
}

module.exports = { search }
