// Addresses of the real stack used by e2e (see global-setup.ts and playwright.config.ts).
export const E2E = {
  webPort: 4173,
  serverPort: 3101,
  adminUrl: "postgres://nido:nido@localhost:5432/postgres",
  ownerUrl: "postgres://nido:nido@localhost:5432/nido_e2e",
  appUrl: "postgres://nido_app:nido_app@localhost:5432/nido_e2e?sslmode=disable",
  allowedEmails: ["nicolas@example.com", "camila@example.com"],
} as const;
