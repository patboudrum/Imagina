// Lance une commande npm locale sans ELECTRON_RUN_AS_NODE.
// Les terminaux intégrés de VS Code définissent cette variable, ce qui ferait
// démarrer Electron comme un simple Node (« app is undefined »).
import { spawn } from 'node:child_process'

const [command, ...args] = process.argv.slice(2)
if (!command) {
  console.error('Usage : node scripts/run.mjs <commande> [arguments…]')
  process.exit(1)
}

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(command, args, { stdio: 'inherit', env, shell: process.platform === 'win32' })
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)))
