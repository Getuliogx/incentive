import axios from 'axios';
import { config } from './config.js';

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

function commonHeaders(extra = {}) {
  return {
    accept: 'application/json, text/plain, */*',
    'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-site',
    origin: 'https://incentive.gg',
    referer: 'https://incentive.gg/',
    ...(config.incentive.bearer ? { authorization: `Bearer ${config.incentive.bearer}` } : {}),
    ...(config.incentive.cookie ? { cookie: config.incentive.cookie } : {}),
    ...extra
  };
}

import { extractGoalId } from './id.js';

export async function createGoal({ name, amount }) {
  const payload = makeGoalPayload({ name, amount });
  const response = await axios.post(config.incentive.endpoint, payload, {
    headers: commonHeaders({ 'content-type': 'application/json' }),
    timeout: config.incentive.timeoutMs,
    maxRedirects: 2,
    validateStatus: s => s >= 200 && s < 300
  });
  const id = extractGoalId(response.data, response.headers);
  return {
    status: response.status,
    id,
    data: response.data,
    payload,
    responseType: typeof response.data
  };
}

export async function uploadGoalImage(goalId, imageBuffer, filename = 'POSTER.jpg') {
  if (!goalId) throw new Error('Incentive criou a meta, mas o ID nao foi reconhecido');
  if (!imageBuffer?.length) throw new Error('Buffer de imagem vazio');

  const form = new FormData();
  form.append('image', new Blob([imageBuffer], { type: 'image/jpeg' }), filename);

  const response = await axios.put(
    `${config.incentive.endpoint}/${encodeURIComponent(goalId)}/image`,
    form,
    {
      headers: commonHeaders(),
      timeout: Math.max(config.incentive.timeoutMs, 12000),
      maxRedirects: 2,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      validateStatus: s => s >= 200 && s < 300
    }
  );
  return { status: response.status, data: response.data };
}
