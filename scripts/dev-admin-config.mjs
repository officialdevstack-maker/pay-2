#!/usr/bin/env node
import nextEnv from '@next/env';
import { createServer } from 'node:http';

nextEnv.loadEnvConfig(process.cwd());

const port = Number(process.env.DEV_ADMIN_PORT ?? 4010);
const secret = process.env.ADMIN_BOOTSTRAP_SECRET ?? '';
if (!secret) {
  console.error('Set ADMIN_BOOTSTRAP_SECRET in .env.local (any string for local dev).');
  process.exit(1);
}

const config = {
  PAY_PROVIDER: 'sandbox',
  SERVICE_CLIENTS: process.env.DEV_SERVICE_CLIENTS ?? 'sandbox-wallet=wallet',
  PAY_FEATURE_WALLET_BALANCE: 'true',
  PAY_FEATURE_WALLET_CHECKOUT: 'true',
  PAY_FEATURE_SEND: 'true',
  PAY_FEATURE_REQUEST: 'true',
  PAY_FEATURE_SCAN: 'true',
  PAY_FEATURE_REWARDS: 'false',
  PAY_METHOD_CARD_TOKENIZATION: 'false',
};

createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://localhost:${port}`);
  if (url.pathname !== '/api/config' || url.searchParams.get('app') !== 'pay') {
    response.writeHead(404).end();
    return;
  }
  if (request.headers['x-admin-bootstrap'] !== secret) {
    response.writeHead(401).end();
    return;
  }
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ app: 'pay', config }));
}).listen(port, () => console.log(`Dev admin config on http://localhost:${port}/api/config`));
