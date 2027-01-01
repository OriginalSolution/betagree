import { probeBetminesReachability, ensureBetminesSession, credentialsFromEnv } from './lib/betmines-client.mjs';

const probe = await probeBetminesReachability();
console.log(JSON.stringify({
  reachable: probe.reachable,
  transport: probe.transport,
  fetch: probe.fetch,
  curl: probe.curl,
  curlCffi: probe.curlCffi,
  credentialsConfigured: Boolean(credentialsFromEnv()),
}, null, 2));

if (credentialsFromEnv()) {
  const session = await ensureBetminesSession();
  console.log(JSON.stringify({ login: Boolean(session.token), premium: Boolean(session.premium) }));
}

if (!probe.reachable) process.exitCode = 2;
