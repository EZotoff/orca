import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { routeQuotaBurn, checkQuotaBurn } from './mobile-web-quota-burn.mjs'

const projectDir = fileURLToPath(new URL('../../../..', import.meta.url))

let readyStorageKeys = null

/** Capture the page ready frame's declared storage keys for the quota assertions below. */
export function captureReadyStorageKeys(keys) {
  readyStorageKeys = keys
}

/** Answer the page strip's quota fetch for scenarios that seed a quota endpoint. */
export async function routeQuotaStripFixtures(page, scenario) {
  if (scenario.quotaStripFixture === true) {
    // Answer the page strip's own quota fetch with the captured fixture body; CORS headers admit the cross-origin page.
    const quotaFixture = JSON.parse(
      await readFile(
        join(projectDir, 'config/scripts/mobile-web-app/session/quota-strip-fixture.json'),
        'utf8'
      )
    )
    await page.route('**/api/quotas', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(quotaFixture)
      })
    )
  } else if (scenario.quotaStripFixture === 'burn') {
    await routeQuotaBurn(page)
  }
}

/** Assert the strip's ready-frame declaration, persistence, and burn overlays after a scenario. */
export async function assertQuotaStripAfterScenario({ page, scenario, artifactsDir }) {
  if (scenario.quotaStripFixture === true) {
    if (readyStorageKeys === null || !readyStorageKeys.includes('orca:quota:endpointBaseUrl')) {
      throw new Error(
        `the page ready frame did not declare orca:quota:endpointBaseUrl (declared: ${JSON.stringify(readyStorageKeys)})`
      )
    }
    // The regression unmounted the strip ~174ms after its first publish, so the persistence
    // window below is time under test, not a settle delay.
    const strip = page.locator('[data-testid="quota-strip"]')
    await strip.waitFor({ state: 'visible', timeout: 15_000 })
    const idleBox = await strip.boundingBox()
    if (!idleBox || idleBox.height !== 20) {
      throw new Error(`expected idle quota strip height 20px, got ${idleBox?.height}`)
    }
    const idleWakes = await page.locator('[data-testid="quota-drain-wake"]').count()
    const idleThermal = await page.locator('[data-testid^="quota-meniscus-"]').count()
    if (idleWakes !== 0 || idleThermal !== 0) {
      throw new Error(
        `idle fixture rendered unexpected burn overlays (wakes=${idleWakes}, thermal=${idleThermal})`
      )
    }
    if (artifactsDir) {
      await page
        .screenshot({
          path: join(artifactsDir, `${scenario.id}-quota-strip.png`),
          timeout: 5_000
        })
        .catch(() => undefined)
    }
    await page.waitForTimeout(11_000)
    if (!(await strip.isVisible())) {
      throw new Error('the quota strip unmounted after the session settled')
    }
    if (artifactsDir) {
      await page
        .screenshot({
          path: join(artifactsDir, `${scenario.id}-quota-strip-after-11s.png`),
          timeout: 5_000
        })
        .catch(() => undefined)
    }
  } else if (scenario.quotaStripFixture === 'burn') {
    await checkQuotaBurn(page, scenario, artifactsDir)
  }
}
