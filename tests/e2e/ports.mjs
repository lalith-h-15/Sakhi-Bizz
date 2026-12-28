/** E2E_LANE=1, 2, … gives a run its own app, stand-ins and database, so that several runs can go side by side. */
const lane = Number(process.env.E2E_LANE ?? 0);

export const APP = `http://localhost:${3100 + lane}`;
export const FAKE = `http://localhost:${4010 + lane}`;
export const APP_PORT = 3100 + lane;
export const FAKE_PORT = 4010 + lane;
export const DATABASE_PORT = 54330 + lane;
