import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import {
  contentTypeForExtension,
  MOBILE_WEB_BUNDLE_ENTRYPOINT,
  mobileWebBundleBrotliPath
} from '../../build/mobile-web-app/mobile-web-bundle-manifest.mjs'

async function loadAsset(bundleDir, asset) {
  // WebKit does not decode the shipped .br copies over plain HTTP.
  const bytes =
    asset.brotliByteLength === undefined
      ? await readFile(join(bundleDir, asset.path))
      : brotliDecompressSync(await readFile(join(bundleDir, mobileWebBundleBrotliPath(asset.path))))
  return { bytes, contentType: contentTypeForExtension(extname(asset.path).slice(1)) }
}

export async function servePage(bundleDir) {
  const manifest = JSON.parse(await readFile(join(bundleDir, 'manifest.json'), 'utf8'))
  const assets = new Map()
  for (const asset of [...manifest.assets, ...(manifest.app?.assets ?? [])]) {
    assets.set(`/${asset.path}`, { asset, pending: null })
  }
  const server = createServer(async (request, response) => {
    const pathname = (request.url ?? '/').split('?')[0]
    const key = pathname === '/' ? `/${MOBILE_WEB_BUNDLE_ENTRYPOINT}` : pathname
    const entry = assets.get(key)
    if (!entry) {
      response.writeHead(404).end()
      return
    }
    // Two fresh contexts can request the same script before its first read completes.
    entry.pending ??= loadAsset(bundleDir, entry.asset)
    const { bytes, contentType } = await entry.pending
    response.writeHead(200, { 'content-type': contentType }).end(bytes)
  })
  await once(server.listen(0, '127.0.0.1'), 'listening')
  return {
    server,
    origin: `http://127.0.0.1:${String(server.address().port)}`
  }
}
