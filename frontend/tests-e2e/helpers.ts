import { APIRequestContext, expect, Page } from '@playwright/test'

/** Yeni bir okur hesabı açar; tarayıcı oturumu çerezlerle açık kalır. */
export async function signUp(page: Page, name = 'Deneme Okur') {
  const email = `e2e-${Date.now()}-${Math.random().toString(16).slice(2, 8)}@mihenk.test`
  const response = await page.request.post('/auth/register', { data: { display_name: name, email, password: 'DenemeParola123!' } })
  expect(response.status()).toBe(201)
  return { email, password: 'DenemeParola123!' }
}

export async function firstBooks(request: APIRequestContext) {
  return (await (await request.get('/books')).json()) as { id: string; title: string }[]
}

/**
 * Rozet kutlaması modalını kapatır.
 *
 * Kutlanma bilgisi sunucuda tutulduğundan, rozet kazandıran bir adımdan sonra
 * kutlama güvenilir biçimde açılıyor ve altındaki düğmeleri kapatıyor. Kutlama
 * testin konusu değilse bu yardımcı ile kapatılır. Kuyrukta birden fazla rozet
 * olabilir, hepsi kapatılır.
 */
export async function dismissCelebration(page: Page) {
  const dialog = page.getByRole('dialog').filter({ hasText: 'Yeni rozet kazandın!' })
  await expect(dialog).toBeVisible()
  while (await dialog.isVisible().catch(() => false)) {
    await dialog.getByRole('button', { name: /Harika!|Sıradaki rozet/ }).click()
    await page.waitForTimeout(200)
  }
}
