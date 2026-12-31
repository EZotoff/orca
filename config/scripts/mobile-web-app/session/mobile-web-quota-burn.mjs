import { join } from 'node:path'

export async function routeQuotaBurn(page) {
  await page.route('**/api/quotas', (route) => {
    const now = Date.now()
    const min = 60_000
    const hr = 60 * min
    const day = 24 * hr
    const burnFixture = {
      ok: true,
      serverNowMs: now,
      providers: [
        {
          providerId: 'claude',
          name: 'Claude',
          symbol: 'CL',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour rolling',
              usedPercent: 62,
              resetsAtMs: now + 3 * hr,
              burn: {
                deltaLookbackPct: 16,
                lookbackMinutes: 30,
                ratePerHourPct: 32,
                paceRatio: 1.6,
                etaEmptyMs: now + 45 * min,
                heat: 'hot',
                wakeHeat: 'hot',
                sparkRemainingPct: [58, 56, 54, 52, 50, 48, 46, 44, 42, 40, 39, 38]
              }
            },
            {
              id: 'weekly',
              shortLabel: 'WK',
              label: 'Weekly',
              usedPercent: 34,
              resetsAtMs: now + 4 * day,
              burn: {
                deltaLookbackPct: 8,
                lookbackMinutes: 1440,
                ratePerHourPct: 0,
                paceRatio: null,
                etaEmptyMs: null,
                heat: 'idle',
                wakeHeat: 'cruise',
                sparkRemainingPct: [74, 74, 72, 70, 68, 66, 66, 66, 66, 66, 66, 66]
              }
            }
          ]
        },
        {
          providerId: 'agy',
          name: 'Antigravity',
          symbol: 'AG',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour rolling',
              usedPercent: 86,
              resetsAtMs: now + 2 * hr,
              burn: {
                deltaLookbackPct: 22,
                lookbackMinutes: 30,
                ratePerHourPct: 44,
                paceRatio: 2.2,
                etaEmptyMs: now + 18 * min,
                heat: 'critical',
                wakeHeat: 'critical',
                sparkRemainingPct: [48, 44, 40, 36, 33, 30, 27, 24, 21, 18, 16, 14]
              }
            },
            {
              id: 'weekly',
              shortLabel: 'WK',
              label: 'Weekly',
              usedPercent: 25,
              resetsAtMs: now + 5 * day,
              burn: {
                deltaLookbackPct: 4,
                lookbackMinutes: 1440,
                ratePerHourPct: 1.5,
                paceRatio: 0.7,
                etaEmptyMs: null,
                heat: 'cruise',
                wakeHeat: 'cruise',
                sparkRemainingPct: [79, 79, 78, 78, 77, 77, 76, 76, 76, 75, 75, 75]
              }
            }
          ]
        },
        {
          providerId: 'idle-ref',
          name: 'IdleRef',
          symbol: 'IR',
          status: 'ok',
          windows: [
            {
              id: '5h',
              shortLabel: '5H',
              label: '5-hour rolling',
              usedPercent: 35,
              resetsAtMs: now + 4 * hr
            }
          ]
        }
      ]
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(burnFixture)
    })
  })
}

export async function checkQuotaBurn(page, scenario, artifactsDir) {
  const strip = page.locator('[data-testid="quota-strip"]')
  await strip.waitFor({ state: 'visible', timeout: 15_000 })
  const beforeBox = await strip.boundingBox()
  if (!beforeBox || beforeBox.height !== 20) {
    throw new Error(`expected active-burn strip height 20px, got ${beforeBox?.height}`)
  }
  const wakes = await page.locator('[data-testid="quota-drain-wake"]:visible').count()
  const hairlines = await page.locator('[data-testid="quota-drain-wake-hairline"]:visible').count()
  const cruise = await page.locator('[data-testid="quota-meniscus-cruise"]:visible').count()
  const hot = await page.locator('[data-testid="quota-meniscus-hot"]:visible').count()
  const critical = await page.locator('[data-testid="quota-meniscus-critical"]:visible').count()
  if (wakes !== 4 || hairlines !== 4 || cruise !== 1 || hot !== 1 || critical !== 1) {
    throw new Error(
      `unexpected burn layer counts: wakes=${wakes}, hairlines=${hairlines}, cruise=${cruise}, hot=${hot}, critical=${critical}`
    )
  }
  const shimmer = page.locator('[data-testid="quota-drain-shimmer"]')
  const core = page.locator('[data-testid="quota-critical-core"]')
  if ((await shimmer.count()) !== 2 || (await core.count()) !== 1) {
    throw new Error('Expected only hot and critical shimmer and one critical core')
  }
  await page.waitForFunction(
    ([transform, opacity]) => {
      const stripe = document.querySelector('[data-testid="quota-drain-shimmer"]')
      const center = document.querySelector('[data-testid="quota-critical-core"]')
      return (
        getComputedStyle(stripe).transform !== transform &&
        getComputedStyle(center).opacity !== opacity
      )
    },
    [
      await shimmer.first().evaluate((node) => getComputedStyle(node).transform),
      await core.evaluate((node) => getComputedStyle(node).opacity)
    ],
    { timeout: 3000 }
  )
  if (artifactsDir) {
    await page
      .screenshot({
        path: join(artifactsDir, `${scenario.id}-burn-strip.png`),
        timeout: 5_000
      })
      .catch(() => undefined)
  }
  // Tap Claude to open the floating telemetry pill and verify strip height stays untouched.
  await page.locator('[data-testid="quota-provider-claude"]').click()
  const pill = page.locator('[data-testid="quota-telemetry-pill"]')
  await pill.waitFor({ state: 'visible', timeout: 5_000 })

  await page.waitForFunction(
    () => {
      const card = document.querySelector('[data-testid="quota-telemetry-pill"]')
      const bars = card?.querySelector('[data-testid="quota-telemetry-sparkline"]')
      return (
        bars &&
        getComputedStyle(card).opacity === '1' &&
        bars.getBoundingClientRect().height === bars.offsetHeight
      )
    },
    null,
    { timeout: 3000 }
  )
  const openBox = await strip.boundingBox()
  if (
    !openBox ||
    openBox.height !== beforeBox.height ||
    openBox.y !== beforeBox.y ||
    openBox.x !== beforeBox.x
  ) {
    throw new Error(
      `opening telemetry pill altered strip height: before=${beforeBox.height}, open=${openBox?.height}`
    )
  }
  const pillText = await pill.innerText()
  for (const expected of [
    'Claude',
    'Δ30m -16% · 32%/h',
    'Empty in ~45m · 2h 15m before reset',
    'Burned earlier, idle now'
  ]) {
    if (!pillText.includes(expected)) {
      throw new Error(`telemetry pill missing "${expected}"; got: ${pillText}`)
    }
  }
  const sparkCount = await pill.locator('[data-testid="quota-telemetry-sparkline"]:visible').count()
  if (
    sparkCount !== 2 ||
    (await pill.locator('[data-testid="quota-telemetry-sparkline"] > div:visible').count()) !== 24
  ) {
    throw new Error(`expected 2 sparklines in Claude pill, got ${sparkCount}`)
  }
  if (artifactsDir) {
    await page
      .screenshot({
        animations: 'disabled',
        path: join(artifactsDir, `${scenario.id}-telemetry-pill.png`),
        timeout: 5_000
      })
      .catch(() => undefined)
  }
  // Close via explicit close button.
  await page.locator('[data-testid="quota-telemetry-close"]').click()
  await pill.waitFor({ state: 'detached', timeout: 5_000 })

  // Re-open Antigravity and dismiss via backdrop click.
  await page.locator('[data-testid="quota-provider-agy"]').click()
  await pill.waitFor({ state: 'visible', timeout: 5_000 })
  const agyText = await pill.innerText()
  if (!agyText.includes('Antigravity') || !agyText.includes('Safe')) {
    throw new Error(`Antigravity pill missing expected copy; got: ${agyText}`)
  }
  await page
    .locator('[data-testid="quota-telemetry-backdrop"]')
    .click({ position: { x: 20, y: 760 } })
  await pill.waitFor({ state: 'detached', timeout: 5_000 })
  const vendor = page.locator('[data-testid="quota-provider-claude"]')
  await vendor.click()
  await pill.waitFor({ state: 'visible' })
  // Upstream pointer handling drops compat mouse events near the header, so dismiss from a clear backdrop spot.
  await page
    .locator('[data-testid="quota-telemetry-backdrop"]')
    .click({ position: { x: 20, y: 400 } })
  await pill.waitFor({ state: 'detached' })
}
