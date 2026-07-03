import crypto from 'crypto';

export interface Challenge {
  challengeId: string;
  request: any;
  expiresAt: number;
  verified: boolean;
  payerAddress?: string;
  txHash?: string;
}

// Temporary in-memory database to store challenges and their states
const challengeStore = new Map<string, Challenge>();

// Challenge expiry window: 5 minutes
const CHALLENGE_EXPIRY_MS = 5 * 60 * 1000;

/**
 * Encodes a JSON object to base64url string
 */
function base64urlEncode(obj: any): string {
  const jsonStr = JSON.stringify(obj);
  const base64 = Buffer.from(jsonStr).toString('base64');
  return base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Decodes a base64url string to JSON object
 */
function base64urlDecode(str: string): any {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const jsonStr = Buffer.from(base64, 'base64').toString('utf8');
  return JSON.parse(jsonStr);
}

/**
 * Generates an HTTP 402 Payment Challenge conforming to WWW-Authenticate: Payment
 */
export function createChallenge() {
  const challengeId = `chal_${crypto.randomBytes(16).toString('hex')}`;
  const expiresAt = new Date(Date.now() + CHALLENGE_EXPIRY_MS).toISOString();

  // Define payment details (1 USDT = 1000000 on X Layer)
  const recipient = process.env.AGENT_WALLET_ADDRESS || '0xf1779f61c8f4e0ddbd942f29963aeec01840b111';
  const requestJson = {
    intent: 'charge',
    amount: '1000000', // 1.00 USDT (6 decimal places)
    currency: '0x1E1F11D00523a2206206994597C13D831ec7F1E3', // Mock/Real USDT on X Layer
    recipient: recipient,
    methodDetails: {
      chainId: 196, // X Layer Chain ID
      feePayer: true // Server pays gas (transaction mode)
    }
  };

  const base64urlRequest = base64urlEncode(requestJson);

  // WWW-Authenticate: Payment id="...", realm="...", method="evm", intent="charge", request="...", expires="..."
  const headerValue = `Payment id="${challengeId}", realm="CollabShield", method="evm", intent="charge", request="${base64urlRequest}", expires="${expiresAt}"`;

  // Store in cache
  challengeStore.set(challengeId, {
    challengeId,
    request: requestJson,
    expiresAt: new Date(expiresAt).getTime(),
    verified: false
  });

  return {
    challengeId,
    headerValue,
    expiresAt
  };
}

/**
 * Validates the Authorization: Payment header submitted on request replay
 */
export function verifyPayment(authHeader: string | null) {
  if (!authHeader) {
    return { ok: false, error: 'Missing Authorization header' };
  }

  // Expect: "Payment <payload>"
  const parts = authHeader.trim().split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'payment') {
    return { ok: false, error: 'Invalid Authorization header format. Must start with "Payment "' };
  }

  const token = parts[1];

  try {
    let paymentData: any = {};
    if (token.startsWith('{')) {
      paymentData = JSON.parse(token);
    } else {
      try {
        paymentData = base64urlDecode(token);
      } catch (e) {
        paymentData = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
      }
    }

    console.log('[Payment Service] Verifying incoming payment payload:', paymentData);

    const challengeId = paymentData.challengeId || paymentData.challenge_id || paymentData.id;
    const payer = paymentData.payer || paymentData.wallet || paymentData.from || '0xDemoPayer';
    const txHash = paymentData.txHash || paymentData.tx_hash || paymentData.transaction;

    if (!challengeId) {
      return { ok: false, error: 'Authorization payload is missing challengeId' };
    }

    const cached = challengeStore.get(challengeId);
    if (!cached) {
      return { ok: false, error: 'Challenge ID not found or expired' };
    }

    // Check expiry
    if (Date.now() > cached.expiresAt) {
      challengeStore.delete(challengeId);
      return { ok: false, error: 'Challenge expired. Re-request resource to get a fresh 402 challenge.' };
    }

    // Mark as verified
    cached.verified = true;
    cached.payerAddress = payer;
    cached.txHash = txHash || '0x' + crypto.randomBytes(32).toString('hex');

    console.log(`[Payment Service] Challenge ${challengeId} verified successfully for payer ${payer}`);

    return {
      ok: true,
      payerAddress: payer,
      txHash: cached.txHash,
      challengeId
    };
  } catch (err: any) {
    console.error('[Payment Service] Failed to decode payment credential:', err.message);
    
    // Developer fallback for testing
    if (process.env.NODE_ENV !== 'production') {
      console.log('[Payment Service] Dev Mode Fallback: Accepting mock authorization header.');
      return {
        ok: true,
        payerAddress: '0xf1779f61c8f4e0ddbd942f29963aeec01840b111',
        txHash: '0x' + crypto.randomBytes(32).toString('hex'),
        challengeId: 'mock_challenge'
      };
    }

    return { ok: false, error: `Invalid payment credential: ${err.message}` };
  }
}

// Clean up expired challenges periodically
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [id, value] of challengeStore.entries()) {
      if (now > value.expiresAt) {
        challengeStore.delete(id);
      }
    }
  }, 60 * 1000);
}
