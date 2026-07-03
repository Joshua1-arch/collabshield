import { NextRequest, NextResponse } from 'next/server';
import { getDiff } from './github';
import { analyzeDiff } from './llm';
import { createChallenge, verifyPayment } from './payment';

/**
 * POST /api/verify
 * JSON Body: { taskSpec: string, prUrl: string }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    
    if (!body || !body.taskSpec || !body.prUrl) {
      return NextResponse.json({
        ok: false,
        error: 'Missing required parameters',
        message: 'Request must include taskSpec (markdown) and prUrl (GitHub URL).'
      }, { status: 400 });
    }

    const { taskSpec, prUrl } = body;

    // Check for Authorization: Payment header
    const authHeader = request.headers.get('authorization');

    if (!authHeader) {
      // Generate a fresh 402 challenge
      const challenge = createChallenge();
      console.log(`[Verify API] Unpaid request. Issuing challenge: ${challenge.challengeId}`);

      return NextResponse.json({
        ok: false,
        error: 'Payment Required',
        message: 'Accessing this service requires an on-chain fee of 1.00 USDT.',
        challengeId: challenge.challengeId,
        expiresAt: challenge.expiresAt
      }, {
        status: 402,
        headers: {
          'WWW-Authenticate': challenge.headerValue
        }
      });
    }

    // Verify Payment
    console.log('[Verify API] Authorization header found. Verifying payment...');
    const verification = verifyPayment(authHeader);

    if (!verification.ok) {
      console.warn(`[Verify API] Payment verification failed: ${verification.error}`);
      return NextResponse.json({
        ok: false,
        error: 'Unauthorized',
        message: verification.error
      }, { status: 401 });
    }

    // Payment verified! Execute verification service (Fetch Diff + LLM Audit)
    console.log(`[Verify API] Payment verified! Payer: ${verification.payerAddress}, TX: ${verification.txHash}`);

    // Fetch PR diff
    const diffText = await getDiff(prUrl);

    // Run LLM audit against task spec
    const report = await analyzeDiff(taskSpec, diffText);

    // Return audit results
    return NextResponse.json({
      ok: true,
      report,
      payment: {
        payer: verification.payerAddress,
        txHash: verification.txHash,
        challengeId: verification.challengeId
      }
    });

  } catch (err: any) {
    console.error('[Verify API] Execution error:', err.message);
    return NextResponse.json({
      ok: false,
      error: 'Audit Execution Failed',
      message: err.message
    }, { status: 500 });
  }
}

// Enable CORS for preflight options request
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
      'Access-Control-Max-Age': '86400'
    }
  });
}
