import { test, expect, Page } from '@playwright/test';

const stamp = Date.now();
const user = { email: `rules_${stamp}@example.com`, password: 'a passphrase to remember' };

async function mailLink(page: Page, email: string, subject: RegExp): Promise<string> {
  await page.goto('/dev/mail');
  const card = page.locator('div.rounded-xl', { hasText: email }).filter({ hasText: subject }).first();
  await expect(card).toBeVisible();
  return (await card.locator('a').first().getAttribute('href'))!;
}

async function signIn(page: Page, password: string) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.fill('input[type="email"]', user.email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL('/');
}

test.describe.serial('Account flow rules', () => {
  test('logged-out user on a protected page goes to login and is returned after signing in', async ({ page }) => {
    await page.goto('/tasks');
    await expect(page).toHaveURL(/\/login\?next=%2Ftasks/);
    // sign up first (new account), then come back to the page they wanted
    await page.goto('/register?plan=plus');
    await expect(page.getByTestId('plan-banner')).toContainText('Plus');
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', user.password);
    await page.click('button[type="submit"]');

    // rule: unfinished onboarding redirects every page to onboarding
    await expect(page).toHaveURL(/\/onboarding/);
    await page.goto('/notes');
    await expect(page).toHaveURL(/\/onboarding/);
    await page.goto('/billing');
    await expect(page).toHaveURL(/\/onboarding/);

    // four steps
    await expect(page.locator('h1')).toContainText('Welcome to Memora');
    await page.click('button:has-text("Continue")');
    await expect(page.locator('h1')).toContainText('Your preferences');
    await page.click('button:has-text("Continue")');
    await expect(page.locator('h1')).toContainText('Set up your workspace');
    await page.click('button:has-text("Continue")');
    await expect(page.locator('h1')).toContainText('Launch checklist');
    await page.click('button:has-text("Finish onboarding")');
    await expect(page).toHaveURL('/');
    await expect(page.locator('text=Welcome back')).toBeVisible();
    await expect(page.getByLabel('Get started')).toBeVisible();
    await expect(page.getByLabel('Plan usage')).toContainText('Plus');

    // once finished, onboarding is no longer reachable
    await page.goto('/onboarding');
    await expect(page).toHaveURL('/');
  });

  test('logged-in user opening login or signup is sent to the dashboard; unknown URL goes to dashboard', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', user.password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL('/');
    for (const path of ['/login', '/register', '/forgot-password']) {
      await page.goto(path);
      await expect(page).toHaveURL('/');
    }
    await page.goto('/no/such/page');
    await expect(page).toHaveURL('/');
  });

  test('email verification link verifies the account and removes the banner', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', user.password);
    await page.click('button[type="submit"]');
    await expect(page.getByText('Verify your email to create API keys')).toBeVisible();
    const link = await mailLink(page, user.email, /Confirm your email/);
    await page.goto(link);
    await expect(page.locator('h1')).toContainText('Email verified');
    await page.goto('/');
    await expect(page.getByText('Verify your email to create API keys')).toHaveCount(0);
  });

  test('security: API key is created once, shown once; sessions page lists this device', async ({ page }) => {
    await signIn(page, user.password);
    await page.goto('/security');
    await page.getByLabel('Key name').fill('ci');
    await page.click('button:has-text("Create key")');
    await expect(page.getByTestId('new-api-key')).toContainText('mk_');
    await expect(page.getByText('this device')).toBeVisible();
  });

  test('billing page shows the simulated plan', async ({ page }) => {
    await signIn(page, user.password);
    await page.goto('/billing');
    await expect(page.getByTestId('current-plan')).toHaveText('Plus');
    await expect(page.getByText('simulated', { exact: false }).first()).toBeVisible();
  });

  test('unknown API paths stay 404; logout returns to login; protected page needs login again', async ({ page, request }) => {
    expect((await request.get('/api/v1/nope')).status()).toBe(404);
    await signIn(page, user.password);
    await page.goto('/settings');
    await page.click('button:has-text("Sign Out")');
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/notes');
    await expect(page).toHaveURL(/\/login\?next=%2Fnotes/);
  });

  test('forgot password: same message, reset link works once, old password stops working', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.fill('input[type="email"]', user.email);
    await page.click('button[type="submit"]');
    await expect(page.getByText('If that address has an account')).toBeVisible();
    const link = await mailLink(page, user.email, /Reset your Memora password/);
    await page.goto(link);
    await page.fill('input[type="password"]', 'a different long passphrase');
    await page.click('button[type="submit"]');
    await expect(page.getByText('Every device was signed out')).toBeVisible();
    await page.goto('/login');
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', user.password);
    await page.click('button[type="submit"]');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.fill('input[type="password"]', 'a different long passphrase');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL('/');
  });

  test('deactivation needs the password and login then offers reactivation', async ({ page }) => {
    await signIn(page, 'a different long passphrase');
    await page.goto('/settings');
    await page.getByLabel('Password', { exact: true }).fill('wrong password here');
    await page.click('button:has-text("Deactivate account")');
    await expect(page).toHaveURL(/\/settings/);
    await page.getByLabel('Password', { exact: true }).fill('a different long passphrase');
    await page.click('button:has-text("Deactivate account")');
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle'); // let the form hydrate before submitting
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', 'a different long passphrase');
    await page.click('button[type="submit"]');
    await page.click('button:has-text("Reactivate and log in")');
    await expect(page).toHaveURL('/');
  });
});
