// Paradoxiie: posts the pictures in a folder of this repo (media/...) to the Discord dev-log channel, with a line of
// text above them. Usage: node images.mjs <folder>   (the text comes from MESSAGE)
// The webhook URL comes from the DISCORD_WEBHOOK environment variable (a GitHub secret). Without it, or with
// DRY_RUN=1, it only prints what it would send.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve, sep, basename, extname } from 'node:path'

const folder = process.argv[2]
if (!folder) {
  console.error('usage: node images.mjs media/1.99.4')
  process.exit(2)
}
// only folders under media/ in this checkout
const root = resolve('media')
const dir = resolve(folder)
if (!(dir + sep).startsWith(root + sep) || !statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`Not a folder under media/: ${folder}`)
  process.exit(2)
}
const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' }
const files = readdirSync(dir)
  .filter((f) => types[extname(f).toLowerCase()])
  .sort()
  .slice(0, 10) // Discord: at most 10 attachments a message
if (!files.length) {
  console.error(`No pictures in ${folder}.`)
  process.exit(1)
}
const total = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0)
if (total > 9.5 * 1024 * 1024) {
  console.error(`The pictures come to ${(total / 1048576).toFixed(1)} MB: Discord takes about 10 MB a message.`)
  process.exit(1)
}

const content = (process.env.MESSAGE ?? '').slice(0, 2000)
const payload = {
  ...(content ? { content } : {}),
  attachments: files.map((f, i) => ({ id: i, filename: basename(f) })),
  allowed_mentions: { parse: [] }
}

const hook = process.env.DISCORD_WEBHOOK
if (!hook || process.env.DRY_RUN === '1') {
  console.log(JSON.stringify(payload, null, 2))
  console.log(`Dry run: ${files.length} picture(s), ${(total / 1024).toFixed(0)} KB.`)
  process.exit(0)
}

for (let attempt = 1; attempt <= 3; attempt++) {
  const form = new FormData()
  form.append('payload_json', JSON.stringify(payload))
  files.forEach((f, i) => {
    form.append(`files[${i}]`, new Blob([readFileSync(join(dir, f))], { type: types[extname(f).toLowerCase()] }), basename(f))
  })
  const res = await fetch(`${hook}?wait=true`, { method: 'POST', body: form })
  if (res.ok) {
    console.log(`Posted ${files.length} picture(s) to Discord.`)
    process.exit(0)
  }
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after') ?? 2)
    await new Promise((r) => setTimeout(r, Math.ceil(wait * 1000) + 250))
    continue
  }
  console.error(`Discord said ${res.status}: ${await res.text()}`)
  process.exit(1)
}
console.error('Discord kept saying to wait: nothing posted.')
process.exit(1)
