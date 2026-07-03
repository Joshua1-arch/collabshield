'use client';

import React, { useState } from 'react';
import axios from 'axios';

// Interfaces for our state
interface ChecklistItem {
  requirement: string;
  status: 'PASSED' | 'FAILED';
  notes: string;
}

interface AuditReport {
  recommendation: 'APPROVE' | 'REVISE';
  confidenceScore: number;
  checklist: ChecklistItem[];
  vulnerabilities: string[];
  summary: string;
}

interface PaymentInfo {
  payer: string;
  txHash: string;
  challengeId: string;
}

export default function Home() {
  // Inputs
  const [taskSpec, setTaskSpec] = useState<string>(
    `# Spec: User Profile Card Component
- Build a responsive user profile card in React/TypeScript
- Must contain an avatar image, name, role title, and bio paragraph
- Include a "Send Message" button and a "Follow" button
- The "Follow" button must toggle active state and call GET '/api/profile/follow'
- Ensure basic prop validation or TypeScript interfaces for card props`
  );
  
  const [prUrl, setPrUrl] = useState<string>(
    'https://github.com/okx/onchainos-skills/pull/12'
  );

  // Wallet
  const [walletConnected, setWalletConnected] = useState<boolean>(false);
  const [walletAddress, setWalletAddress] = useState<string>('');

  // API States
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  // Payment Challenge States (HTTP 402)
  const [paymentRequired, setPaymentRequired] = useState<boolean>(false);
  const [challengeId, setChallengeId] = useState<string>('');
  const [challengeDetails, setChallengeDetails] = useState<any>(null);
  
  // Final Result States
  const [report, setReport] = useState<AuditReport | null>(null);
  const [payment, setPayment] = useState<PaymentInfo | null>(null);

  // Settlement Payout States
  const [payoutStatus, setPayoutStatus] = useState<'idle' | 'paying' | 'completed'>('idle');
  const [payoutTx, setPayoutTx] = useState<string>('');

  // Setup default mock wallet on load or on connect toggle
  const connectWallet = () => {
    if (walletConnected) {
      setWalletConnected(false);
      setWalletAddress('');
    } else {
      setWalletConnected(true);
      setWalletAddress('0xf1779f61c8f4e0ddbd942f29963aeec01840b111');
    }
  };

  // Helper to decode base64url challenge payload
  const decodeChallengeRequest = (requestBase64Url: string) => {
    try {
      let base64 = requestBase64Url.replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4) {
        base64 += '=';
      }
      const jsonStr = atob(base64);
      return JSON.parse(jsonStr);
    } catch (e) {
      return null;
    }
  };

  // Step 1: Submit verification request to API (will trigger 402 challenge if unpaid)
  const triggerAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setReport(null);
    setPayment(null);
    setPaymentRequired(false);
    setPayoutStatus('idle');

    try {
      // POST without Authorization header to get the 402 challenge
      // Using relative URL since API is in the same Next.js app
      const response = await axios.post('/api/verify', {
        taskSpec,
        prUrl
      });

      // If it returns 200 directly
      if (response.data && response.data.report) {
        setReport(response.data.report);
        setPayment(response.data.payment);
      }
    } catch (err: any) {
      if (err.response && err.response.status === 402) {
        // Payment Required! Extract WWW-Authenticate challenge header
        const authHeader = err.response.headers['www-authenticate'] || '';
        
        // Parse challenge variables: id, intent, request, expires
        const idMatch = authHeader.match(/id="([^"]+)"/);
        const requestMatch = authHeader.match(/request="([^"]+)"/);
        const expiresMatch = authHeader.match(/expires="([^"]+)"/);

        const idVal = idMatch ? idMatch[1] : '';
        const requestVal = requestMatch ? requestMatch[1] : '';
        const expiresVal = expiresMatch ? expiresMatch[1] : '';

        const decodedRequest = decodeChallengeRequest(requestVal);

        setChallengeId(idVal);
        setChallengeDetails({
          id: idVal,
          expires: expiresVal,
          ...decodedRequest
        });
        setPaymentRequired(true);
      } else {
        setError(err.response?.data?.message || err.response?.data?.error || err.message || 'Verification request failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Sign and replay request with Authorization: Payment header (Simulating TEE/Wallet sign)
  const payFeeAndExecute = async () => {
    if (!walletConnected) {
      setError('Please connect your OKX Agentic Wallet first.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Simulate client signing payload for EIP-3009 charge authorization
      const signedPayload = {
        challengeId: challengeId,
        payer: walletAddress,
        signature: '0x' + Array.from({length: 130}, () => Math.floor(Math.random()*16).toString(16)).join(''),
        txHash: '0x' + Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join('')
      };

      // Base64URL encode signed authorization
      const base64AuthToken = btoa(JSON.stringify(signedPayload))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');

      // Replay request with payment authorization
      const response = await axios.post('/api/verify', {
        taskSpec,
        prUrl
      }, {
        headers: {
          'Authorization': `Payment ${base64AuthToken}`
        }
      });

      if (response.data && response.data.report) {
        setReport(response.data.report);
        setPayment(response.data.payment);
        setPaymentRequired(false);
      } else {
        throw new Error('Invalid audit report response from server.');
      }

    } catch (err: any) {
      setError(err.response?.data?.message || err.response?.data?.error || err.message || 'Payment authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Payout freelancer directly
  const executePayout = () => {
    setPayoutStatus('paying');
    setTimeout(() => {
      const mockHash = '0x' + Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPayoutTx(mockHash);
      setPayoutStatus('completed');
    }, 2500);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      
      {/* Top Navbar */}
      <header className="glass-panel" style={{
        margin: '20px', 
        padding: '16px 24px', 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center',
        borderBottom: '1px solid var(--border)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, var(--primary), var(--accent))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '18px',
            color: '#fff',
            boxShadow: '0 0 16px var(--primary-glow)'
          }}>🛡️</div>
          <div>
            <h1 style={{ fontSize: '20px', color: '#fff', margin: 0 }}>CollabShield <span style={{ fontWeight: 300, fontSize: '15px', color: 'var(--accent)' }}>Lite</span></h1>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>AI-Assisted Payout Auditor (A2MCP Protocol)</p>
          </div>
        </div>

        <button 
          onClick={connectWallet} 
          className="btn-secondary" 
          style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <span style={{
            width: '8px', 
            height: '8px', 
            borderRadius: '50%', 
            background: walletConnected ? 'var(--success)' : 'var(--text-muted)',
            boxShadow: walletConnected ? '0 0 8px var(--success)' : 'none'
          }}></span>
          {walletConnected 
            ? `${walletAddress.substring(0, 6)}...${walletAddress.substring(38)}` 
            : 'Connect OKX Wallet'
          }
        </button>
      </header>

      {/* Main Grid Content */}
      <main style={{
        flex: 1,
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(450px, 1fr))',
        gap: '24px',
        padding: '0 20px 40px 20px',
        maxWidth: '1400px',
        margin: '0 auto',
        width: '100%'
      }}>
        
        {/* Left Form Panel */}
        <section className="glass-panel animate-fade-in" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
            <h2 style={{ fontSize: '18px', color: '#fff' }}>Configure Verification Task</h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Input the contract requirements and the developer deliverables.</p>
          </div>

          <form onSubmit={triggerAudit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
            <div className="form-group">
              <label className="form-label">Task Specification (Markdown)</label>
              <textarea 
                className="form-textarea"
                rows={8}
                value={taskSpec}
                onChange={(e) => setTaskSpec(e.target.value)}
                required
                style={{ resize: 'vertical', minHeight: '150px' }}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Developer Submission (GitHub PR URL or Raw Diff)</label>
              <input 
                type="text"
                className="form-input"
                value={prUrl}
                onChange={(e) => setPrUrl(e.target.value)}
                placeholder="https://github.com/owner/repo/pull/number"
                required
              />
            </div>

            <button 
              type="submit" 
              className="btn-primary" 
              disabled={loading}
              style={{ width: '100%', justifyContent: 'center', marginTop: 'auto', padding: '14px' }}
            >
              {loading && !paymentRequired ? (
                <>
                  <span style={{ marginRight: '8px', animation: 'spin 1s linear infinite', display: 'inline-block' }}>🔄</span> 
                  Evaluating deliverables...
                </>
              ) : 'Audit Deliverables'}
            </button>
          </form>
        </section>

        {/* Right Report/Payment Panel */}
        <section className="glass-panel animate-fade-in delay-1" style={{ 
          padding: '24px', 
          display: 'flex', 
          flexDirection: 'column', 
          position: 'relative',
          minHeight: '450px',
          justifyContent: report || paymentRequired || error ? 'flex-start' : 'center',
          alignItems: report || paymentRequired || error ? 'stretch' : 'center',
          textAlign: report || paymentRequired || error ? 'left' : 'center'
        }}>
          
          {/* Initial Blank State */}
          {!report && !paymentRequired && !error && !loading && (
            <div style={{ padding: '40px', maxWidth: '380px', margin: 'auto' }}>
              <div style={{ fontSize: '48px', marginBottom: '16px' }}>📋</div>
              <h3 style={{ fontSize: '18px', color: '#fff', marginBottom: '8px' }}>Awaiting Audit Request</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Fill out the task configurations on the left panel, and click "Audit Deliverables" to run the automated AI check.
              </p>
            </div>
          )}

          {/* Loading Indicator */}
          {loading && !paymentRequired && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', padding: '40px', margin: 'auto' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                border: '3px solid var(--border)',
                borderTopColor: 'var(--primary)',
                animation: 'spin 1s linear infinite'
              }}></div>
              <div>
                <h3 style={{ fontSize: '16px', color: '#fff', textAlign: 'center' }}>Connecting to OKX APP...</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '4px' }}>
                  Retrieving on-chain challenge from the A2MCP node
                </p>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="badge-danger" style={{ 
              padding: '16px', 
              borderRadius: '12px', 
              display: 'flex', 
              flexDirection: 'column', 
              gap: '6px',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              background: 'var(--danger-glow)',
              color: 'var(--danger)',
              fontSize: '14px',
              marginBottom: '20px'
            }}>
              <strong>⚠️ Verification Error</strong>
              <span>{error}</span>
            </div>
          )}

          {/* HTTP 402 - Payment Required Prompt */}
          {paymentRequired && challengeDetails && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '10px' }}>
              <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '16px', color: '#fff', margin: 0 }}>
                  <span style={{ color: 'var(--accent)' }}>HTTP 402</span> — OKX APP Challenge
                </h3>
                <span className="badge badge-warning">Payment Required</span>
              </div>

              <div className="glass-panel" style={{ padding: '20px', background: 'rgba(0, 0, 0, 0.2)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  This A2MCP service requires a transaction signature under the **OKX Agent Payments Protocol**:
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '8px 12px', fontSize: '13px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Payment Type:</span>
                  <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>One-shot Charge (单次支付)</span>
                  
                  <span style={{ color: 'var(--text-muted)' }}>Amount Required:</span>
                  <span style={{ fontWeight: 600, color: 'var(--accent)' }}>1.00 USDT (1000000)</span>
                  
                  <span style={{ color: 'var(--text-muted)' }}>Gas Payer:</span>
                  <span style={{ color: 'var(--success)' }}>Server (Transaction Mode)</span>

                  <span style={{ color: 'var(--text-muted)' }}>Network Chain ID:</span>
                  <span>196 (X Layer)</span>

                  <span style={{ color: 'var(--text-muted)' }}>Pay To:</span>
                  <span style={{ fontFamily: 'monospace', fontSize: '12px', wordBreak: 'break-all' }}>{challengeDetails.recipient}</span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <button 
                  onClick={payFeeAndExecute} 
                  className="btn-primary" 
                  disabled={loading}
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                >
                  {loading ? 'Executing with Payment...' : '💳 Approve & Sign Payment via TEE'}
                </button>
                <button 
                  onClick={() => setPaymentRequired(false)} 
                  className="btn-secondary" 
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Audit Report Result (HTTP 200) */}
          {report && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              
              {/* Header Details */}
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center', 
                borderBottom: '1px solid var(--border)', 
                paddingBottom: '12px' 
              }}>
                <div>
                  <h3 style={{ fontSize: '18px', color: '#fff', margin: 0 }}>Verification Report</h3>
                  {payment && (
                    <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: '2px' }}>
                      Payer: {payment.payer.substring(0, 6)}...{payment.payer.substring(38)} | TX: {payment.txHash.substring(0, 8)}...
                    </p>
                  )}
                </div>
                <span className={`badge ${report.recommendation === 'APPROVE' ? 'badge-success' : 'badge-danger'}`}>
                  {report.recommendation === 'APPROVE' ? '● RECOMMENDED APPROVAL' : '● REVISION REQUESTED'}
                </span>
              </div>

              {/* Main Score & Summary Panel */}
              <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                {/* Score Gauge */}
                <div style={{ position: 'relative', width: '100px', height: '100px', display: 'flex', alignItems: 'center', justifySelf: 'center' }}>
                  <svg width="100%" height="100%" viewBox="0 0 36 36" style={{ transform: 'rotate(-90deg)' }}>
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.05)"
                      strokeWidth="2.5"
                    />
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke={report.confidenceScore >= 80 ? 'var(--success)' : report.confidenceScore >= 50 ? 'var(--warning)' : 'var(--danger)'}
                      strokeWidth="2.5"
                      strokeDasharray={`${report.confidenceScore}, 100`}
                    />
                  </svg>
                  <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    textAlign: 'center'
                  }}>
                    <span style={{ fontSize: '20px', fontWeight: 800, color: '#fff' }}>{report.confidenceScore}%</span>
                    <div style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Match</div>
                  </div>
                </div>

                {/* Summary Text */}
                <div style={{ flex: 1 }}>
                  <h4 style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '4px' }}>AI Auditor Summary</h4>
                  <p style={{ fontSize: '13px', color: 'var(--text-primary)', lineHeight: 1.4 }}>{report.summary}</p>
                </div>
              </div>

              {/* Requirements Checklist */}
              <div>
                <h4 style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>Requirements Checklist</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {report.checklist.map((item, index) => (
                    <div key={index} className="glass-panel" style={{ 
                      padding: '10px 14px', 
                      display: 'flex', 
                      alignItems: 'center', 
                      gap: '12px',
                      background: 'rgba(0,0,0,0.15)',
                      fontSize: '13px'
                    }}>
                      <span style={{ 
                        color: item.status === 'PASSED' ? 'var(--success)' : 'var(--danger)',
                        fontSize: '16px',
                        fontWeight: 'bold'
                      }}>
                        {item.status === 'PASSED' ? '✓' : '✗'}
                      </span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 500, color: '#fff' }}>{item.requirement}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{item.notes}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Security & Vulnerabilities Alerts */}
              {report.vulnerabilities.length > 0 && (
                <div>
                  <h4 style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>Security & Code Quality Flags</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {report.vulnerabilities.map((vuln, index) => (
                      <div key={index} className="badge-danger" style={{ 
                        padding: '10px 12px', 
                        borderRadius: '8px', 
                        fontSize: '12px',
                        border: '1px solid rgba(239, 68, 68, 0.15)',
                        background: 'var(--danger-glow)',
                        color: 'var(--danger)',
                        display: 'flex',
                        gap: '8px'
                      }}>
                        <span>⚠️</span>
                        <span>{vuln}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Final Freelancer Payout Panel */}
              <div style={{ 
                borderTop: '1px solid var(--border)', 
                paddingTop: '16px', 
                marginTop: '10px',
                display: 'flex', 
                flexDirection: 'column', 
                gap: '12px' 
              }}>
                <div style={{ display: 'flex', justifySelf: 'stretch', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h4 style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Pending Freelancer Payment</h4>
                    <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Release locked funds on X Layer directly to contractor address.</p>
                  </div>
                  <span style={{ fontSize: '16px', fontWeight: 700, color: '#fff' }}>100.00 USDT</span>
                </div>

                {payoutStatus === 'idle' && (
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button 
                      onClick={executePayout} 
                      className="btn-primary" 
                      disabled={report.recommendation !== 'APPROVE'}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      🚀 Release Payout to Freelancer
                    </button>
                    <button 
                      onClick={() => {
                        alert('Revision report shared with freelancer.');
                        setReport(null);
                      }} 
                      className="btn-secondary"
                      style={{ padding: '12px' }}
                    >
                      Request Revision
                    </button>
                  </div>
                )}

                {payoutStatus === 'paying' && (
                  <div className="glass-panel" style={{ padding: '12px', textAlign: 'center', background: 'rgba(0,0,0,0.2)', fontSize: '13px' }}>
                    <span style={{ marginRight: '8px', animation: 'spin 1s linear infinite', display: 'inline-block' }}>🔄</span> Broadcasing transfer transaction to X Layer...
                  </div>
                )}

                {payoutStatus === 'completed' && (
                  <div className="badge-success" style={{ 
                    padding: '14px', 
                    borderRadius: '10px', 
                    display: 'flex', 
                    flexDirection: 'column', 
                    gap: '4px',
                    fontSize: '13px',
                    border: '1px solid rgba(34, 197, 94, 0.2)',
                    background: 'var(--success-glow)',
                    color: 'var(--success)',
                    textAlign: 'left'
                  }}>
                    <strong>✅ Payout Confirmed Onchain</strong>
                    <span style={{ fontSize: '11px', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                      TX Hash: {payoutTx}
                    </span>
                  </div>
                )}
              </div>

            </div>
          )}

        </section>

      </main>

      {/* Footer / Status Narration */}
      <footer style={{ 
        textAlign: 'center', 
        padding: '20px', 
        fontSize: '12px', 
        color: 'var(--text-muted)',
        borderTop: '1px solid var(--border)',
        marginTop: 'auto'
      }}>
        CollabShield Lite • Proudly built on **OKX Agent Payments Protocol** (EVM v2) • X Layer Hackathon 2026
      </footer>

      {/* Embedded CSS spins */}
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>

    </div>
  );
}
