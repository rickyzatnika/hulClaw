const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
} = require('@whiskeysockets/baileys')

const fs = require('fs')
const path = require('path')
const express = require('express')
const QRCode = require('qrcode')
const CONFIG = require('../config')
const groq = require('../ai/groq')
const tavily = require('../ai/tavily')
const mongo = require('../database/mongo')

const app = express()
let lastQR = ''

app.get('/', async (req, res) => {
  if (!lastQR) {
    return res.send('✅ WhatsApp AI Assistant connected')
  }
  const qrImage = await QRCode.toDataURL(lastQR)
  res.send(`
    <h2>Scan QR untuk WhatsApp AI</h2>
    <img src="${qrImage}" width="300"/>
  `)
})

app.listen(CONFIG.PORT, () => {
  console.log(`🌐 Server: http://localhost:${CONFIG.PORT}`)
})

const spamMap = new Map()

function isSpam(phoneNumber) {
  const now = Date.now()
  const last = spamMap.get(phoneNumber) || 0
  if (now - last < 1000) return true
  spamMap.set(phoneNumber, now)
  return false
}

async function startBot() {
  await mongo.connect()

  const { state, saveCreds } = await useMultiFileAuthState('auth_info')
  const sock = makeWASocket({ auth: state })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      lastQR = qr
      console.log('📱 QR siap discan')
    }
    if (connection === 'open') {
      console.log('✅ WhatsApp connected')
      lastQR = ''
    }
    if (connection === 'close') {
      const retry =
        lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut
      console.log('⚠️ Disconnected:', retry ? 'reconnecting...' : 'logged out')
      if (retry) startBot()
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    const msg = messages[0]
    if (!msg.message || msg.key.fromMe) return

    const from = msg.key.remoteJid
    if (from.endsWith('@g.us')) return

    const phoneNumber = from.split('@')[0]

    let text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      msg.message.buttonsResponseMessage?.selectedDisplayText ||
      msg.message.buttonsResponseMessage?.selectedButtonId ||
      msg.message.listResponseMessage?.title ||
      msg.message.listResponseMessage?.singleSelectReply?.selectedRowId ||
      ''

    const isAudio = !!msg.message.audioMessage

    if (!text && !isAudio) return

    if (isAudio) {
      try {
        try { await sock.sendPresenceUpdate('composing', from) } catch { }
        const buffer = await downloadMediaMessage(
          msg, 'buffer', {},
          { reuploadRequest: sock.updateMediaMessage }
        )
        const tempDir = path.join(__dirname, '../../temp')
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true })
        const fileName = `${Date.now()}.ogg`
        const filePath = path.join(tempDir, fileName)
        fs.writeFileSync(filePath, buffer)

        const transcript = await transcribeAudio(filePath)
        fs.unlinkSync(filePath)

        if (!transcript) {
          await sock.sendMessage(from, { text: 'Maaf, voice note tidak terbaca 😅' })
          return
        }
        text = transcript
      } catch (err) {
        console.error('Audio error:', err.message)
        await sock.sendMessage(from, { text: 'Gagal memproses voice note 😅' })
        return
      }
    }

    // Only respond to text messages starting with @
    if (!isAudio && !text.startsWith('@')) return
    if (!isAudio) text = text.slice(1).trim()
    if (!text) return

    console.log(`📩 ${phoneNumber}: ${text}`)

    if (isSpam(phoneNumber)) {
      await sock.sendMessage(from, { text: 'Mohon tunggu sebentar ya 😊' })
      return
    }

    if (text === '!reset') {
      await mongo.resetChat(phoneNumber)
      await sock.sendMessage(from, { text: 'Riwayat chat dihapus ✅' })
      return
    }

    if (text === '!search') {
      await sock.sendMessage(from, { text: 'Gunakan: !cari <pertanyaan>' })
      return
    }

    try {
      try { await sock.sendPresenceUpdate('composing', from) } catch { }

      if (text.startsWith('!cari ')) {
        const query = text.slice(6).trim()
        if (!query) {
          await sock.sendMessage(from, { text: 'Masukkan kata kunci pencarian' })
          return
        }
        const searchResult = await tavily.search(query)
        if (!searchResult) {
          await sock.sendMessage(from, { text: 'Gagal mencari 😅' })
          return
        }
        let reply = `🔍 *Hasil pencarian:* ${query}\n\n`
        if (searchResult.answer) {
          reply += `${searchResult.answer}\n\n`
        }
        searchResult.results.slice(0, 3).forEach((r, i) => {
          reply += `${i + 1}. ${r.title}\n${r.url}\n${r.content?.slice(0, 150)}...\n\n`
        })
        await sock.sendMessage(from, { text: reply.trim() })
        return
      }

      const history = await mongo.getChatHistory(phoneNumber)
      const reply = await groq.generateResponse(phoneNumber, text, history)

      if (reply) {
        await mongo.addMessage(phoneNumber, 'user', text)
        await mongo.addMessage(phoneNumber, 'assistant', reply)
        await sock.sendMessage(from, { text: reply })
        console.log(`🤖 Reply to ${phoneNumber}: ${reply.slice(0, 100)}...`)
      } else {
        await sock.sendMessage(from, { text: 'Maaf, saya sedang bermasalah 😅 Coba lagi nanti ya.' })
      }
    } catch (err) {
      console.error('Error:', err.message)
      await sock.sendMessage(from, { text: 'Error 😅' })
    }
  })
}

module.exports = startBot
