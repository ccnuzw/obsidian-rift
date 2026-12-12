import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors = [], origin = new URL(baseURL).origin;
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== origin) errors.push(`External request: ${request.url()}`);
    });
    page.on('requestfailed', request => {
      errors.push(`Failed request: ${request.url()} (${request.failure()?.errorText})`);
    });
    page.on('response', response => {
      if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };
