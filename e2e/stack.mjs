// A small Supabase on this computer, with invented data only: Postgres, the real
// login server (GoTrue), the real data API (PostgREST), the real picture storage, one
// address in front of them, and a mailbox that catches every email. Everything listens
// on 127.0.0.1.
import { spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { SAMPLE_SECRET } from "./totp.mjs";

const IMAGES = {
  postgres: "docker.io/library/postgres:17-alpine", // Supabase runs Postgres 17
  auth: "docker.io/supabase/gotrue:v2.200.0",
  rest: "docker.io/postgrest/postgrest:v16.8",
  storage: "docker.io/supabase/storage-api:v1.112.46",
};
const PORT = { gateway: 54421, postgres: 54422, auth: 54423, rest: 54424, smtp: 54425, storage: 54426 };
export const APP_URL = "http://localhost:54420";
export const GATEWAY_URL = `http://127.0.0.1:${PORT.gateway}`;

const here = import.meta.dirname;
const name = (service) => `miniblogs-e2e-${service}-${process.pid}`;
export const DB_CONTAINER = name("postgres");
export const engine = [process.env.CONTAINER_ENGINE, "podman", "docker"].find(
  (cmd) => cmd && spawnSync(cmd, ["--version"]).status === 0,
);

const secret = randomBytes(32).toString("hex");
const b64 = (value) => Buffer.from(value).toString("base64url");
const token = (role) => {
  const body = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ role, exp: 4102444800 }))}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};
/** Made up for this run. The public one is needed; the secret one deletes accounts. */
export const KEYS = { anon: token("anon"), service: token("service_role") };

function run(args, input) {
  const result = spawnSync(engine, args, { input, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`${engine} ${args.slice(0, 3).join(" ")}: ${result.stderr}`);
  return result.stdout;
}

/** `--network host` keeps this the same for podman and docker (Linux only). */
function start(service, memory, env, args = [], options = []) {
  const vars = Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  run([
    "run",
    "-d",
    "--name",
    name(service),
    "--network",
    "host",
    "--memory",
    memory,
    ...vars,
    ...options,
    IMAGES[service],
    ...args,
  ]);
}

export function stopContainers() {
  if (!engine) return;
  // Podman waits ten seconds for each container unless told not to; docker never does.
  const now = path.basename(engine) === "podman" ? ["-t", "0"] : [];
  spawnSync(engine, ["rm", "-f", "-v", ...now, ...Object.keys(IMAGES).map(name)]);
}

const psql = (sql, user) =>
  run(
    ["exec", "-i", DB_CONTAINER, "psql", "-X", "-q", "-At", "-1", "-v", "ON_ERROR_STOP=1"].concat([
      "-h",
      "127.0.0.1",
      "-p",
      String(PORT.postgres),
      "-U",
      user,
      "-d",
      "app",
    ]),
    sql,
  );

async function until(what, check) {
  for (let i = 0; i < 160; i++) {
    if (await check()) return;
    await sleep(250);
  }
  throw new Error(`${what} did not start.`);
}
const answers = (url) => () =>
  fetch(url).then(
    (r) => r.ok,
    () => false,
  );

// ---- mailbox -----------------------------------------------------------------

const mails = [];

/** Just enough SMTP to accept an email from the login server. */
const mailbox = net.createServer((socket) => {
  let buffer = "";
  let to = "";
  let inData = false;
  const say = (line) => socket.write(`${line}\r\n`);
  say("220 mailbox");
  socket.on("error", () => {});
  socket.on("data", (chunk) => {
    buffer += chunk;
    for (;;) {
      const end = buffer.indexOf(inData ? "\r\n.\r\n" : "\r\n");
      if (end === -1) return;
      const part = buffer.slice(0, end);
      buffer = buffer.slice(end + (inData ? 5 : 2));
      if (inData) {
        inData = false;
        const text = part
          .replace(/=\r\n/g, "")
          .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
        mails.push({ to, text });
        say("250 ok");
      } else if (/^DATA/i.test(part)) {
        inData = true;
        say("354 go on");
      } else if (/^QUIT/i.test(part)) {
        say("221 bye");
        socket.end();
      } else {
        const rcpt = /^RCPT TO:<(.+?)>/i.exec(part);
        if (rcpt) to = rcpt[1];
        say("250 ok");
      }
    }
  });
});

// ---- one address for login, data and pictures, as on Supabase -------------------

/** What a test wants to go wrong: { method, path (a pattern), skip (this many go well first), status }. */
let trouble = null;

const gateway = http.createServer((req, res) => {
  if (req.url === "/mails") return res.end(JSON.stringify(mails));
  if (req.url === "/trouble") {
    let body = "";
    req.on("data", (part) => (body += part));
    req.on("end", () => {
      trouble = body ? JSON.parse(body) : null;
      res.end();
    });
    return;
  }
  if (trouble && req.method === trouble.method && new RegExp(trouble.path).test(req.url)) {
    if (trouble.skip > 0) trouble.skip--;
    else {
      req.resume();
      return res
        .writeHead(trouble.status ?? 500, { "Content-Type": "application/json" })
        .end('{"message":"broken on purpose","error":"broken on purpose"}');
    }
  }
  const [, prefix, rest] = /^\/(auth|rest|storage)\/v1(\/.*)$/.exec(req.url) ?? [];
  if (!prefix) return res.writeHead(404).end();
  const upstream = http.request(
    { host: "127.0.0.1", port: PORT[prefix], path: rest, method: req.method, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
});

// ---- instead of Google ---------------------------------------------------------

/**
 * Before the login server sends anybody to Google, it asks accounts.google.com for Google's
 * addresses. Here it asks through our gateway, which answers by itself, so the tests need no
 * internet. Every other address is refused. The certificate is made for this run only, and
 * only the login server in its container believes it.
 */
const GOOGLE = "accounts.google.com";
const googleFolder = mkdtempSync(path.join(tmpdir(), "miniblogs-google-"));
const googleCert = path.join(googleFolder, "cert.pem");
process.on("exit", () => rmSync(googleFolder, { recursive: true, force: true }));

function startGoogle() {
  const keyFile = path.join(googleFolder, "key.pem");
  const made = spawnSync(
    "openssl",
    ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2"]
      .concat(["-subj", `/CN=${GOOGLE}`, "-addext", `subjectAltName=DNS:${GOOGLE}`])
      .concat(["-keyout", keyFile, "-out", googleCert]),
    { encoding: "utf8" },
  );
  if (made.status !== 0) throw new Error(`openssl is needed: ${made.stderr || made.error?.message}`);
  const google = https.createServer(
    { key: readFileSync(keyFile), cert: readFileSync(googleCert) },
    (_, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          issuer: `https://${GOOGLE}`,
          authorization_endpoint: `https://${GOOGLE}/o/oauth2/v2/auth`,
          token_endpoint: `https://${GOOGLE}/token`,
          jwks_uri: `https://${GOOGLE}/certs`,
          id_token_signing_alg_values_supported: ["RS256"],
        }),
      );
    },
  );
  google.on("tlsClientError", () => {});
  gateway.on("connect", (req, socket) => {
    socket.on("error", () => {});
    if (req.url !== `${GOOGLE}:443`) return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.write("HTTP/1.1 200 OK\r\n\r\n");
    google.emit("connection", socket);
  });
}

// ---- start -------------------------------------------------------------------

export async function startStack() {
  if (!engine) throw new Error("podman or docker is needed.");
  startGoogle();

  start(
    "postgres",
    "384m",
    { POSTGRES_USER: "supabase_admin", POSTGRES_DB: "app", POSTGRES_HOST_AUTH_METHOD: "trust" },
    [
      "-c",
      "listen_addresses=127.0.0.1",
      "-c",
      `port=${PORT.postgres}`,
      "-c",
      "fsync=off",
      "-c",
      "shared_buffers=48MB",
    ],
  );
  const pgReady = ["exec", DB_CONTAINER, "pg_isready", "-q", "-h", "127.0.0.1", "-p", String(PORT.postgres)];
  await until("Postgres", () => spawnSync(engine, pgReady).status === 0);
  psql(readFileSync(path.join(here, "setup.sql"), "utf8"), "supabase_admin");

  await new Promise((resolve) => mailbox.listen(PORT.smtp, "127.0.0.1", resolve));
  await new Promise((resolve) => gateway.listen(PORT.gateway, "127.0.0.1", resolve));

  const auth = {
    GOTRUE_API_HOST: "127.0.0.1",
    PORT: PORT.auth,
    API_EXTERNAL_URL: `${GATEWAY_URL}/auth/v1`,
    GOTRUE_DB_DRIVER: "postgres",
    GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${PORT.postgres}/app`,
    GOTRUE_SITE_URL: APP_URL,
    // Exactly one address, no wildcard: the site must work with only this one allowed.
    GOTRUE_URI_ALLOW_LIST: `${APP_URL}/auth/callback`,
    GOTRUE_JWT_SECRET: secret,
    GOTRUE_JWT_AUD: "authenticated",
    GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated",
    GOTRUE_JWT_EXP: 3600,
    GOTRUE_EXTERNAL_EMAIL_ENABLED: true,
    GOTRUE_MAILER_AUTOCONFIRM: false,
    GOTRUE_MAILER_URLPATHS_CONFIRMATION: "/auth/v1/verify",
    GOTRUE_MAILER_URLPATHS_RECOVERY: "/auth/v1/verify",
    GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE: "/auth/v1/verify",
    GOTRUE_PASSWORD_MIN_LENGTH: 8,
    // As in the launch steps of supabase/README.md.
    GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD: true,
    GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED: true,
    GOTRUE_SECURITY_MANUAL_LINKING_ENABLED: false,
    GOTRUE_SMTP_HOST: "127.0.0.1",
    GOTRUE_SMTP_PORT: PORT.smtp,
    GOTRUE_SMTP_ADMIN_EMAIL: "no-reply@example.com",
    GOTRUE_SMTP_SENDER_NAME: "miniblogs test",
    GOTRUE_RATE_LIMIT_EMAIL_SENT: 1000,
    GOTRUE_EXTERNAL_GOOGLE_ENABLED: true,
    GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID: "test-client",
    GOTRUE_EXTERNAL_GOOGLE_SECRET: "test-only",
    GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI: `${GATEWAY_URL}/auth/v1/callback`,
    // As on Supabase after switching on authenticator apps.
    GOTRUE_MFA_TOTP_ENROLL_ENABLED: true,
    GOTRUE_MFA_TOTP_VERIFY_ENABLED: true,
    GOTRUE_LOG_LEVEL: "warn",
    HTTPS_PROXY: GATEWAY_URL,
    SSL_CERT_FILE: "/google.pem",
  };
  start("auth", "128m", auth, [], ["-v", `${googleCert}:/google.pem:ro,z`]);
  await until("The login server", answers(`http://127.0.0.1:${PORT.auth}/health`));

  // Before our migrations: they add a bucket and rules to the tables this server makes.
  start("storage", "192m", {
    SERVER_HOST: "127.0.0.1",
    SERVER_PORT: PORT.storage,
    DATABASE_URL: `postgres://supabase_storage_admin@127.0.0.1:${PORT.postgres}/app`,
    DB_INSTALL_ROLES: false, // setup.sql has them
    DATABASE_MAX_CONNECTIONS: 5,
    AUTH_JWT_SECRET: secret,
    ANON_KEY: KEYS.anon,
    SERVICE_KEY: KEYS.service,
    STORAGE_BACKEND: "file",
    STORAGE_FILE_BACKEND_PATH: "/tmp/storage",
    STORAGE_S3_BUCKET: "local",
    STORAGE_S3_REGION: "local",
    TENANT_ID: "local",
    REGION: "local",
    UPLOAD_FILE_SIZE_LIMIT: 10_000_000,
    ENABLE_IMAGE_TRANSFORMATION: false,
    LOG_LEVEL: "warn",
    NODE_OPTIONS: "--max-old-space-size=128",
  });
  await until("The picture storage", answers(`http://127.0.0.1:${PORT.storage}/status`));

  const migrations = path.join(here, "..", "supabase", "migrations");
  for (const file of readdirSync(migrations)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    psql(readFileSync(path.join(migrations, file), "utf8"), "postgres");
  }

  start("rest", "128m", {
    PGRST_SERVER_HOST: "127.0.0.1",
    PGRST_SERVER_PORT: PORT.rest,
    PGRST_DB_URI: `postgres://authenticator@127.0.0.1:${PORT.postgres}/app`,
    PGRST_DB_SCHEMAS: "public,blog",
    PGRST_DB_ANON_ROLE: "anon",
    PGRST_DB_POOL: 5,
    PGRST_DB_MAX_ROWS: 1000, // as on Supabase
    PGRST_JWT_SECRET: secret,
  });
  await until("The data API", answers(`http://127.0.0.1:${PORT.rest}/`));
}

/** Invented people and posts, to look at and to test with. */
export const SAMPLE_LOGIN = { email: "mossy@example.com", password: "soup-and-paper" };
export const loadSample = () =>
  void psql(readFileSync(path.join(here, "sample.sql"), "utf8"), "supabase_admin");

/** An admin with a phone, to try the admin tab. The tests make their own. */
export const SAMPLE_ADMIN = { ...SAMPLE_LOGIN, email: "quietkettle@example.com" };
export function loadSampleAdmin() {
  const text = readFileSync(path.join(here, "sample-admin.sql"), "utf8");
  psql(text.replace("SAMPLE_SECRET", SAMPLE_SECRET), "supabase_admin");
}
