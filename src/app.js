const startBot = require('./whatsapp/bot')

process.on('unhandledRejection', console.error)
process.on('uncaughtException', console.error)

startBot()
