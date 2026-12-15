// @generated from E:\CODING\_shared\aiCore.js — JANGAN edit di repo ini!
// Edit master di E:\CODING\_shared\ lalu jalankan: node E:\CODING\_shared\sync.mjs
// Hexa AI Core (ESM) — Rolling model-first, thinkingConfig, skipModel, cooldown 429, & pesan jujur.
// Pure JS tanpa dependensi Firebase/React.

export const GEMINI_MODEL_CHAINS = {
  fast: [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
    { model: 'gemini-3-flash-preview', thinkingLevel: 'minimal' },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: 'minimal' },
    { model: 'gemini-3.5-flash', thinkingLevel: 'low' },
    { model: 'gemini-3.6-flash', thinkingLevel: 'minimal' },
  ],
  chat: [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
    { model: 'gemini-3-flash-preview', thinkingLevel: 'minimal' },
    { model: 'gemini-3.6-flash', thinkingLevel: 'minimal' },
    { model: 'gemini-3.5-flash', thinkingLevel: 'low' },
  ],
};

const keyCooldownUntil = new Map();
const modelCooldownUntil = new Map();
const MODEL_COOLDOWN_MS = 3 * 60 * 1000;

export function clearKeyCooldowns() {
  keyCooldownUntil.clear();
  modelCooldownUntil.clear();
}

export function classifyAiError(status, message = '') {
  const msg = String(message || '');
  const lower = msg.toLowerCase();

  if (lower.includes('out_of_scope')) {
    return { code: 'OUT_OF_SCOPE', retryable: false, skipModel: false, cooldownKeyMs: 0 };
  }
  if (lower.includes('unreadable')) {
    return { code: 'UNREADABLE', retryable: false, skipModel: false, cooldownKeyMs: 0 };
  }
  if (status === 404 || lower.includes('no longer available') || lower.includes('not found')) {
    return { code: 'MODEL_GONE', retryable: true, skipModel: true, cooldownKeyMs: 0 };
  }
  if (
    status === 503 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand')
  ) {
    return { code: 'MODEL_BUSY', retryable: true, skipModel: true, cooldownKeyMs: 0 };
  }
  if (
    status === 408 ||
    status === 504 ||
    lower.includes('aborterror') ||
    lower.includes('aborted') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('deadline')
  ) {
    return { code: 'TIMEOUT', retryable: true, skipModel: true, cooldownKeyMs: 0 };
  }
  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate_limit') ||
    lower.includes('quota')
  ) {
    const isMonthlyCap = lower.includes('monthly spending cap') || lower.includes('spend cap');
    return {
      code: 'QUOTA_EXHAUSTED',
      retryable: true,
      skipModel: false,
      cooldownKeyMs: isMonthlyCap ? 60 * 60 * 1000 : 3 * 60 * 1000,
    };
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  ) {
    return {
      code: 'AUTH_INVALID',
      retryable: true,
      skipModel: false,
      cooldownKeyMs: 30 * 60 * 1000,
    };
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound')
  ) {
    return { code: 'NETWORK_OFFLINE', retryable: true, skipModel: false, cooldownKeyMs: 0 };
  }
  if (status >= 500) {
    return { code: 'MODEL_BUSY', retryable: true, skipModel: true, cooldownKeyMs: 0 };
  }
  return { code: 'UNKNOWN', retryable: false, skipModel: false, cooldownKeyMs: 0 };
}

export function humanizeAiError(errOrCode, opts = {}) {
  const { context = 'photo', savedToInbox = false } = opts || {};
  const rawCode =
    typeof errOrCode === 'string'
      ? errOrCode
      : errOrCode?.code || errOrCode?.details?.failCode || '';
  const rawMsg = typeof errOrCode === 'string' ? errOrCode : errOrCode?.message || '';
  const classified =
    rawCode &&
    [
      'QUOTA_EXHAUSTED',
      'MODEL_BUSY',
      'TIMEOUT',
      'MODEL_GONE',
      'AUTH_INVALID',
      'NETWORK_OFFLINE',
      'OUT_OF_SCOPE',
      'UNREADABLE',
      'UNKNOWN',
    ].includes(rawCode)
      ? rawCode
      : classifyAiError(null, rawMsg).code;

  const inboxSuffix = savedToInbox
    ? ' Sudah disimpan ke Inbox agar bisa dipindai ulang kapan saja.'
    : '';

  switch (classified) {
    case 'OUT_OF_SCOPE':
      if (context === 'text') {
        return 'Teks belum terbaca sebagai makanan atau minuman. Coba tulis lebih spesifik.';
      }
      if (context === 'lab') {
        return 'Foto tidak terbaca sebagai lembar hasil laboratorium.';
      }
      if (context === 'receipt') {
        return 'Foto atau teks tidak terbaca sebagai struk atau catatan transaksi.';
      }
      if (context === 'floorplan') {
        return 'Gambar tidak terbaca sebagai denah ruangan.';
      }
      return 'Foto tidak terbaca sebagai makanan atau tabel gizi.';
    case 'UNREADABLE':
      return 'Foto atau catatan belum terbaca jelas. Coba kirim ulang yang lebih terang.';
    case 'QUOTA_EXHAUSTED':
      return `Batas pemrosesan sementara sedang penuh.${inboxSuffix}`;
    case 'TIMEOUT':
      return `Waktu pemrosesan habis.${inboxSuffix}`;
    case 'MODEL_BUSY':
    case 'MODEL_GONE':
      return `Antrean pemrosesan sedang padat.${inboxSuffix}`;
    case 'NETWORK_OFFLINE':
      return 'Koneksi internet terputus. Cek sinyal lalu coba lagi.';
    case 'AUTH_INVALID':
      return 'Kunci akses tidak valid atau sudah kedaluwarsa. Periksa di Pengaturan.';
    default: {
      const lower = rawMsg.toLowerCase();
      if (lower.includes('terlalu besar') || lower.includes('too large')) {
        return 'Ukuran foto terlalu besar. Silakan coba foto lainnya.';
      }
      return `Pemrosesan belum berhasil saat ini.${inboxSuffix || ' Silakan coba lagi beberapa saat lagi.'}`;
    }
  }
}

function normalizeModelEntry(entry) {
  if (typeof entry === 'string') {
    return { model: entry, thinkingLevel: null };
  }
  return {
    model: entry.model,
    thinkingLevel: entry.thinkingLevel || null,
  };
}

function orderKeys(keys = [], priorityKeys = []) {
  const cleanPriority = [...new Set((priorityKeys || []).map((k) => String(k || '').trim()).filter(Boolean))];
  const prioritySet = new Set(cleanPriority);
  const pool = [...new Set((keys || []).map((k) => String(k || '').trim()).filter(Boolean))].filter(
    (k) => !prioritySet.has(k),
  );
  if (pool.length <= 1) return [...cleanPriority, ...pool];
  const startIdx = Math.floor(Math.random() * pool.length);
  const rotatedPool = [...pool.slice(startIdx), ...pool.slice(0, startIdx)];
  return [...cleanPriority, ...rotatedPool];
}

function isGoogleCompatibleKey(key) {
  return !key.startsWith('sk-') && !key.startsWith('pplx-');
}

function extractTextFromCandidate(data) {
  const partsArr = data?.candidates?.[0]?.content?.parts || [];
  return partsArr
    .filter((p) => !p.thought && typeof p.text === 'string' && p.text.length > 0)
    .map((p) => p.text)
    .join('\n')
    .trim();
}

export async function callGeminiSmart({
  keys = [],
  priorityKeys = [],
  contents,
  systemInstruction = '',
  chain = GEMINI_MODEL_CHAINS.fast,
  responseMimeType = null,
  responseSchema = null,
  tools = null,
  generationConfig = {},
  perAttemptTimeoutMs = 14000,
  totalBudgetMs = 38000,
  signal = null,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch tidak tersedia di runtime ini.');
  }

  const orderedKeys = orderKeys(keys, priorityKeys).filter(isGoogleCompatibleKey);
  if (orderedKeys.length === 0) {
    const err = new Error('Tidak ada kunci akses yang tersedia.');
    err.code = 'AUTH_INVALID';
    err.userMessage = humanizeAiError('AUTH_INVALID');
    throw err;
  }

  const normalizedChain = (chain && chain.length > 0 ? chain : GEMINI_MODEL_CHAINS.fast).map(normalizeModelEntry);
  const chainNow = Date.now();
  const readyModels = normalizedChain.filter((e) => (modelCooldownUntil.get(e.model) || 0) <= chainNow);
  const coolingModels = normalizedChain
    .filter((e) => (modelCooldownUntil.get(e.model) || 0) > chainNow)
    .sort((a, b) => (modelCooldownUntil.get(a.model) || 0) - (modelCooldownUntil.get(b.model) || 0));
  const orderedChain = [...readyModels, ...coolingModels];
  const startedAt = Date.now();
  const skipModel = new Set();
  let toolsDisabledForCall = false;

  let quotaCount = 0;
  let busyCount = 0;
  let timeoutCount = 0;
  let goneCount = 0;
  let authCount = 0;
  let networkCount = 0;
  let lastErrorMsg = '';
  let budgetExhausted = false;

  for (const entry of orderedChain) {
    if (skipModel.has(entry.model)) continue;

    const now = Date.now();
    const readyKeys = orderedKeys.filter((k) => (keyCooldownUntil.get(k) || 0) <= now);
    const candidateKeys =
      readyKeys.length > 0
        ? readyKeys
        : [...orderedKeys].sort((a, b) => (keyCooldownUntil.get(a) || 0) - (keyCooldownUntil.get(b) || 0));

    for (const key of candidateKeys) {
      if (skipModel.has(entry.model)) break;
      if (signal?.aborted) {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const elapsed = Date.now() - startedAt;
      const remaining = totalBudgetMs - elapsed;
      if (remaining < 3500) {
        budgetExhausted = true;
        timeoutCount++;
        break;
      }

      const attemptTimeout = Math.min(perAttemptTimeoutMs, remaining);
      const isOAuth = key.startsWith('ya29.');
      const url = isOAuth
        ? `https://generativelanguage.googleapis.com/v1beta/models/${entry.model}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${entry.model}:generateContent?key=${encodeURIComponent(key)}`;
      const headers = {
        'Content-Type': 'application/json',
        ...(isOAuth ? { Authorization: `Bearer ${key}` } : { 'x-goog-api-key': key }),
      };

      const useTools = !!(tools && !toolsDisabledForCall);
      const genCfg = { ...generationConfig };
      if (entry.thinkingLevel && !genCfg.thinkingConfig) {
        genCfg.thinkingConfig = { thinkingLevel: entry.thinkingLevel };
      }
      if (responseMimeType && !useTools) {
        genCfg.responseMimeType = responseMimeType;
      }
      if (responseSchema && !useTools) {
        genCfg.responseSchema = responseSchema;
      }

      const payload = {
        contents,
        generationConfig: genCfg,
      };
      if (systemInstruction) {
        payload.system_instruction = { parts: [{ text: systemInstruction }] };
      }
      if (useTools) {
        payload.tools = tools;
      }

      const runFetchOnce = async (reqPayload) => {
        const controller = new AbortController();
        let timedOut = false;
        const onExternalAbort = () => controller.abort();
        if (signal) signal.addEventListener('abort', onExternalAbort, { once: true });
        const timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, attemptTimeout);
        try {
          const res = await fetchImpl(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(reqPayload),
            signal: controller.signal,
          });
          return { res, timedOut };
        } finally {
          clearTimeout(timer);
          if (signal) signal.removeEventListener('abort', onExternalAbort);
        }
      };

      try {
        let { res } = await runFetchOnce(payload);

        if (res.status === 429 && useTools) {
          await res.text().catch(() => '');
          toolsDisabledForCall = true;
          const retryPayload = {
            ...payload,
            generationConfig: { ...payload.generationConfig },
          };
          delete retryPayload.tools;
          if (responseMimeType) retryPayload.generationConfig.responseMimeType = responseMimeType;
          if (responseSchema) retryPayload.generationConfig.responseSchema = responseSchema;
          ({ res } = await runFetchOnce(retryPayload));
        }

        if (res.status === 400) {
          const err400Text = await res.text().catch(() => '');
          let retried400 = false;
          const retryPayload = {
            ...payload,
            generationConfig: { ...payload.generationConfig },
          };

          if (retryPayload.tools) {
            delete retryPayload.tools;
            toolsDisabledForCall = true;
            if (responseMimeType) retryPayload.generationConfig.responseMimeType = responseMimeType;
            if (responseSchema) retryPayload.generationConfig.responseSchema = responseSchema;
            retried400 = true;
          } else if (/thinking/i.test(err400Text) && retryPayload.generationConfig.thinkingConfig) {
            delete retryPayload.generationConfig.thinkingConfig;
            retried400 = true;
          } else if (retryPayload.generationConfig.responseMimeType || retryPayload.generationConfig.responseSchema) {
            delete retryPayload.generationConfig.responseMimeType;
            delete retryPayload.generationConfig.responseSchema;
            retried400 = true;
          }

          if (retried400) {
            ({ res } = await runFetchOnce(retryPayload));
          } else {
            lastErrorMsg = `HTTP 400: ${err400Text.slice(0, 180)}`;
            continue;
          }
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          lastErrorMsg = `HTTP ${res.status}: ${errText.slice(0, 180)}`;
          const cls = classifyAiError(res.status, errText);
          if (cls.cooldownKeyMs > 0) {
            keyCooldownUntil.set(key, Date.now() + cls.cooldownKeyMs);
          }
          if (cls.code === 'QUOTA_EXHAUSTED') quotaCount++;
          else if (cls.code === 'MODEL_BUSY') busyCount++;
          else if (cls.code === 'MODEL_GONE') goneCount++;
          else if (cls.code === 'AUTH_INVALID') authCount++;
          else if (cls.code === 'TIMEOUT') timeoutCount++;

          if (cls.skipModel) {
            modelCooldownUntil.set(entry.model, Date.now() + MODEL_COOLDOWN_MS);
            skipModel.add(entry.model);
            break;
          }
          continue;
        }

        const data = await res.json();
        const text = extractTextFromCandidate(data);
        if (!text) {
          lastErrorMsg = 'Respons kosong dari model';
          busyCount++;
          continue;
        }
        const u = data.usageMetadata || {};
        return {
          text,
          model: entry.model,
          latencyMs: Date.now() - startedAt,
          usage: {
            in: u.promptTokenCount || 0,
            out: u.candidatesTokenCount || 0,
            think: u.thoughtsTokenCount || 0,
            total: u.totalTokenCount || 0,
          },
        };
      } catch (err) {
        if (signal?.aborted) {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        const isAbort = err?.name === 'AbortError' || /abort/i.test(err?.message || '');
        const cls = isAbort
          ? { code: 'TIMEOUT', skipModel: true, cooldownKeyMs: 0 }
          : classifyAiError(null, err?.message || '');
        lastErrorMsg = err?.message || cls.code;
        if (cls.code === 'TIMEOUT') timeoutCount++;
        else if (cls.code === 'NETWORK_OFFLINE') networkCount++;
        else busyCount++;

        if (cls.skipModel) {
          modelCooldownUntil.set(entry.model, Date.now() + MODEL_COOLDOWN_MS);
          skipModel.add(entry.model);
          break;
        }
      }
    }
    if (budgetExhausted) break;
  }

  let finalCode = 'UNKNOWN';
  if (quotaCount > 0 && quotaCount >= busyCount && quotaCount >= timeoutCount) {
    finalCode = 'QUOTA_EXHAUSTED';
  } else if (budgetExhausted || (timeoutCount > 0 && busyCount === 0 && quotaCount === 0)) {
    finalCode = 'TIMEOUT';
  } else if (busyCount > 0) {
    finalCode = 'MODEL_BUSY';
  } else if (goneCount >= normalizedChain.length) {
    finalCode = 'MODEL_GONE';
  } else if (authCount > 0 && quotaCount === 0 && busyCount === 0) {
    finalCode = 'AUTH_INVALID';
  } else if (networkCount > 0) {
    finalCode = 'NETWORK_OFFLINE';
  } else if (timeoutCount > 0) {
    finalCode = 'TIMEOUT';
  }

  const finalErr = new Error(lastErrorMsg || finalCode);
  finalErr.code = finalCode;
  finalErr.userMessage = humanizeAiError(finalCode);
  throw finalErr;
}
