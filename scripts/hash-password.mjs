import { randomBytes, scryptSync } from 'node:crypto'
import readline from 'node:readline'

const args = process.argv.slice(2)

if (args.includes('--secret')) {
  console.log(`AUTH_SESSION_SECRET=${randomBytes(48).toString('base64url')}`)
  process.exit(0)
}

function askHidden(question) {
  return new Promise(resolve => {
    const input = process.stdin
    const output = process.stdout
    output.write(question)
    readline.emitKeypressEvents(input)
    if (input.isTTY) input.setRawMode(true)
    input.resume()
    let value = ''
    const cleanup = () => {
      input.removeListener('keypress', onKeypress)
      if (input.isTTY) input.setRawMode(false)
      input.pause()
    }
    const onKeypress = (str, key = {}) => {
      if (key.ctrl && key.name === 'c') {
        cleanup()
        output.write('\n')
        process.exit(130)
      }
      if (key.name === 'return' || key.name === 'enter') {
        cleanup()
        output.write('\n')
        resolve(value)
        return
      }
      if (key.name === 'backspace') {
        value = value.slice(0, -1)
        return
      }
      if (str && !key.ctrl && !key.meta) value += str
    }
    input.on('keypress', onKeypress)
  })
}

async function readPassword() {
  if (!process.stdin.isTTY) {
    let data = ''
    for await (const chunk of process.stdin) data += chunk
    return data.replace(/\r?\n$/, '')
  }
  return askHidden('Mot de passe à hacher (saisie masquée) : ')
}

const password = await readPassword()
if (password.length < 12) {
  console.error('Le mot de passe doit contenir au moins 12 caractères.')
  process.exit(1)
}

const N = 16384
const r = 8
const p = 1
const salt = randomBytes(16)
const hash = scryptSync(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 })
console.log(`AUTH_PASSWORD_HASH=${['scrypt', N, r, p, salt.toString('base64url'), hash.toString('base64url')].join(':')}`)
