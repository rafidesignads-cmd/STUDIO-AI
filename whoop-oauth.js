#!/usr/bin/env node
'use strict';

const { randomBytes, timingSafeEqual } = require('node:crypto');
const http = require('node:http');
const readline = require('node:readline/promises');

const TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token';
const REDIRECT_URI = 'http://localhost:5173/callback';
const AUTH_URL = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const SCOPES = [
  'read:recovery',
  'read:sleep',
  'read:cycles',
  'read:workout',
  'read:profile',
  'read:body_measurement'
];

function promptHidden(prompt) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    return Promise.reject(new Error('Run this command in an interactive terminal so the client secret can be entered securely.'));
  }

  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      process.stdin.removeListener('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') return finish(new Error('Cancelled.'));
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= ' ') value += char;
      }
    };

    process.stdout.write(prompt);
    process.stdin.resume();
    process.stdin.setRawMode(true);
    process.stdin.on('data', onData);
  });
}

async function askCredentials() {
  const clientId = (await askLine('Client ID: ')).trim();
  if (!clientId) throw new Error('Client ID is required.');
  const clientSecret = (await promptHidden('Client Secret (hidden): ')).trim();
  if (!clientSecret) throw new Error('Client secret is required.');
  return { clientId, clientSecret };
}

async function askLine(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(prompt);
  } finally {
    rl.close();
  }
}

async function exchangeToken(parameters) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(parameters),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error_description || result.error || `WHOOP token request failed (${response.status}).`);
  }
  if (!result.access_token) throw new Error('WHOOP response did not contain an access token.');
  return result;
}

async function authorize(clientId, clientSecret) {
  const state = randomBytes(32).toString('hex');
  const server = http.createServer(async (request, response) => {
    let callback;
    try {
      callback = new URL(request.url, REDIRECT_URI);
    } catch {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Invalid callback URL.');
      return;
    }
    if (callback.pathname !== '/callback' || request.method !== 'GET') {
      response.writeHead(404).end('Not found');
      return;
    }

    const returnedState = callback.searchParams.get('state') || '';
    const returnedStateBytes = Buffer.from(returnedState);
    const expectedStateBytes = Buffer.from(state);
    const validState = returnedStateBytes.length === expectedStateBytes.length
      && timingSafeEqual(returnedStateBytes, expectedStateBytes);
    if (!validState) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Invalid OAuth state. Return to the terminal and try again.');
      return;
    }
    const oauthError = callback.searchParams.get('error');
    if (oauthError) {
      const description = callback.searchParams.get('error_description') || oauthError;
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('WHOOP authorization was declined. Check the terminal for details.');
      server.emit('oauth-error', new Error(description));
      return;
    }
    const code = callback.searchParams.get('code');
    if (!code) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Authorization code missing.');
      return;
    }

    try {
      const tokens = await exchangeToken({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI
      });
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('WHOOP authorization complete. Return to your terminal to copy the tokens.');
      server.emit('tokens', tokens);
    } catch (error) {
      response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('WHOOP token exchange failed. Check the terminal and try again.');
      server.emit('oauth-error', error);
    }
  });

  const tokens = new Promise((resolve, reject) => {
    server.once('tokens', resolve);
    server.once('oauth-error', reject);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(5173, 'localhost', resolve);
  });

  const authUrl = new URL(AUTH_URL);
  authUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES.join(' '),
    state
  });
  console.log(`\nRegister this exact redirect URL in your WHOOP app:\n${REDIRECT_URI}`);
  console.log('\nOpen this URL to authorize:\n' + authUrl.href);
  console.log('\nWaiting for WHOOP callback on localhost:5173 ...');

  try {
    const result = await tokens;
    console.log('\nToken response (copy the access_token and refresh_token into the Health Monitor):');
    console.log(JSON.stringify(result, null, 2));
  } finally {
    server.close();
  }
}

async function refresh(clientId, clientSecret) {
  const refreshToken = (await askLine('Refresh Token: ')).trim();
  if (!refreshToken) throw new Error('Refresh token is required.');
  const result = await exchangeToken({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret
  });
  console.log('\nToken response (replace both tokens in the Health Monitor):');
  console.log(JSON.stringify(result, null, 2));
}

async function main() {
  const { clientId, clientSecret } = await askCredentials();
  if (process.argv.includes('--refresh')) await refresh(clientId, clientSecret);
  else await authorize(clientId, clientSecret);
}

main().catch((error) => {
  console.error(error.message || 'WHOOP OAuth failed.');
  process.exitCode = 1;
});
