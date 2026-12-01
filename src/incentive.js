import axios from 'axios';
import { config } from './config.js';
import { extractGoalId } from './id.js';

export function makeGoalPayload({ name, amount }) {
  // Formato da API v2 (identificado pela resposta do painel: kind/goal/pricing/alert/message).
  return {
    name,
    kind: 'goal',
    goal: { scope: 'own', targetAmount: amount, baseAmount: 0 },
    pricing: { mode: 'range', min: config.incentive.minDonation, max: null },
    alert: { isEnabled: config.incentive.enableAlerts },
    message: { isAllowed: true }
  };
}

export function baseHeaders(extra = {}) {
  return {
    accept: 'application/json, text/plain, */*',
    'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-site',
    origin: 'https://incentive.gg',
    referer: 'https://incentive.gg/',
    ...extra
  };
}

function sessionValue() {
  const m = String(config.incentive.cookie || '').match(/__Secure-session=([^;\s]+)/);
  return m ? m[1] : '';
}

// Formas de autenticacao tentadas em ordem. So avanca para a proxima em 401/403.
export function authVariants() {
  const cookie = config.incentive.cookie;
  const sv = sessionValue();
  const out = [];
  if (cookie) out.push({ name: 'cookie', h: { cookie } });
  if (cookie && sv) {
    out.push({ name: 'cookie+bearer-sessao', h: { cookie, authorization: `Bearer ${sv}` } });
    out.push({ name: 'cookie+x-session-token', h: { cookie, 'x-session-token': sv } });
  }
  if (sv) out.push({ name: 'bearer-sessao', h: { authorization: `Bearer ${sv}` } });
  if (config.incentive.bearer) out.push({ name: 'bearer', h: { authorization: `Bearer ${config.incentive.bearer}` } });
  return out.length ? out : [{ name: 'sem-credencial', h: {} }];
}

let working = null;

async function withAuth(fn) {
  const all = authVariants();
  const order = working ? [working, ...all.filter(v => v.name !== working.name)] : all;
  let lastErr;
  for (const v of order) {
    try {
      const r = await fn(v.h);
      working = v;
      return { ...r, authMode: v.name };
    } catch (e) {
      const st = e?.response?.status;
      if (st === 401 || st === 403) { lastErr = e; continue; }
      throw e;
    }
  }
  lastErr.triedAuth = order.map(v => v.name);
  throw lastErr;
}

export async function createGoal({ name, amount }) {
  const payload = makeGoalPayload({ name, amount });
  const r = await withAuth(h => axios.post(config.incentive.endpoint, payload, {
    headers: baseHeaders({ 'content-type': 'application/json', ...h }),
    timeout: config.incentive.timeoutMs,
    maxRedirects: 2,
    validateStatus: s => s >= 200 && s < 300
  }));
  return {
    status: r.status,
    id: extractGoalId(r.data, r.headers),
    data: r.data,
    payload,
    responseType: typeof r.data,
    authMode: r.authMode
  };
}

export async function uploadGoalImage(goalId, imageBuffer, filename = 'POSTER.jpg') {
  if (!goalId) throw new Error('Incentive criou a meta, mas o ID nao foi reconhecido');
  if (!imageBuffer?.length) throw new Error('Buffer de imagem vazio');

  const r = await withAuth(h => {
    const form = new FormData();
    form.append('image', new Blob([imageBuffer], { type: 'image/jpeg' }), filename);
    return axios.put(
      `${config.incentive.endpoint}/${encodeURIComponent(goalId)}/image`,
      form,
      {
        headers: baseHeaders(h),
        timeout: Math.max(config.incentive.timeoutMs, 12000),
        maxRedirects: 2,
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        validateStatus: s => s >= 200 && s < 300
      }
    );
  });
  return { status: r.status, data: r.data };
}
